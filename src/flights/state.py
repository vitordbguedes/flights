"""Memória do agente: um arquivo JSON por instalação, lido no começo e gravado no fim.

O GitHub Actions apaga a máquina a cada execução. Tudo que o agente precisa lembrar (leituras,
avisos, buscas gastas, mensagens já lidas) fica aqui e é versionado em um ramo só de dados.
"""

from __future__ import annotations

import os
from datetime import date, datetime
from pathlib import Path

from pydantic import BaseModel, Field

from flights.models import Kind, Outcome, Status

MAX_READINGS = 500


class Reading(BaseModel):
    at: datetime
    outcome: Outcome
    bound: int | None = None  # menor custo possível na varredura; é o que o histórico compara
    total: int | None = None  # custo exato, quando houve busca de detalhe
    fare: int | None = None
    depart: date | None = None
    comeback: date | None = None
    airline: str | None = None
    kind: Kind | None = None
    stopped_by: str | None = None
    cause: str | None = None
    searches: int = 0


class Alert(BaseModel):
    at: datetime
    kind: Kind
    total: int
    depart: date
    comeback: date | None = None
    airline: str


class WatchState(BaseModel):
    status: Status = Status.ACTIVE
    started_at: datetime
    target: int | None = None  # meta trocada pelo Telegram; None usa a do arquivo
    readings: list[Reading] = Field(default_factory=list)
    alerts: list[Alert] = Field(default_factory=list)
    warned_blind: bool = False

    @property
    def successes(self) -> list[Reading]:
        return [reading for reading in self.readings if reading.outcome is not Outcome.BLIND]

    @property
    def last_check(self) -> datetime | None:
        return self.readings[-1].at if self.readings else None

    def add(self, reading: Reading) -> None:
        self.readings.append(reading)
        del self.readings[:-MAX_READINGS]


class Usage(BaseModel):
    """Buscas gastas no ciclo atual da cota."""

    cycle_start: date
    used: int = 0


class AgentState(BaseModel):
    version: int = 2
    usage: Usage
    watches: dict[str, WatchState] = Field(default_factory=dict)
    telegram_offset: int = 0


def load(path: Path, today: date) -> AgentState:
    if not path.exists():
        return AgentState(usage=Usage(cycle_start=today))
    return AgentState.model_validate_json(path.read_text(encoding="utf-8"))


def save(path: Path, state: AgentState) -> None:
    """Grava em um arquivo ao lado e troca: uma queda no meio não corrompe a memória."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(state.model_dump_json(indent=1, exclude_none=True), encoding="utf-8")
    os.replace(temporary, path)
