"""O ciclo do agente: acordar, ler comandos, decidir se busca, decidir se avisa, lembrar.

Cada peça que decide é pura e testada em separado (planner, rule, cost, health). Este módulo
só as coloca em ordem e é o único que toca em fonte, mensagem e memória.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta

from flights import cost, health, planner, rule
from flights.config import Config
from flights.models import Kind, Offer, Outcome, Quote, Status, Watch
from flights.sources import FareSource, SourceError
from flights.spec import RuleParams, airline_names, cities, messages, rule_params
from flights.state import AgentState, Alert, Reading, Usage, WatchState
from flights.telegram import Command, Notifier, TelegramError, parse_amount
from flights.writer.facts import Facts
from flights.writer.template import compose, money

log = logging.getLogger(__name__)

NoteWriter = Callable[[Facts], str | None]


@dataclass
class WakeReport:
    at: datetime
    turns: list[planner.Turn] = field(default_factory=list)
    readings: dict[str, Reading] = field(default_factory=dict)
    decisions: dict[str, rule.Decision] = field(default_factory=dict)
    sent: list[Facts] = field(default_factory=list)


class Agent:
    def __init__(
        self,
        config: Config,
        source: FareSource,
        notifier: Notifier,
        state: AgentState,
        *,
        note_writer: NoteWriter | None = None,
        params: RuleParams | None = None,
    ) -> None:
        self.config = config
        self.source = source
        self.notifier = notifier
        self.state = state
        self.note_writer = note_writer
        self.params = params or rule_params()

    # Ciclo ------------------------------------------------------------------------------

    def wake(self, now: datetime) -> WakeReport:
        now = now.astimezone(UTC)
        report = WakeReport(at=now)
        self._open_watches(now)
        self._read_commands()
        self._sync_usage(now)
        self._expire(now)
        report.turns = planner.plan(self._loads(), self._budget(now), now)
        for turn in report.turns:
            watch = self._watch(turn.id)
            if turn.due:
                self._check(watch, now, report)
            elif turn.reason == "no_budget":
                self._pulse(watch, read_now=False, cause="quota", now=now)
        return report

    def _open_watches(self, now: datetime) -> None:
        for watch in self.config.watches:
            self.state.watches.setdefault(watch.id, WatchState(started_at=now))

    def _loads(self) -> list[planner.Load]:
        return [
            planner.Load(watch.id, self.source.scan_cost, state.last_check)
            for watch, state in self._active()
        ]

    def _active(self) -> list[tuple[Watch, WatchState]]:
        pairs = [(watch, self.state.watches[watch.id]) for watch in self.config.watches]
        return [(watch, state) for watch, state in pairs if state.status is Status.ACTIVE]

    def _watch(self, watch_id: str) -> Watch:
        watch = next(item for item in self.config.watches if item.id == watch_id)
        target = self.state.watches[watch_id].target
        return watch if target is None else watch.model_copy(update={"target": target})

    # Cota -------------------------------------------------------------------------------

    def _sync_usage(self, now: datetime) -> None:
        start = cycle_start(now.date(), self.config.budget.renews_on_day)
        if self.state.usage.cycle_start != start:
            self.state.usage = Usage(cycle_start=start)
        left = self.source.searches_left()
        if left is not None:  # a mesma chave pode ser usada fora daqui
            used = max(0, self.config.budget.quota - left)
            self.state.usage.used = max(self.state.usage.used, used)

    def _budget(self, now: datetime) -> planner.Budget:
        day = self.config.budget.renews_on_day
        renews = next_cycle(cycle_start(now.date(), day))
        return planner.Budget(
            quota=self.config.budget.quota,
            reserve=self.config.budget.reserve,
            used=self.state.usage.used,
            renews_at=datetime(renews.year, renews.month, renews.day, tzinfo=UTC),
        )

    # Leitura ----------------------------------------------------------------------------

    def _check(self, watch: Watch, now: datetime, report: WakeReport) -> None:
        state = self.state.watches[watch.id]
        before = self.state.usage.used
        try:
            reading, decision, offer = self._read(watch, state, now)
        except SourceError as error:
            log.warning("%s: sem leitura (%s)", watch.id, error)
            decision = rule.decide(self._situation(watch, state, None, False, now), self.params)
            reading = Reading(
                at=now, outcome=Outcome.BLIND, stopped_by="reading", cause=error.cause
            )
            offer = None
        reading.searches = self.state.usage.used - before
        read_now = reading.outcome is not Outcome.BLIND
        self._pulse(watch, read_now, reading.cause or "network", now)
        if decision.outcome is Outcome.ALERT and offer is not None:
            self._alert(watch, decision, offer, now, report)
        state.add(reading)
        report.readings[watch.id] = reading
        report.decisions[watch.id] = decision

    def _read(
        self, watch: Watch, state: WatchState, now: datetime
    ) -> tuple[Reading, rule.Decision, Offer | None]:
        """Varre a janela e só confirma no detalhe o dia que poderia virar aviso."""
        quotes = self.source.scan(watch, now)
        self.state.usage.used += self.source.scan_cost
        ranked = sorted(quotes, key=lambda quote: (cost.lower_bound(watch, quote), quote.depart))
        bound = cost.lower_bound(watch, ranked[0])
        decision = rule.decide(self._situation(watch, state, bound, False, now), self.params)
        offer = self._confirm(watch, ranked, now) if decision.needs_detail else None
        if offer is not None:
            total = cost.exact(watch, offer).total
            decision = rule.decide(self._situation(watch, state, total, True, now), self.params)
        chosen: Quote | Offer = offer or ranked[0]
        reading = Reading(
            at=now,
            outcome=decision.outcome,
            bound=bound,
            total=cost.exact(watch, offer).total if offer else None,
            fare=chosen.fare,
            depart=chosen.depart,
            comeback=chosen.comeback,
            airline=offer.airline if offer else None,
            kind=decision.kind,
            stopped_by=decision.stopped_by,
        )
        return reading, decision, offer

    def _confirm(self, watch: Watch, ranked: list[Quote], now: datetime) -> Offer | None:
        """Busca o custo exato do melhor dia. Olha o segundo só se ele ainda puder ganhar."""
        best: Offer | None = None
        for quote in ranked[: self.params.max_details_per_check]:
            if best and cost.exact(watch, best).total <= cost.lower_bound(watch, quote):
                break
            if self.config.budget.quota - self.state.usage.used < self.source.detail_cost:
                break
            offers = self.source.detail(watch, quote.depart, now)
            self.state.usage.used += self.source.detail_cost
            found = min(offers, key=lambda offer: (cost.exact(watch, offer).total, offer.airline))
            if best is None or cost.exact(watch, found).total < cost.exact(watch, best).total:
                best = found
        return best

    def _situation(
        self, watch: Watch, state: WatchState, total: int | None, exact: bool, now: datetime
    ) -> rule.Situation:
        history = [reading.bound for reading in state.successes if reading.bound is not None]
        return rule.Situation(
            total=total,
            exact=exact,
            target=watch.target,
            ceiling=watch.ceiling,
            days_left=(watch.buy_by - now.date()).days,
            history=history,
            last_alert=last_alert(state, now),
            deadline_sent=any(alert.kind is Kind.DEADLINE for alert in state.alerts),
        )

    # Mensagens --------------------------------------------------------------------------

    def _alert(
        self,
        watch: Watch,
        decision: rule.Decision,
        offer: Offer,
        now: datetime,
        report: WakeReport,
    ) -> None:
        assert decision.kind is not None
        state = self.state.watches[watch.id]
        total = cost.exact(watch, offer).total
        previous = state.alerts[-1].total if state.alerts else None
        facts = Facts(
            kind=decision.kind,
            lang=watch.lang,
            origin=place_name(watch.origin, watch.origin_name),
            destination=place_name(watch.destination, watch.destination_name),
            depart=offer.depart,
            comeback=offer.comeback,
            airline=airline_names().get(offer.airline, offer.airline),
            cost=cost.exact(watch, offer),
            target=watch.target,
            ceiling=watch.ceiling,
            days_left=(watch.buy_by - now.date()).days,
            readings=len(state.successes),
            last_alert=previous,
            returned=previous is not None
            and rule.drop_limit(previous, self.params) < total <= previous,
        )
        note = self.note_writer(facts) if self.note_writer else None
        message = compose(facts, note)
        button = (message.button, offer.link) if offer.link else None
        if not self._send(message.as_html(), button):
            return  # sem registrar o aviso: a próxima leitura tenta de novo
        state.alerts.append(
            Alert(
                at=now,
                kind=decision.kind,
                total=facts.total,
                depart=offer.depart,
                comeback=offer.comeback,
                airline=offer.airline,
            )
        )
        report.sent.append(facts)

    def _pulse(self, watch: Watch, read_now: bool, cause: str, now: datetime) -> None:
        state = self.state.watches[watch.id]
        successes = state.successes
        pulse = health.Pulse(
            last_success=successes[-1].at if successes else None,
            started_at=state.started_at,
            warned=state.warned_blind,
        )
        event = health.assess(pulse, read_now, now)
        if event is None:
            return
        text = messages(watch.lang)
        sent = self._say(watch, text[event.kind], hours=event.hours, cause=text["causes"][cause])
        if sent:
            state.warned_blind = event.kind == "blind"

    def _expire(self, now: datetime) -> None:
        for watch, state in self._active():
            if now.date() <= watch.buy_by:
                continue
            state.status = Status.EXPIRED
            bounds = [reading.total or reading.bound or 0 for reading in state.successes]
            if bounds:
                self._say(
                    watch,
                    messages(watch.lang)["expired"],
                    readings=len(bounds),
                    lowest=money(min(bounds), watch.lang),
                )

    def _say(self, watch: Watch, template: str, **values: object) -> bool:
        return self._send(
            template.format(
                origin=place_name(watch.origin, watch.origin_name),
                destination=place_name(watch.destination, watch.destination_name),
                **values,
            )
        )

    def _send(self, html: str, button: tuple[str, str] | None = None) -> bool:
        try:
            self.notifier.send(html, button)
        except TelegramError as error:
            log.error("mensagem não enviada: %s", error)
            return False
        return True

    # Comandos ---------------------------------------------------------------------------

    def _read_commands(self) -> None:
        try:
            inbox = self.notifier.read(self.state.telegram_offset)
        except TelegramError as error:
            log.error("comandos não lidos: %s", error)
            return
        self.state.telegram_offset = inbox.offset
        for command in inbox.commands:
            self._obey(command)

    def _obey(self, command: Command) -> None:
        """Um comando vale para todas as vigias abertas: quem usa costuma ter uma só."""
        for config in self.config.watches:
            state = self.state.watches[config.id]
            if state.status in (Status.BOUGHT, Status.EXPIRED):
                continue
            watch = self._watch(config.id)
            text = messages(watch.lang)
            replies, commands = text["replies"], text["commands"]
            match command.name:
                case "bought":
                    state.status = Status.BOUGHT
                    self._say(watch, replies["bought"])
                case "stop":
                    state.status = Status.PAUSED
                    self._say(watch, replies["stop"], resume=commands["resume"])
                case "resume":
                    state.status = Status.ACTIVE
                    self._say(watch, replies["resume"])
                case "target":
                    self._change_target(watch, state, command.argument)
                case "status":
                    self._status(watch, state)

    def _change_target(self, watch: Watch, state: WatchState, argument: str) -> None:
        text = messages(watch.lang)
        amount = parse_amount(argument)
        if amount is None or not 0 < amount <= watch.ceiling:
            self._say(
                watch,
                text["replies"]["target_invalid"],
                target_command=text["commands"]["target"],
                ceiling=money(watch.ceiling, watch.lang),
            )
            return
        state.target = amount
        self._say(watch, text["replies"]["target"], target=money(amount, watch.lang))

    def _status(self, watch: Watch, state: WatchState) -> None:
        replies = messages(watch.lang)["replies"]
        totals = [reading.total or reading.bound or 0 for reading in state.successes]
        if not totals:
            self._say(watch, replies["status_empty"])
            return
        self._say(
            watch,
            replies["status"],
            readings=len(totals),
            total=money(totals[-1], watch.lang),
            lowest=money(min(totals), watch.lang),
            target=money(watch.target, watch.lang),
        )


def last_alert(state: WatchState, now: datetime) -> rule.LastAlert | None:
    if not state.alerts:
        return None
    alert = state.alerts[-1]
    since = [
        reading.bound
        for reading in state.successes
        if reading.at > alert.at and reading.bound is not None
    ]
    return rule.LastAlert(
        total=alert.total,
        kind=alert.kind,
        hours_ago=(now - alert.at).total_seconds() / 3600,
        peak_since=max(since, default=alert.total),
    )


def place_name(code: str, name: str) -> str:
    city = cities().get(code)
    return name or (city.name if city else code)


def cycle_start(today: date, day: int) -> date:
    if today.day >= day:
        return today.replace(day=day)
    return (today.replace(day=1) - timedelta(days=1)).replace(day=day)


def next_cycle(start: date) -> date:
    return (start.replace(day=1) + timedelta(days=32)).replace(day=start.day)
