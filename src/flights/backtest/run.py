"""Roda a comparação e grava o resumo que o site e a documentação citam."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterable, Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict, dataclass
from functools import partial
from math import sqrt
from pathlib import Path
from statistics import fmean, stdev
from typing import Any

from flights.backtest import policies
from flights.backtest.policies import Reader, Result
from flights.backtest.trips import HORIZON_DAYS, Scenario, Trip
from flights.models import Kind
from flights.spec import RuleParams, rule_params

SEED = "flights-2026"
EVERY_ALERT = Reader(frozenset(Kind))
ONLY_TARGET = Reader()

POLICIES: dict[str, Callable[[Trip], Result]] = {
    "hoje": policies.buy_today,
    "todo_dia": policies.look_once_a_day,
    "versao_1": policies.version_one,
    "versao_2": partial(policies.version_two, reader=EVERY_ALERT),
    "melhor": policies.best_possible,
}

SCENARIOS: dict[str, Scenario] = {
    "janela de 1 dia": Scenario(window_days=1),
    "janela de 7 dias": Scenario(window_days=7),
    "janela de 28 dias": Scenario(),
    "janela de 56 dias": Scenario(window_days=56),
    "meta 5% abaixo": Scenario(target_pct=95),
    "meta 15% abaixo": Scenario(target_pct=85),
}


def variants(base: RuleParams) -> dict[str, tuple[RuleParams, Reader]]:
    """Um parâmetro por vez, com os outros no padrão."""
    grid: dict[str, Sequence[int]] = {
        "min_drop_pct": (0, 5, 8, 12),
        "low_quantile_pct": (5, 20, 30),
        "low_min_readings": (6, 20, 30),
        "last_call_days": (0, 4, 7),
        "max_details_per_check": (1, 4),
    }
    result = {"padrão": (base, EVERY_ALERT)}
    for name, values in grid.items():
        for value in values:
            result[f"{name}={value}"] = (base.model_copy(update={name: value}), EVERY_ALERT)
    result["sem aviso de preço baixo"] = (
        base.model_copy(update={"low_min_readings": 10_000}),
        EVERY_ALERT,
    )
    result["compra só na meta ou no prazo"] = (base, ONLY_TARGET)
    return result


@dataclass(frozen=True, slots=True)
class Outcome:
    today: int
    results: dict[str, Result]


def _compare(scenario: Scenario, index: int) -> Outcome:
    trip = Trip(SEED, index, scenario)
    return Outcome(trip.today, {name: policy(trip) for name, policy in POLICIES.items()})


def _sweep(index: int) -> Outcome:
    trip = Trip(SEED, index, Scenario())
    runs = variants(rule_params())
    return Outcome(
        trip.today,
        {
            name: policies.version_two(trip, params, reader)
            for name, (params, reader) in runs.items()
        },
    )


def _map(function: Callable[[int], Outcome], trips: int, workers: int) -> list[Outcome]:
    if workers == 1:
        return [function(index) for index in range(trips)]
    with ProcessPoolExecutor(workers) as pool:
        return list(pool.map(function, range(trips), chunksize=8))


def quantile(ordered: Sequence[float], share: float) -> float:
    position = share * (len(ordered) - 1)
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def summarize(outcomes: Iterable[Outcome], name: str) -> dict[str, float]:
    """Tudo em relação ao preço do primeiro dia: 100 é ter comprado na hora."""
    rows = [(outcome.results[name], outcome.today) for outcome in outcomes]
    ratios = sorted(100 * result.paid / today for result, today in rows)
    margin = 1.96 * stdev(ratios) / sqrt(len(ratios)) if len(ratios) > 1 else 0.0
    summary = {
        "media": fmean(ratios),
        "margem_95": margin,
        **{
            f"p{int(share * 100)}": quantile(ratios, share) for share in (0.1, 0.25, 0.5, 0.75, 0.9)
        },
        "pagou_menos": 100 * fmean(result.paid < today for result, today in rows),
        "pagou_mais": 100 * fmean(result.paid > today for result, today in rows),
        "avisos": fmean(result.alerts for result, _ in rows),
        "buscas": fmean(result.searches for result, _ in rows),
        "leituras": fmean(result.readings for result, _ in rows),
    }
    return {key: round(value, 2) for key, value in summary.items()}


def compare(trips: int, scenario: Scenario, workers: int = 4) -> dict[str, Any]:
    outcomes = _map(partial(_compare, scenario), trips, workers)
    return {
        "viagens": trips,
        "cenario": asdict(scenario),
        "politicas": {name: summarize(outcomes, name) for name in POLICIES},
    }


def sweep(trips: int, workers: int = 4) -> dict[str, Any]:
    """Cada variante contra o padrão nas mesmas viagens; o erro é o da diferença pareada."""
    outcomes = _map(_sweep, trips, workers)
    table = {}
    for name in variants(rule_params()):
        gaps = [
            100 * (outcome.results[name].paid - outcome.results["padrão"].paid) / outcome.today
            for outcome in outcomes
        ]
        margin = 1.96 * stdev(gaps) / sqrt(len(gaps))
        table[name] = {
            **summarize(outcomes, name),
            "diferenca": round(fmean(gaps), 2),
            "diferenca_margem_95": round(margin, 2),
        }
    return {"viagens": trips, "variantes": table}


def run_all(trips: int, small: int, workers: int = 4) -> dict[str, Any]:
    return {
        "nota": (
            "Mercado simulado. Valores em % do melhor custo total do primeiro dia:"
            " 100 é ter comprado na hora."
        ),
        "semente": SEED,
        "horizonte_dias": HORIZON_DAYS,
        "principal": compare(trips, Scenario(), workers),
        "cenarios": {
            name: compare(small, scenario, workers)["politicas"]
            for name, scenario in SCENARIOS.items()
        },
        "cenarios_viagens": small,
        "parametros": sweep(small, workers),
    }


def write(result: dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
