from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

import pytest

from flights.models import Watch
from flights.telegram import Command, Inbox, TelegramError

START = datetime(2026, 9, 1, 12, 17, tzinfo=UTC)


def make_watch(**changes: Any) -> Watch:
    base: dict[str, Any] = {
        "id": "teste",
        "origin": "SAO",
        "destination": "REC",
        "depart_from": date(2026, 10, 20),
        "depart_to": date(2026, 11, 16),
        "stay_days": 7,
        "buy_by": date(2026, 9, 30),
        "target": 700,
        "ceiling": 1000,
        "bags": 1,
    }
    return Watch(**(base | changes))


@pytest.fixture
def watch() -> Watch:
    return make_watch()


class Outbox:
    """Telegram de mentira: guarda o que foi enviado e entrega comandos quando pedirem."""

    def __init__(self) -> None:
        self.sent: list[str] = []
        self.commands: list[Command] = []
        self.broken = False

    def send(self, html: str, button: tuple[str, str] | None = None) -> None:  # noqa: ARG002
        if self.broken:
            raise TelegramError("sendMessage: ConnectError")
        self.sent.append(html)

    def read(self, offset: int) -> Inbox:
        commands, self.commands = tuple(self.commands), []
        return Inbox(commands, offset + len(commands))


@pytest.fixture
def outbox() -> Outbox:
    return Outbox()
