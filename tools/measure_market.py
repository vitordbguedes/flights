"""Mede, nos dados da ANAC, o que o simulador precisa imitar. Grava `data/analise/mercado.json`.

Duas perguntas:

1. Quanto da variação de tarifa acontece dentro da mesma rota, no mesmo mês? A ANAC publica
   quantos assentos saíram por até R$ 300, até R$ 500 e acima de R$ 1.500. Uma lognormal
   ajustada a esses três pontos dá a dispersão total; a média de cada rota dá a dispersão entre
   rotas; o resto é variação dentro da rota. A média da curva ajustada é comparada com a média
   real para medir o erro do ajuste.
2. Quanto a tarifa média de uma companhia em uma rota oscila de um mês para o outro, depois de
   tirar o movimento nacional?

Uso:
    uv run --group dados python tools/measure_market.py
"""

from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from itertools import pairwise
from pathlib import Path
from statistics import NormalDist, fmean, median, stdev
from typing import Any

import duckdb

from build_routes import ROOT, load_marts

OUTPUT = ROOT / "data" / "analise" / "mercado.json"
SINCE = "2025-10-01"
VOLATILITY_SINCE = "2023-10-01"
MIN_SEATS_MONTH = 500
MIN_MONTHS = 24


def lognormal(shares: tuple[float, float, float]) -> tuple[float, float]:
    """Reta de mínimos quadrados entre o quantil normal e o logaritmo do preço."""
    up_to_300, up_to_500, above_1500 = shares
    normal = NormalDist()
    z = [normal.inv_cdf(share) for share in (up_to_300, up_to_500, 1 - above_1500)]
    x = [math.log(price) for price in (300, 500, 1500)]
    mean_z, mean_x = fmean(z), fmean(x)
    covariance = sum((a - mean_z) * (b - mean_x) for a, b in zip(z, x, strict=True))
    sigma = covariance / sum((a - mean_z) ** 2 for a in z)
    return mean_x - sigma * mean_z, sigma


def dispersion(db: duckdb.DuckDBPyConnection, check: str, market: str) -> list[dict[str, Any]]:
    months = db.execute(
        """
        select mes, sum(assentos_vendidos), sum(receita_tarifas), sum(assentos_ate_300),
               sum(assentos_ate_500), sum(assentos_acima_1500)
        from read_parquet(?) where mes >= ? group by 1 order by 1
        """,
        [check, SINCE],
    ).fetchall()
    result = []
    for month, seats, revenue, low, mid, high in months:
        if not seats:
            continue
        mu, sigma = lognormal((low / seats, mid / seats, high / seats))
        routes = db.execute(
            "select sum(receita) / sum(assentos_vendidos), sum(assentos_vendidos)"
            " from read_parquet(?) where mes = ? group by mercado"
            " having sum(assentos_vendidos) > 0",
            [market, month],
        ).fetchall()
        weight = sum(row[1] for row in routes)
        center = sum(math.log(fare) * sold for fare, sold in routes) / weight
        between = sum((math.log(fare) - center) ** 2 * sold for fare, sold in routes) / weight
        real, fitted = revenue / seats, math.exp(mu + sigma**2 / 2)
        result.append(
            {
                "mes": f"{month:%Y-%m}",
                "tarifa_media": round(real, 2),
                "erro_do_ajuste_pct": round(100 * (fitted / real - 1), 1),
                "dispersao_total": round(sigma, 3),
                "dispersao_entre_rotas": round(math.sqrt(between), 3),
                "dentro_da_rota_pct": round(100 * (1 - between / sigma**2), 1),
            }
        )
    return result


def volatility(db: duckdb.DuckDBPyConnection, market: str) -> dict[str, Any]:
    rows = db.execute(
        """
        select mercado || ' ' || grupo, mes, receita / assentos_vendidos, assentos_vendidos
        from read_parquet(?)
        where mes >= ? and grupo in ('GOL', 'LATAM', 'AZUL') and assentos_vendidos >= ?
        order by 1, 2
        """,
        [market, VOLATILITY_SINCE, MIN_SEATS_MONTH],
    ).fetchall()
    national: dict[Any, list[float]] = defaultdict(lambda: [0.0, 0.0])
    series: dict[str, list[tuple[Any, float, int]]] = defaultdict(list)
    for name, month, fare, seats in rows:
        national[month][0] += math.log(fare) * seats
        national[month][1] += seats
        series[name].append((month, math.log(fare), seats))
    level = {month: total / seats for month, (total, seats) in national.items()}
    deviations, weights = [], []
    for points in series.values():
        if len(points) < MIN_MONTHS:
            continue
        changes = [
            (after[1] - level[after[0]]) - (before[1] - level[before[0]])
            for before, after in pairwise(points)
            if (after[0] - before[0]).days <= 31
        ]
        # A diferença entre dois meses independentes tem desvio √2 maior que o de cada mês.
        deviations.append(stdev(changes) / math.sqrt(2))
        weights.append(sum(point[2] for point in points))
    average = sum(d * w for d, w in zip(deviations, weights, strict=True)) / sum(weights)
    return {
        "pares_rota_companhia": len(deviations),
        "desvio_mensal_ponderado": round(average, 3),
        "desvio_mensal_mediano": round(median(deviations), 3),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache" / "rotas")
    marts = load_marts(parser.parse_args().cache)
    db = duckdb.connect()
    market = str(marts["mercado_mes.parquet"])
    months = dispersion(db, str(marts["validacao.parquet"]), market)
    inside = [month["dentro_da_rota_pct"] for month in months]
    result = {
        "nota": "ANAC, tarifas domésticas comercializadas. Método em tools/measure_market.py.",
        "dentro_da_rota": {
            "media_pct": round(fmean(inside), 1),
            "menor_pct": min(inside),
            "maior_pct": max(inside),
            "dispersao_dentro_da_rota": round(
                fmean(
                    math.sqrt(m["dispersao_total"] ** 2 - m["dispersao_entre_rotas"] ** 2)
                    for m in months
                ),
                3,
            ),
            "meses": months,
        },
        "oscilacao_mensal": volatility(db, market),
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in result["dentro_da_rota"].items() if k != "meses"}))
    print(json.dumps(result["oscilacao_mensal"]))


if __name__ == "__main__":
    main()
