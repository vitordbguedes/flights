"""Texto padrão do aviso, montado só com os fatos.

A mensagem sai completa daqui, em cinco idiomas, sem modelo nenhum. O modelo pode acrescentar
uma frase de contexto; se ele falhar, demorar ou errar um número, ninguém percebe a falta.
"""

from __future__ import annotations

import html
from dataclasses import dataclass
from datetime import date
from typing import Any

from flights.models import Kind
from flights.spec import messages
from flights.writer.facts import Facts


@dataclass(frozen=True, slots=True)
class Message:
    title: str
    lines: tuple[str, ...]
    footer: str
    button: str

    def as_html(self) -> str:
        body = "\n".join(html.escape(line, quote=False) for line in self.lines)
        title, footer = (html.escape(text, quote=False) for text in (self.title, self.footer))
        return f"<b>{title}</b>\n\n{body}\n\n{footer}"


def money(value: int, lang: str) -> str:
    style = messages(lang)["money"]
    digits = f"{value:,}".replace(",", style["thousands"])
    return f"{style['prefix']}{digits}{style['suffix']}"


def day(value: date, lang: str) -> str:
    text = messages(lang)
    return str(
        text["date"].format(
            weekday=text["weekdays"][value.weekday()],
            day=value.day,
            month=text["months"][value.month - 1],
        )
    )


def compose(facts: Facts, note: str | None = None) -> Message:
    text = messages(facts.lang)
    total = money(facts.total, facts.lang)
    lines = [_trip(facts, text), _cost(facts, text), _why(facts, text)]
    if facts.returned:
        lines.append(text["back"])
    elif facts.last_alert is not None:
        lines.append(text["again"].format(last=money(facts.last_alert, facts.lang)))
    if note:
        lines.append(note)
    commands = text["commands"]
    return Message(
        title=text["headline"][facts.kind].format(
            origin=facts.origin, destination=facts.destination, total=total
        ),
        lines=tuple(lines),
        footer=text["next"].format(
            bought=commands["bought"],
            stop=commands["stop"],
            target_command=commands["target"],
            example=example_target(facts.total),
        ),
        button=text["button"],
    )


def example_target(total: int) -> int:
    """Sugestão de meta no rodapé: cerca de 10% abaixo do preço atual, em número redondo."""
    return max(10, total * 9 // 100 * 10)


def _trip(facts: Facts, text: dict[str, Any]) -> str:
    depart = day(facts.depart, facts.lang)
    if facts.comeback is None:
        return str(text["trip"]["one_way"].format(depart=depart, airline=facts.airline))
    comeback = day(facts.comeback, facts.lang)
    return str(
        text["trip"]["round"].format(depart=depart, comeback=comeback, airline=facts.airline)
    )


def _cost(facts: Facts, text: dict[str, Any]) -> str:
    labels, cost, lang = text["cost"], facts.cost, facts.lang
    line = str(labels["fare"].format(fare=money(cost.fare, lang)))
    if cost.bags:
        line += " + " + labels["bags"].format(bags=money(cost.bags, lang))
    if cost.seat:
        line += " + " + labels["seat"].format(seat=money(cost.seat, lang))
    if cost.credit:
        line += " − " + labels["credit"].format(credit=money(cost.credit, lang))
    return f"{line} = {money(cost.total, lang)}."


def _why(facts: Facts, text: dict[str, Any]) -> str:
    why, lang = text["why"], facts.lang
    gap = facts.target - facts.total
    key = str(facts.kind)
    if facts.kind is Kind.TARGET and gap == 0:
        key = "target_exact"
    elif facts.kind is Kind.DEADLINE and facts.days_left <= 1:
        key = "deadline_one" if facts.days_left == 1 else "deadline_today"
    return str(
        why[key].format(
            gap=money(gap, lang),
            target=money(facts.target, lang),
            ceiling=money(facts.ceiling, lang),
            days=facts.days_left,
        )
    )
