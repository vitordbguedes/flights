"""Constantes compartilhadas com o site.

Tudo que o motor em Python e o motor em TypeScript precisam ler igual mora em `spec/`.
Se um número está aqui dentro do código, ele não é regra de negócio.
"""

from __future__ import annotations

import json
from datetime import date
from functools import cache
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "spec"

LANGUAGES = ("pt", "en", "es", "it", "fr")


class Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class RuleParams(Frozen):
    min_drop_pct: int
    low_quantile_pct: int
    low_min_readings: int
    last_call_days: int
    rearm_hours: int
    max_details_per_check: int


class DailyMove(Frozen):
    above_days: int
    up: float
    down: float


class Start(Frozen):
    mean: float
    spread: float


class CampaignParams(Frozen):
    starts_on: date
    normal_days: int
    sale_days: int
    normal_steps: tuple[int, ...]
    sale_steps: tuple[int, ...]


class MarketParams(Frozen):
    slot_hours: int
    sale_opens_days: int
    ladder: tuple[float, ...]
    start: Start
    level_spread: float
    one_step_share: float
    daily: tuple[DailyMove, ...]
    advance_purchase: dict[int, float]
    campaign: CampaignParams
    weekday: tuple[float, ...]


class Route(Frozen):
    km: int
    tarifa: float
    assentos: int
    cias: dict[str, tuple[float, float]]


class City(Frozen):
    code: str
    name: str
    uf: str


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


@cache
def rule_params() -> RuleParams:
    return RuleParams.model_validate(read_json(SPEC / "rule.json"))


@cache
def market_params() -> MarketParams:
    return MarketParams.model_validate(read_json(SPEC / "market.json"))


@cache
def bag_fees() -> dict[str, int]:
    return {code: int(item["valor"]) for code, item in read_json(SPEC / "fees.json")["bag"].items()}


@cache
def airline_names() -> dict[str, str]:
    return dict(read_json(SPEC / "fees.json")["airlines"])


@cache
def observed_intervals() -> tuple[float, ...]:
    return tuple(read_json(SPEC / "cadence.json")["intervalos_horas"])


@cache
def messages(lang: str) -> dict[str, Any]:
    if lang not in LANGUAGES:
        raise ValueError(f"idioma sem mensagens: {lang}")
    return dict(read_json(SPEC / "messages" / f"{lang}.json"))


@cache
def _routes_file() -> dict[str, Any]:
    return dict(read_json(ROOT / "data" / "rotas" / "rotas.json"))


@cache
def routes() -> dict[str, Route]:
    return {key: Route.model_validate(item) for key, item in _routes_file()["rotas"].items()}


@cache
def cities() -> dict[str, City]:
    return {
        code: City(code=code, name=item[0], uf=item[1])
        for code, item in _routes_file()["cidades"].items()
    }


def route_key(origin: str, destination: str) -> str:
    return "-".join(sorted((origin, destination)))
