"""Os fatos de um aviso. Tudo que a mensagem pode afirmar está aqui e veio do código."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from flights.cost import Cost
from flights.models import Kind


@dataclass(frozen=True, slots=True)
class Facts:
    kind: Kind
    lang: str
    origin: str
    destination: str
    depart: date
    comeback: date | None
    airline: str
    cost: Cost
    target: int
    ceiling: int
    days_left: int
    readings: int
    last_alert: int | None = None
    returned: bool = False  # subiu depois do último aviso e voltou ao mesmo patamar

    @property
    def total(self) -> int:
        return self.cost.total
