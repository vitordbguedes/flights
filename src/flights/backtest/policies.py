"""As políticas comparadas. Todas pagam o custo total exato, com bagagem.

Quem recebe um aviso compra depois do tempo de reação, pelo preço que encontrar: se ele mudou
nesse intervalo, paga o novo. Quem chega ao prazo sem comprar olha a janela inteira e paga o
melhor daquele momento. Assim, esperar tem custo, e a política que espera à toa aparece.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta

from flights.agent import Agent
from flights.backtest.trips import Trip
from flights.config import BudgetConfig, Config
from flights.models import Kind, Offer, Quote, Watch
from flights.spec import RuleParams, rule_params
from flights.state import AgentState, Usage
from flights.telegram import Inbox

REACTION = timedelta(hours=2)
QUOTA = 250
V1_DATES = 6
V1_SEARCHES_PER_DATE = 3


@dataclass(frozen=True, slots=True)
class Result:
    paid: int
    alerts: int = 0
    searches: int = 0
    readings: int = 0
    last_reading_day: float = 0.0
    bought_on_alert: bool = False


def buy_today(trip: Trip) -> Result:
    return Result(paid=trip.today, readings=1)


def best_possible(trip: Trip) -> Result:
    """Só existe olhando para trás: o menor preço que passou pela janela no período inteiro."""
    return Result(paid=min(trip.best_at(at)[0] for at in trip.slots()))


def look_once_a_day(trip: Trip) -> Result:
    """Uma pessoa disciplinada: abre o calendário todo dia no mesmo horário, sem falhar nenhum."""
    now, readings = trip.start, 0
    while now <= trip.deadline:
        readings += 1
        total, _, _ = trip.best_at(now)
        if total <= trip.watch.target:
            return Result(total, readings=readings, last_reading_day=_day(trip, now))
        now += timedelta(days=1)
    return Result(trip.best_at(trip.deadline)[0], readings=readings, last_reading_day=30.0)


def version_one(trip: Trip) -> Result:
    """Até seis datas, três buscas em cada uma, sem controle de cota."""
    size = (trip.watch.depart_to - trip.watch.depart_from).days + 1
    step = max(1, size // V1_DATES)
    dates = [trip.watch.depart_from + timedelta(days=step * n) for n in range(min(V1_DATES, size))]
    price = V1_SEARCHES_PER_DATE * len(dates)
    searches = readings = 0
    last = trip.start
    for now in trip.wakes():
        if searches + price > QUOTA:
            break  # HTTP 429 até o fim do mês, sem avisar ninguém
        searches += price
        readings += 1
        last = now
        total, day, airline = trip.best_at(now, days=dates)
        if total <= trip.watch.target:
            paid = trip.total(day, airline, now + REACTION)
            return Result(paid, 1, searches, readings, _day(trip, now), True)
    paid = trip.best_at(trip.deadline)[0]
    return Result(paid, 0, searches, readings, _day(trip, last))


class _Book:
    """Fonte de preços da viagem, com o mesmo contrato da SerpApi."""

    name = "backtest"
    scan_cost = 1
    detail_cost = 1

    def __init__(self, trip: Trip) -> None:
        self._trip = trip

    def scan(self, watch: Watch, now: datetime) -> list[Quote]:
        return self._trip.market.quotes(watch, now)

    def detail(self, watch: Watch, depart: date, now: datetime) -> list[Offer]:
        return self._trip.market.offers(watch, depart, now)

    def searches_left(self) -> int | None:
        return None


class _Mute:
    def send(self, html: str, button: tuple[str, str] | None = None) -> None:
        pass

    def read(self, offset: int) -> Inbox:
        return Inbox((), offset)


@dataclass(frozen=True, slots=True)
class Reader:
    """Como a pessoa reage: a quais avisos ela responde comprando."""

    buys_on: frozenset[Kind] = frozenset({Kind.TARGET, Kind.DEADLINE})


def version_two(
    trip: Trip, params: RuleParams | None = None, reader: Reader | None = None
) -> Result:
    """O agente de verdade, com regra, planejador e memória, contra o mercado simulado."""
    reader = reader or Reader()
    config = Config(watches=(trip.watch,), budget=BudgetConfig(renews_on_day=1))
    state = AgentState(usage=Usage(cycle_start=trip.start.date()))
    agent = Agent(config, _Book(trip), _Mute(), state, params=params or rule_params())
    searches = 0
    for now in trip.wakes():
        report = agent.wake(now)
        reading = report.readings.get(trip.watch.id)
        searches += reading.searches if reading else 0
        for facts in report.sent:
            if facts.kind in reader.buys_on:
                alert = state.watches[trip.watch.id].alerts[-1]
                paid = trip.total(alert.depart, alert.airline, now + REACTION)
                return _result(trip, agent, paid, searches, now, on_alert=True)
    return _result(
        trip, agent, trip.best_at(trip.deadline)[0], searches, trip.deadline, on_alert=False
    )


def _result(
    trip: Trip, agent: Agent, paid: int, searches: int, now: datetime, *, on_alert: bool
) -> Result:
    watch = agent.state.watches[trip.watch.id]
    return Result(paid, len(watch.alerts), searches, len(watch.readings), _day(trip, now), on_alert)


def _day(trip: Trip, now: datetime) -> float:
    return round((now - trip.start).total_seconds() / 86400, 2)
