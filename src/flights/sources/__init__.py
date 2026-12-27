"""De onde vêm os preços. O agente só conhece este contrato."""

from __future__ import annotations

from datetime import date, datetime
from typing import Protocol

from flights.models import Offer, Quote, Watch


class SourceError(Exception):
    """Falha de leitura com a causa já classificada, para o aviso dizer o motivo certo."""

    def __init__(self, cause: str, detail: str = "") -> None:
        super().__init__(f"{cause}: {detail}" if detail else cause)
        self.cause = cause  # quota | network | format | empty | auth


class FareSource(Protocol):
    name: str
    scan_cost: int
    detail_cost: int

    def scan(self, watch: Watch, now: datetime) -> list[Quote]:
        """O menor preço de cada dia da janela. Levanta SourceError se não houver leitura."""
        ...

    def detail(self, watch: Watch, depart: date, now: datetime) -> list[Offer]:
        """Os voos de um dia, com companhia."""
        ...

    def searches_left(self) -> int | None:
        """Quantas buscas o plano ainda tem, ou None quando a fonte não informa."""
        ...
