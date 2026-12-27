"""Tipos do domínio.

Convenções: dinheiro é inteiro em reais, horário é sempre UTC e data é o dia do voo.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from enum import StrEnum
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from flights.spec import LANGUAGES

MAX_WINDOW_DAYS = 200  # limite de uma busca no calendário do Google Flights

Place = Annotated[str, StringConstraints(pattern=r"^([A-Z]{3}|/[mg]/[0-9a-z_]+)$")]
AirlineCode = Annotated[str, StringConstraints(pattern=r"^[A-Z0-9]{2}$")]


class Kind(StrEnum):
    """Por que vale avisar."""

    TARGET = "target"  # o custo total bateu a meta
    LOW = "low"  # acima da meta, mas entre os mais baixos que a própria vigia já viu
    DEADLINE = "deadline"  # o prazo para decidir está acabando e o preço cabe no teto


class Outcome(StrEnum):
    ALERT = "alert"
    SILENCE = "silence"
    BLIND = "blind"  # sem leitura: não é silêncio, é falta de informação


class Status(StrEnum):
    ACTIVE = "active"
    PAUSED = "paused"
    BOUGHT = "bought"
    EXPIRED = "expired"


class Watch(BaseModel):
    """O que a pessoa quer comprar e até quanto aceita pagar, em custo total."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9-]{1,40}$")]
    origin: Place
    destination: Place
    origin_name: str = ""
    destination_name: str = ""
    depart_from: date
    depart_to: date
    stay_days: int | None = Field(default=None, ge=1, le=60)
    buy_by: date
    target: int = Field(gt=0)
    ceiling: int = Field(gt=0)
    bags: int = Field(default=0, ge=0, le=3)
    seat_fee: int = Field(default=0, ge=0)
    points_credit: dict[AirlineCode, int] = Field(default_factory=dict)
    airlines: frozenset[AirlineCode] = frozenset()
    weekdays: frozenset[Annotated[int, Field(ge=0, le=6)]] = frozenset()
    max_stops: int | None = Field(default=None, ge=0, le=2)
    lang: str = "pt"

    @model_validator(mode="after")
    def _coherent(self) -> Self:
        if self.origin == self.destination:
            raise ValueError("origem e destino são iguais")
        if self.depart_to < self.depart_from:
            raise ValueError("a janela de ida termina antes de começar")
        if (self.depart_to - self.depart_from).days > MAX_WINDOW_DAYS:
            raise ValueError(f"a janela de ida passa de {MAX_WINDOW_DAYS} dias")
        if self.buy_by > self.depart_to:
            raise ValueError("o prazo de compra é depois do último dia de ida")
        if self.target > self.ceiling:
            raise ValueError("a meta é maior que o teto")
        if self.lang not in LANGUAGES:
            raise ValueError(f"idioma sem mensagens: {self.lang}")
        return self

    @property
    def legs(self) -> int:
        return 1 if self.stay_days is None else 2

    def accepts(self, depart: date) -> bool:
        inside = self.depart_from <= depart <= self.depart_to
        return inside and (not self.weekdays or depart.weekday() in self.weekdays)


class Quote(BaseModel):
    """Uma data da varredura: o menor preço do dia, sem dizer de qual companhia."""

    model_config = ConfigDict(frozen=True)

    depart: date
    comeback: date | None = None
    fare: int = Field(gt=0)


class Offer(BaseModel):
    """Um voo do detalhe: companhia conhecida, então o custo total é exato."""

    model_config = ConfigDict(frozen=True)

    depart: date
    comeback: date | None = None
    airline: str
    fare: int = Field(gt=0)
    departs_at: str | None = None
    stops: int | None = None
    link: str | None = None


def utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        raise ValueError("horário sem fuso")
    return value.astimezone(UTC)
