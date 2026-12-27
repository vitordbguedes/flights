"""A regra que decide se a pessoa é chamada.

Não há modelo de linguagem aqui. A decisão sai de cinco portões, avaliados sempre todos,
para que o registro mostre o valor medido e o limite de cada um, inclusive quando a resposta
é ficar em silêncio.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from flights.models import Kind, Outcome
from flights.spec import RuleParams


@dataclass(frozen=True, slots=True)
class LastAlert:
    total: int
    kind: Kind
    hours_ago: float
    peak_since: int


@dataclass(frozen=True, slots=True)
class Situation:
    total: int | None  # None quando a fonte não respondeu
    exact: bool  # False quando o valor é o limite inferior da varredura
    target: int
    ceiling: int
    days_left: int
    history: Sequence[int] = ()
    last_alert: LastAlert | None = None
    deadline_sent: bool = False


@dataclass(frozen=True, slots=True)
class Gate:
    id: str
    passed: bool | None  # None: ainda depende da busca de detalhe
    value: int | None = None
    limit: int | None = None


@dataclass(frozen=True, slots=True)
class Decision:
    outcome: Outcome
    kind: Kind | None
    gates: tuple[Gate, ...]

    @property
    def stopped_by(self) -> str | None:
        return next((gate.id for gate in self.gates if gate.passed is False), None)

    @property
    def needs_detail(self) -> bool:
        """Só falta confirmar o preço exato: vale gastar uma busca de detalhe."""
        return self.stopped_by is None and any(gate.passed is None for gate in self.gates)


def low_mark(history: Sequence[int], params: RuleParams) -> int | None:
    """O valor abaixo do qual um preço é baixo para o que esta vigia já viu.

    Precisa estar entre os mais baixos e também cair abaixo do valor típico. Sem a segunda
    condição, um preço parado há dias empataria com o próprio histórico e viraria aviso.
    """
    if len(history) < params.low_min_readings:
        return None
    ordered = sorted(history)
    rank = -(-params.low_quantile_pct * len(ordered) // 100)  # divisão inteira para cima
    typical = ordered[(len(ordered) - 1) // 2]
    return min(ordered[max(rank, 1) - 1], drop_limit(typical, params))


def drop_limit(total: int, params: RuleParams) -> int:
    """Quanto o preço precisa cair desde o último aviso para merecer outro."""
    return total * (100 - params.min_drop_pct) // 100


def decide(situation: Situation, params: RuleParams) -> Decision:
    total = situation.total
    if total is None:
        return Decision(Outcome.BLIND, None, (Gate("reading", False),))

    kind, reference = _reason(situation, total, params)
    gates = (
        Gate("reading", True, total),
        Gate("ceiling", total <= situation.ceiling, total, situation.ceiling),
        Gate("reason", kind is not None, total, reference),
        _novelty(situation, total, kind, params),
        Gate("confirmed", True if situation.exact else None, total),
    )
    alert = all(gate.passed for gate in gates)
    return Decision(Outcome.ALERT if alert else Outcome.SILENCE, kind, gates)


def _reason(situation: Situation, total: int, params: RuleParams) -> tuple[Kind | None, int]:
    if total <= situation.target:
        return Kind.TARGET, situation.target
    mark = low_mark(situation.history, params)
    if mark is not None and total <= mark:
        return Kind.LOW, mark
    if situation.days_left <= params.last_call_days and total <= situation.ceiling:
        return Kind.DEADLINE, situation.ceiling
    return None, max(situation.target, mark or 0)


def _novelty(situation: Situation, total: int, kind: Kind | None, params: RuleParams) -> Gate:
    last = situation.last_alert
    if last is None:
        return Gate("novelty", True)
    limit = drop_limit(last.total, params)
    if total <= limit:
        return Gate("novelty", True, total, limit)
    if kind is Kind.TARGET and last.kind is not Kind.TARGET:
        return Gate("novelty", True, total, situation.target)  # primeira vez na meta
    if kind is Kind.DEADLINE and not situation.deadline_sent:
        return Gate("novelty", True, total, situation.ceiling)
    # O preço foi embora por dias e voltou ao que era: quem perdeu o primeiro aviso merece outro.
    left = last.peak_since * 100 >= last.total * (100 + params.min_drop_pct)
    if last.hours_ago >= params.rearm_hours and left and total <= last.total:
        return Gate("novelty", True, total, last.total)
    return Gate("novelty", False, total, limit)
