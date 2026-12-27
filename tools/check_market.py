"""Confere se o mercado simulado devolve os números que ele deveria imitar.

Mede o simulador como quem mede o mercado: sorteia voos, olha o preço a cada 6 horas nos 60 dias
antes da partida e compara com as referências. Grava `data/analise/calibracao.json`.

Uso:
    uv run python tools/check_market.py
"""

from __future__ import annotations

import json
import math
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from statistics import fmean, pstdev, stdev
from typing import Any

from flights.market import Campaign, Itinerary
from flights.rng import Rng
from flights.spec import market_params

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "analise" / "calibracao.json"
MARKET = ROOT / "data" / "analise" / "mercado.json"

SEED = "calibracao"
FLIGHTS = 3000
CAMPAIGNS = 400
MONTHS = 12
DAYS = 60
SLOT = timedelta(hours=6)
WILLIAMS = "https://cowles.yale.edu/sites/default/files/2022-09/d2103-r.pdf"
ANAC = "ANAC, via tools/measure_market.py"


def sampled_paths() -> list[list[int]]:
    """Preço de cada voo a cada 6 horas, de 60 dias antes até a véspera da partida."""
    params, rng, paths = market_params(), Rng(f"{SEED}|partidas"), []
    for index in range(FLIGHTS):
        day = date(2026, 6, 1) + timedelta(days=rng.below(180))
        campaign = Campaign(f"{SEED}|campanha|{index}", params)
        flight = Itinerary(f"{SEED}|voo|{index}", 500.0, day, campaign, params)
        takeoff = datetime(day.year, day.month, day.day, tzinfo=UTC)
        opening = takeoff - timedelta(days=DAYS)
        paths.append([flight.price(opening + SLOT * slot) for slot in range(DAYS * 4 - 3)])
    return paths


def at(path: list[int], days_before: float) -> int:
    return path[int((DAYS - days_before) * 4)]


def rose_crossing(paths: list[list[int]], days_before: int) -> float:
    return fmean(at(path, days_before) > at(path, days_before + 0.25) for path in paths)


def monthly_volatility() -> float:
    """Desvio da tarifa média mensal de uma companhia em uma rota, só com o que a campanha move."""
    params = market_params()
    ratio = params.ladder[1] / params.ladder[0]
    start = params.campaign.starts_on
    opening = datetime(start.year, start.month, start.day, tzinfo=UTC)
    deviations = []
    for index in range(CAMPAIGNS):
        campaign = Campaign(f"{SEED}|mes|{index}", params)
        months = [
            math.log(
                fmean(
                    ratio ** campaign.shift(opening + SLOT * (month * 120 + slot))
                    for slot in range(120)
                )
            )
            for month in range(MONTHS)
        ]
        changes = [after - before for before, after in pairwise(months)]
        deviations.append(stdev(changes) / math.sqrt(2))
    return fmean(deviations)


def main() -> None:
    paths = sampled_paths()
    unique = sorted(len(set(path)) for path in paths)
    logs = [math.log(price) for path in paths for price in path]
    market = json.loads(MARKET.read_text(encoding="utf-8"))
    inside = [
        math.sqrt(month["dispersao_total"] ** 2 - month["dispersao_entre_rotas"] ** 2)
        for month in market["dentro_da_rota"]["meses"]
    ]
    changes = fmean(sum(a != b for a, b in pairwise(path)) for path in paths)
    rows: dict[str, dict[str, Any]] = {
        "changes": {"referencia": 10.6, "simulador": round(changes, 1), "fonte": WILLIAMS},
        "unique": {
            "referencia": 7,
            "simulador": round(fmean(unique), 1),
            "fonte": WILLIAMS,
        },
        "growth": {
            "referencia": 2,
            "simulador": round(
                fmean(at(path, 1) for path in paths) / fmean(at(path, DAYS) for path in paths), 2
            ),
            "fonte": WILLIAMS,
        },
        "cross21": {
            "referencia": "underHalf",
            "simulador": round(100 * rose_crossing(paths, 21)),
            "fonte": WILLIAMS,
        },
        "cross14": {
            "referencia": "overHalf",
            "simulador": round(100 * rose_crossing(paths, 14)),
            "fonte": WILLIAMS,
        },
        "cross7": {
            "referencia": "sixty",
            "simulador": round(100 * rose_crossing(paths, 7)),
            "fonte": WILLIAMS,
        },
        "spread": {
            "referencia": round(fmean(inside), 2),
            "menor": round(min(inside), 2),
            "maior": round(max(inside), 2),
            "simulador": round(pstdev(logs), 2),
            "fonte": ANAC,
        },
        "monthly": {
            "referencia": round(market["oscilacao_mensal"]["desvio_mensal_ponderado"], 2),
            "simulador": round(monthly_volatility(), 2),
            "fonte": ANAC,
        },
    }
    result = {
        "nota": "Simulador medido com tools/check_market.py. Referências em docs/analise.",
        "voos": FLIGHTS,
        "linhas": rows,
    }
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for name, row in rows.items():
        print(f"{name:10} referência {row['referencia']!s:>10}  simulador {row['simulador']}")


if __name__ == "__main__":
    main()
