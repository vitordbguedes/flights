"""Confere a frase do modelo antes de alguém ler.

Cada número precisa existir nos fatos, com a mesma unidade: "R$ 23" não passa só porque houve
23 leituras. Companhia, cidade e mês precisam ser os da oferta, e promessa sobre o futuro do
preço é recusada, porque nenhum dado aqui sustenta previsão. Uma falha descarta a frase inteira.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass

from flights.spec import airline_names, cities, messages
from flights.writer.facts import Facts

MAX_LENGTH = 240

_NUMBER = re.compile(r"(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?!\d)")
_MONEY_BEFORE = re.compile(r"(?:r\$|brl)\s*$")
_MONEY_AFTER = re.compile(r"^\s*(?:r\$|brl|reais|real)")
_PERCENT_AFTER = re.compile(r"^\s*%")
_DAYS_AFTER = re.compile(r"^\s*(?:dias?|days?|giorni|giorno|jours?)\b")
_READINGS_AFTER = re.compile(r"^\s*(?:leituras?|readings?|lecturas?|letture|lettura|releves?)\b")
_MARKUP = re.compile(r"[<>\n]|https?:|www\.")


@dataclass(frozen=True, slots=True)
class Mark:
    start: int
    end: int
    kind: str  # money | percent | days | readings | number | airline | city | month | promise ...
    ok: bool


@dataclass(frozen=True, slots=True)
class Verdict:
    marks: tuple[Mark, ...]

    @property
    def ok(self) -> bool:
        return all(mark.ok for mark in self.marks)


def fold(text: str) -> str:
    """Minúsculas sem acento, um caractere por caractere, para as posições continuarem valendo."""
    return "".join(unicodedata.normalize("NFD", char)[0].lower()[0] for char in text)


def verify(text: str, facts: Facts) -> Verdict:
    plain = fold(text)
    marks = [
        *_numbers(plain, facts),
        *_names(plain, "airline", airline_names().values(), {facts.airline}),
        *_names(
            plain,
            "city",
            (city.name for city in cities().values()),
            {facts.origin, facts.destination},
        ),
        *_months(plain, facts),
        *_promises(plain, facts.lang),
    ]
    if not text.strip() or len(text) > MAX_LENGTH:
        marks.append(Mark(min(MAX_LENGTH, len(text)), len(text), "length", False))
    marks.extend(Mark(m.start(), m.end(), "markup", False) for m in _MARKUP.finditer(text))
    return Verdict(tuple(sorted(marks, key=lambda mark: (mark.start, mark.end))))


def allowed_numbers(facts: Facts) -> dict[str, set[int]]:
    cost, last = facts.cost, facts.last_alert
    totals = [facts.target, facts.ceiling, *([last] if last is not None else [])]
    gaps = [other - facts.total for other in totals]
    amounts = {cost.fare, cost.bags, cost.seat, cost.credit, facts.total, *totals, *gaps}
    percents: set[int] = set()
    for other in totals:
        change = abs(other - facts.total) * 100
        percents |= {change // other, (2 * change + other) // (2 * other)}
    dates = [facts.depart, *([facts.comeback] if facts.comeback else [])]
    return {
        "money": {amount for amount in amounts if amount > 0},
        "percent": {percent for percent in percents if percent > 0},
        "days": {facts.days_left},
        "readings": {facts.readings},
        "number": {date.day for date in dates} | {date.year for date in dates},
    }


def _numbers(plain: str, facts: Facts) -> list[Mark]:
    allowed = allowed_numbers(facts)
    marks = []
    for match in _NUMBER.finditer(plain):
        before, after = plain[: match.start()], plain[match.end() :]
        if _MONEY_BEFORE.search(before) or _MONEY_AFTER.search(after):
            kind = "money"
        elif _PERCENT_AFTER.search(after):
            kind = "percent"
        elif _DAYS_AFTER.search(after):
            kind = "days"
        elif _READINGS_AFTER.search(after):
            kind = "readings"
        else:
            kind = "number"
        whole = int(re.sub(r"\D", "", match.group(1)))
        cents = int((match.group(2) or "0").ljust(2, "0"))
        ok = cents == 0 and whole in allowed[kind]
        marks.append(Mark(match.start(), match.end(), kind, ok))
    return marks


def _names(plain: str, kind: str, known: Iterable[str], accepted: set[str]) -> list[Mark]:
    good = {fold(name) for name in accepted}
    marks: list[Mark] = []
    for name in sorted({fold(item) for item in known} | good):
        pattern = rf"(?<![a-z0-9]){re.escape(name)}(?![a-z0-9])"
        marks.extend(
            Mark(m.start(), m.end(), kind, name in good) for m in re.finditer(pattern, plain)
        )
    return marks


def _months(plain: str, facts: Facts) -> list[Mark]:
    text = messages(facts.lang)
    good = {facts.depart.month, *([facts.comeback.month] if facts.comeback else [])}
    marks: list[Mark] = []
    for number, name in enumerate(text["month_names"], start=1):
        short = re.escape(fold(text["months"][number - 1]).rstrip("."))
        pattern = rf"(?<![a-z]){fold(name)}(?![a-z])|(?<=\d ){short}(?![a-z])"
        marks.extend(
            Mark(m.start(), m.end(), "month", number in good) for m in re.finditer(pattern, plain)
        )
    return marks


def _promises(plain: str, lang: str) -> list[Mark]:
    marks = []
    for promise in messages(lang)["promises"]:
        needle = fold(promise)
        start = plain.find(needle)
        while start >= 0:
            marks.append(Mark(start, start + len(needle), "promise", False))
            start = plain.find(needle, start + 1)
    return marks
