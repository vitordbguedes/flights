"""Quando gastar uma busca.

A versão 1 gastava 18 buscas a cada execução e consumiu a cota do mês em cinco dias. Aqui o
relógio do GitHub só acorda o agente; quem decide se vale buscar é este módulo.

A conta: com R buscas livres e H horas até a cota renovar, uma leitura de custo c pode
acontecer a cada c * H / R horas. Depois de esperar esse tempo e gastar c, a razão H / R
continua a mesma, então o ritmo é constante e a cota chega ao fim do ciclo sem estourar. Se
um detalhe gasta uma busca a mais, R cai, o intervalo cresce e a conta se corrige sozinha.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

MIN_GAP_HOURS = 1.0  # a fonte guarda a resposta por uma hora: antes disso é o mesmo dado


@dataclass(frozen=True, slots=True)
class Budget:
    quota: int
    reserve: int
    used: int
    renews_at: datetime

    @property
    def left(self) -> int:
        return max(0, self.quota - self.reserve - self.used)


@dataclass(frozen=True, slots=True)
class Load:
    """Uma vigia aos olhos do planejador."""

    id: str
    cost: int  # buscas de uma varredura
    last_check: datetime | None
    weight: int = 1


@dataclass(frozen=True, slots=True)
class Turn:
    id: str
    due: bool
    reason: str  # first | due | wait | no_budget
    gap_hours: float | None
    next_at: datetime | None


def gap_hours(load: Load, loads: Sequence[Load], budget: Budget, now: datetime) -> float | None:
    if budget.left < load.cost:
        return None
    hours_left = max((budget.renews_at - now).total_seconds() / 3600, 0.0)
    total_weight = sum(item.weight for item in loads)
    gap = load.cost * hours_left * total_weight / (budget.left * load.weight)
    return max(MIN_GAP_HOURS, gap)


def plan(loads: Sequence[Load], budget: Budget, now: datetime) -> list[Turn]:
    """Decide a vez de cada vigia. As que venceram há mais tempo vêm primeiro."""
    turns = [_turn(load, loads, budget, now) for load in loads]
    return sorted(turns, key=lambda turn: (turn.next_at or now, turn.id))


def _turn(load: Load, loads: Sequence[Load], budget: Budget, now: datetime) -> Turn:
    gap = gap_hours(load, loads, budget, now)
    if gap is None:
        return Turn(load.id, False, "no_budget", None, budget.renews_at)
    if load.last_check is None:
        return Turn(load.id, True, "first", gap, now)
    next_at = load.last_check + timedelta(hours=gap)
    due = now >= next_at
    return Turn(load.id, due, "due" if due else "wait", gap, next_at)
