"""Sorteio das viagens do teste.

As rotas saem da tabela da ANAC com peso pelo número de assentos vendidos, então rota movimentada
aparece mais, como na vida real. A meta é relativa ao preço do primeiro dia porque é assim que
uma pessoa decide: "compro se cair uns 10%".
"""

from __future__ import annotations

from bisect import bisect_right
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from itertools import accumulate

from flights import cost
from flights.market import Market
from flights.models import Offer, Watch
from flights.rng import Rng
from flights.spec import market_params, observed_intervals, routes

HORIZON_DAYS = 30
MIN_SEATS = 50_000


@dataclass(frozen=True, slots=True)
class Scenario:
    window_days: int = 28
    target_pct: int = 90  # meta, em % do melhor custo total do primeiro dia
    ceiling_pct: int = 120


class Trip:
    """Uma viagem com o preço de cada dia e companhia já calculado para todo o período."""

    def __init__(self, seed: str, index: int, scenario: Scenario) -> None:
        self.key = f"{seed}|{index}"
        rng = Rng(self.key)
        origin, destination = _draw_route(rng)
        opening = date(2026, 2, 1) + timedelta(days=rng.below(300))
        self.start = datetime(opening.year, opening.month, opening.day, 12, tzinfo=UTC)
        first = opening + timedelta(days=45 + rng.below(16))
        draft = Watch(
            id="viagem",
            origin=origin,
            destination=destination,
            depart_from=first,
            depart_to=first + timedelta(days=scenario.window_days - 1),
            stay_days=3 + rng.below(12),
            buy_by=opening + timedelta(days=HORIZON_DAYS),
            target=1,
            ceiling=1,
            bags=rng.below(2),
        )
        self.market = Market(self.key, origin, destination)
        self.today = self.best_at(self.start, draft)[0]
        self.watch = draft.model_copy(
            update={
                "target": self.today * scenario.target_pct // 100,
                "ceiling": self.today * scenario.ceiling_pct // 100,
            }
        )
        self.deadline = datetime(
            self.watch.buy_by.year, self.watch.buy_by.month, self.watch.buy_by.day, 20, tzinfo=UTC
        )

    def total(self, depart: date, airline: str, at: datetime, watch: Watch | None = None) -> int:
        trip = watch or self.watch
        fare = self.market.fare(trip, depart, airline, at)
        return cost.exact(trip, Offer(depart=depart, airline=airline, fare=fare)).total

    def best_at(
        self, at: datetime, watch: Watch | None = None, days: list[date] | None = None
    ) -> tuple[int, date, str]:
        """O melhor custo total exato da janela em um momento."""
        trip = watch or self.watch
        size = (trip.depart_to - trip.depart_from).days + 1
        dates = days or [trip.depart_from + timedelta(days=offset) for offset in range(size)]
        return min(
            (self.total(day, airline, at, trip), day, airline)
            for day in dates
            for airline in self.market.accepted(trip)
        )

    def wakes(self) -> list[datetime]:
        """Os horários em que o GitHub acordaria o agente, com os intervalos medidos na versão 1."""
        rng = Rng(f"{self.key}|cadencia")
        intervals = observed_intervals()
        moments, now = [], self.start
        while now <= self.deadline:
            moments.append(now)
            now += timedelta(hours=intervals[rng.below(len(intervals))])
        return moments

    def slots(self) -> list[datetime]:
        step = timedelta(hours=market_params().slot_hours)
        moments, now = [], self.start
        while now <= self.deadline:
            moments.append(now)
            now += step
        return moments


def _draw_route(rng: Rng) -> tuple[str, str]:
    busy = [(key, route) for key, route in routes().items() if route.assentos >= MIN_SEATS]
    weights = list(accumulate(route.assentos for _, route in busy))
    key = busy[bisect_right(weights, rng.random() * weights[-1])][0]
    one, other = key.split("-")
    return (one, other) if rng.random() < 0.5 else (other, one)
