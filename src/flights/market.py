"""Mercado simulado: preços fictícios com nível e movimento tirados de fonte.

Nível: a tarifa média real de cada rota e de cada companhia (ANAC, `data/rotas`).
Movimento do voo: degraus de tarifa que sobem e descem com a frequência medida por Williams
(Yale) em voos dos Estados Unidos, com saltos aos 21, 14 e 7 dias antes da viagem.
Movimento da companhia: campanhas que baixam todos os voos da rota por alguns dias. A força
delas reproduz a oscilação mensal da tarifa que a ANAC registra por rota e companhia.

O que ele não tem: feriado, evento e disputa entre companhias. Serve para testar a regra em
condições conhecidas, não para prever o preço de um voo.
"""

from __future__ import annotations

import math
from datetime import UTC, date, datetime, timedelta
from functools import cached_property

from flights.models import Offer, Quote, Watch
from flights.rng import Rng
from flights.spec import MarketParams, market_params, route_key, routes


def round_half_up(value: float) -> int:
    """`round` do Python arredonda 0,5 para o par; o do JavaScript, para cima. Aqui é um só."""
    return math.floor(value + 0.5)


class Campaign:
    """Campanhas de uma companhia em uma rota: quantos degraus o preço desloca a cada momento."""

    def __init__(self, key: str, params: MarketParams) -> None:
        self._params = params.campaign
        self._rng = Rng(key)
        self._slot_hours = params.slot_hours
        self._per_day = 24 // params.slot_hours
        start = self._params.starts_on
        self._origin = datetime(start.year, start.month, start.day, tzinfo=UTC)
        sale_share = self._params.sale_days / (self._params.sale_days + self._params.normal_days)
        self._on_sale = self._rng.random() < sale_share
        self._shifts = [self._draw()]

    def _draw(self) -> int:
        steps = self._params.sale_steps if self._on_sale else self._params.normal_steps
        return steps[self._rng.below(len(steps))]

    def shift(self, at: datetime) -> int:
        hours = (at - self._origin).total_seconds() / 3600
        slot = max(0, int(hours // self._slot_hours))
        while len(self._shifts) <= slot:
            days = self._params.sale_days if self._on_sale else self._params.normal_days
            if self._rng.random() < 1 / (days * self._per_day):
                self._on_sale = not self._on_sale
                self._shifts.append(self._draw())
            else:
                self._shifts.append(self._shifts[-1])
        return self._shifts[slot]


class Itinerary:
    """O caminho de preço de um voo: uma companhia, um sentido, um dia."""

    def __init__(
        self, key: str, level: float, depart: date, campaign: Campaign, params: MarketParams
    ) -> None:
        self._params = params
        self._campaign = campaign
        self._rng = Rng(key)
        self.opens_at = datetime(depart.year, depart.month, depart.day, tzinfo=UTC) - timedelta(
            days=params.sale_opens_days
        )
        spread = params.level_spread
        noise = 1 - spread + 2 * spread * self._rng.random()
        self.prices = tuple(
            round_half_up(level * params.weekday[depart.weekday()] * noise * step)
            for step in params.ladder
        )

    @cached_property
    def steps(self) -> list[int]:
        """Degrau da escada de tarifas em cada intervalo, da abertura da venda à decolagem."""
        params, rng = self._params, self._rng
        top = len(params.ladder) - 1
        per_day = 24 // params.slot_hours
        shape = rng.random() + rng.random() + rng.random() - 1.5
        step = min(
            top, max(0, round_half_up(params.start.mean + params.start.spread * shape / 0.5))
        )
        path = [step]
        for slot in range(1, params.sale_opens_days * per_day):
            days_left = params.sale_opens_days - slot / per_day
            draw = rng.random()
            jump = params.advance_purchase.get(int(days_left)) if days_left % 1 == 0 else None
            if jump is not None:
                direction = 1 if draw < jump else 0
            else:
                move = next(item for item in params.daily if days_left > item.above_days)
                if draw < move.up / per_day:
                    direction = 1
                elif draw < (move.up + move.down) / per_day:
                    direction = -1
                else:
                    direction = 0
            if direction:
                size = 1 if rng.random() < params.one_step_share else 2
                step = min(top, max(0, step + direction * size))
            path.append(step)
        return path

    def slot(self, at: datetime) -> int:
        hours = (at - self.opens_at).total_seconds() / 3600
        return min(len(self.steps) - 1, max(0, int(hours // self._params.slot_hours)))

    def price(self, at: datetime) -> int:
        step = self.steps[self.slot(at)] + self._campaign.shift(at)
        return self.prices[min(len(self.prices) - 1, max(0, step))]


class Market:
    """Todos os voos de uma rota, sorteados a partir de uma semente."""

    def __init__(self, seed: str, origin: str, destination: str) -> None:
        self.seed = seed
        self.origin = origin
        self.destination = destination
        self.route = routes()[route_key(origin, destination)]
        self.airlines = tuple(sorted(self.route.cias))
        pair = route_key(origin, destination)
        self._campaigns = {
            code: Campaign(f"{seed}|campanha|{pair}|{code}", market_params())
            for code in self.airlines
        }
        self._cache: dict[tuple[str, date, str], Itinerary] = {}

    def itinerary(self, origin: str, destination: str, depart: date, airline: str) -> Itinerary:
        cached = self._cache.get((origin, depart, airline))
        if cached is None:
            key = f"{self.seed}|{origin}|{destination}|{depart.isoformat()}|{airline}"
            level = self.route.tarifa * self.route.cias[airline][1]
            campaign = self._campaigns[airline]
            cached = Itinerary(key, level, depart, campaign, market_params())
            self._cache[origin, depart, airline] = cached
        return cached

    def fare(self, watch: Watch, depart: date, airline: str, at: datetime) -> int:
        """Ida e volta é a soma dos dois trechos na mesma companhia."""
        fare = self.itinerary(self.origin, self.destination, depart, airline).price(at)
        if watch.stay_days is not None:
            back = depart + timedelta(days=watch.stay_days)
            fare += self.itinerary(self.destination, self.origin, back, airline).price(at)
        return fare

    def offers(self, watch: Watch, depart: date, at: datetime) -> list[Offer]:
        comeback = depart + timedelta(days=watch.stay_days) if watch.stay_days else None
        return [
            Offer(
                depart=depart,
                comeback=comeback,
                airline=airline,
                fare=self.fare(watch, depart, airline, at),
            )
            for airline in self.accepted(watch)
        ]

    def accepted(self, watch: Watch) -> tuple[str, ...]:
        return tuple(code for code in self.airlines if not watch.airlines or code in watch.airlines)

    def quotes(self, watch: Watch, at: datetime) -> list[Quote]:
        """O que o calendário devolve: o menor preço de cada dia da janela."""
        days = (watch.depart_to - watch.depart_from).days + 1
        result = []
        for offset in range(days):
            depart = watch.depart_from + timedelta(days=offset)
            offers = self.offers(watch, depart, at)
            if offers:
                cheapest = min(offers, key=lambda offer: (offer.fare, offer.airline))
                result.append(Quote(depart=depart, comeback=cheapest.comeback, fare=cheapest.fare))
        return result
