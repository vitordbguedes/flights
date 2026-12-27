"""Telegram sem servidor: envia mensagens e lê os comandos na próxima vez que o agente acorda.

Não há webhook. A cada execução o agente pergunta ao Telegram o que chegou desde a última
vez, então /comprei e /parar funcionam mesmo com tudo rodando em GitHub Actions. Mensagem de
outra conversa é ignorada: o endereço do bot é público, a vigia não.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from flights.spec import LANGUAGES, messages

API = "https://api.telegram.org/bot{token}/{method}"


@dataclass(frozen=True, slots=True)
class Command:
    name: str  # bought | stop | resume | target | status
    argument: str = ""


@dataclass(frozen=True, slots=True)
class Inbox:
    commands: tuple[Command, ...]
    offset: int


class Notifier(Protocol):
    def send(self, html: str, button: tuple[str, str] | None = None) -> None: ...

    def read(self, offset: int) -> Inbox: ...


def parse_command(text: str) -> Command | None:
    """Aceita o comando em qualquer um dos cinco idiomas, com ou sem o nome do bot."""
    match = re.match(r"^\s*(/[a-z]+)(?:@\w+)?(?:\s+(.*))?$", text, flags=re.IGNORECASE | re.DOTALL)
    if not match:
        return None
    word = match.group(1).lower()
    for lang in LANGUAGES:
        for name, command in messages(lang)["commands"].items():
            if word == command:
                return Command(name, (match.group(2) or "").strip())
    return None


def parse_amount(text: str) -> int | None:
    """ "850", "R$ 1.250" e "1,250.00" são valores; "uns 800" não."""
    match = re.fullmatch(
        r"(?:R\$\s*)?(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:[.,]\d{2})?(?:\s*R\$)?", text.strip()
    )
    return int(re.sub(r"\D", "", match.group(1))) if match else None


class Telegram:
    def __init__(self, token: str, chat_id: str, client: httpx.Client | None = None) -> None:
        self._token = token
        self._chat_id = chat_id
        self._client = client or httpx.Client(timeout=20)

    def send(self, html: str, button: tuple[str, str] | None = None) -> None:
        body: dict[str, Any] = {
            "chat_id": self._chat_id,
            "text": html,
            "parse_mode": "HTML",
            "link_preview_options": {"is_disabled": True},
        }
        if button:
            label, url = button
            body["reply_markup"] = {"inline_keyboard": [[{"text": label, "url": url}]]}
        self._call("sendMessage", body)

    def read(self, offset: int) -> Inbox:
        updates = self._call("getUpdates", {"offset": offset, "allowed_updates": ["message"]})
        commands = []
        for update in updates:
            offset = max(offset, int(update["update_id"]) + 1)
            message = update.get("message") or {}
            if str(message.get("chat", {}).get("id")) != self._chat_id:
                continue
            command = parse_command(message.get("text") or "")
            if command:
                commands.append(command)
        return Inbox(tuple(commands), offset)

    def _call(self, method: str, body: dict[str, Any]) -> Any:
        """Levanta erro sem repetir a URL, porque ela contém o token do bot."""
        try:
            response = self._client.post(API.format(token=self._token, method=method), json=body)
            payload = response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise TelegramError(f"{method}: {type(error).__name__}") from None
        if not payload.get("ok"):
            raise TelegramError(f"{method}: {payload.get('description', response.status_code)}")
        return payload["result"]


class TelegramError(Exception):
    pass


class Console:
    """Notificador de terminal, para rodar sem Telegram."""

    def send(self, html: str, button: tuple[str, str] | None = None) -> None:
        print(re.sub(r"</?b>", "", html))
        if button:
            print(f"[{button[0]}] {button[1]}")

    def read(self, offset: int) -> Inbox:
        return Inbox((), offset)
