"""Custo total: tarifa, bagagem, assento e pontos.

A varredura devolve o menor preço de cada dia sem dizer a companhia. Para não gastar uma
busca de detalhe à toa, nem descartar um dia bom, ela usa um limite inferior: a tarifa mais
o menor custo extra possível entre as companhias aceitas. O custo verdadeiro nunca fica
abaixo dele, então um dia reprovado pelo limite seria reprovado também pelo valor exato.
"""

from __future__ import annotations

from dataclasses import dataclass

from flights.models import Offer, Quote, Watch
from flights.spec import bag_fees


@dataclass(frozen=True, slots=True)
class Cost:
    fare: int
    bags: int
    seat: int
    credit: int

    @property
    def total(self) -> int:
        return self.fare + self.bags + self.seat - self.credit


def bag_fee(airline: str) -> int:
    """Taxa da companhia; para uma desconhecida, a maior da tabela, para não prometer barato."""
    fees = bag_fees()
    return fees.get(airline, max(fees.values()))


def exact(watch: Watch, offer: Offer) -> Cost:
    return Cost(
        fare=offer.fare,
        bags=bag_fee(offer.airline) * watch.bags * watch.legs,
        seat=watch.seat_fee * watch.legs,
        credit=watch.points_credit.get(offer.airline, 0),
    )


def lower_bound(watch: Watch, quote: Quote) -> int:
    airlines = watch.airlines or frozenset(bag_fees())
    extras = (
        bag_fee(code) * watch.bags * watch.legs - watch.points_credit.get(code, 0)
        for code in airlines | (frozenset(watch.points_credit) if not watch.airlines else set())
    )
    return quote.fare + min(extras) + watch.seat_fee * watch.legs
