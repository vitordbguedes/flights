"""Uma vigia inteira no mercado simulado, do primeiro dia ao prazo.

É o que a linha de comando mostra e o que o site refaz no navegador. Os dois precisam chegar à
mesma sequência de decisões; `spec/golden/simulacao.json` guarda o resultado esperado.
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from flights.agent import Agent, WakeReport
from flights.config import BudgetConfig, Config
from flights.models import Watch
from flights.rng import Rng
from flights.rule import Decision
from flights.sources.simulated import SimulatedSource
from flights.spec import observed_intervals
from flights.state import AgentState, Reading, Usage
from flights.telegram import Inbox
from flights.writer.facts import Facts


@dataclass(frozen=True, slots=True)
class Step:
    at: datetime
    turn: str
    reading: Reading | None
    decision: Decision | None
    facts: Facts | None
    messages: tuple[str, ...]
    used: int


class _Outbox:
    def __init__(self) -> None:
        self.sent: list[str] = []

    def send(self, html: str, button: tuple[str, str] | None = None) -> None:  # noqa: ARG002
        self.sent.append(html)

    def read(self, offset: int) -> Inbox:
        return Inbox((), offset)


def wake_times(seed: str, start: datetime, until: datetime) -> Iterator[datetime]:
    """Intervalos sorteados entre os que o GitHub Actions entregou de fato à versão 1."""
    rng, intervals, now = Rng(f"{seed}|cadencia"), observed_intervals(), start
    while now <= until:
        yield now
        now += timedelta(minutes=round(intervals[rng.below(len(intervals))] * 60))


def simulate(
    watch: Watch,
    seed: str,
    start: datetime,
    outages: Sequence[tuple[datetime, datetime]] = (),
    budget: BudgetConfig | None = None,
) -> list[Step]:
    # A cota começa cheia no primeiro dia, para a simulação caber em um ciclo só.
    budget = budget or BudgetConfig(renews_on_day=min(start.day, 28))
    outbox = _Outbox()
    state = AgentState(usage=Usage(cycle_start=start.date()))
    agent = Agent(
        Config(watches=(watch,), budget=budget), SimulatedSource(seed, outages), outbox, state
    )
    end = datetime(watch.buy_by.year, watch.buy_by.month, watch.buy_by.day, tzinfo=start.tzinfo)
    steps = []
    for now in wake_times(seed, start, end + timedelta(days=1, minutes=-1)):
        before = len(outbox.sent)
        report = agent.wake(now)
        steps.append(_step(watch.id, report, tuple(outbox.sent[before:]), state.usage.used))
    return steps


def _step(watch_id: str, report: WakeReport, messages: tuple[str, ...], used: int) -> Step:
    return Step(
        at=report.at,
        turn=report.turns[0].reason if report.turns else "closed",
        reading=report.readings.get(watch_id),
        decision=report.decisions.get(watch_id),
        facts=report.sent[0] if report.sent else None,
        messages=messages,
        used=used,
    )
