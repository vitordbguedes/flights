"""Silêncio precisa significar "o preço não pede decisão", nunca "o agente quebrou".

Na versão 1 a fonte recusou onze execuções seguidas e ninguém ficou sabendo: a falta de aviso
parecia preço alto. Este módulo separa as duas coisas e avisa quando a vigia está às cegas.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

BLIND_AFTER_HOURS = 24.0


@dataclass(frozen=True, slots=True)
class Pulse:
    """Situação da leitura de uma vigia."""

    last_success: datetime | None
    started_at: datetime
    warned: bool


@dataclass(frozen=True, slots=True)
class HealthEvent:
    kind: str  # blind | recovered
    hours: int


def assess(pulse: Pulse, read_now: bool, now: datetime) -> HealthEvent | None:
    since = pulse.last_success or pulse.started_at
    hours = (now - since).total_seconds() / 3600
    if read_now:
        return HealthEvent("recovered", int(hours)) if pulse.warned else None
    if hours >= BLIND_AFTER_HOURS and not pulse.warned:
        return HealthEvent("blind", int(hours))
    return None
