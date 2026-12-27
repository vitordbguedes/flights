"""Fonte de demonstração: responde com o mercado simulado e pode falhar de propósito."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime

from flights.market import Market
from flights.models import Offer, Quote, Watch
from flights.sources import SourceError


class SimulatedSource:
    name = "simulado"
    scan_cost = 1
    detail_cost = 1

    def __init__(self, seed: str, outages: Sequence[tuple[datetime, datetime]] = ()) -> None:
        self._seed = seed
        self._outages = tuple(outages)
        self._markets: dict[tuple[str, str], Market] = {}

    def _market(self, watch: Watch) -> Market:
        key = (watch.origin, watch.destination)
        if key not in self._markets:
            self._markets[key] = Market(self._seed, *key)
        return self._markets[key]

    def _check(self, now: datetime) -> None:
        if any(start <= now < end for start, end in self._outages):
            raise SourceError("network", "falha simulada")

    def scan(self, watch: Watch, now: datetime) -> list[Quote]:
        self._check(now)
        return [
            quote for quote in self._market(watch).quotes(watch, now) if watch.accepts(quote.depart)
        ]

    def detail(self, watch: Watch, depart: date, now: datetime) -> list[Offer]:
        self._check(now)
        return self._market(watch).offers(watch, depart, now)

    def searches_left(self) -> int | None:
        return None
