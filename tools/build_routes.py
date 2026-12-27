"""Gera `data/rotas/rotas.json`: a tarifa média real por rota que ancora o simulador.

A ANAC publica as tarifas vendidas por empresa, origem e destino. O repositório
voos-em-numeros já agrega esses arquivos por mercado e confere o resultado com os
relatórios oficiais; aqui usamos esse agregado, fixado em um commit e conferido por hash,
em vez de refazer a coleta. A lista de aeroportos (ICAO para IATA) é a do OurAirports.

Uso:
    uv run --group dados python tools/build_routes.py
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import urllib.request
from pathlib import Path
from typing import Any

import duckdb

COMMIT = "47e0b13a48152036537dfb2efff877876f25e2d8"
BASE = f"https://raw.githubusercontent.com/ivadivad/voos-em-numeros/{COMMIT}/dados/marts"
AIRPORTS = "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv"
SHA256 = {
    "mercado_mes.parquet": "9b7f0f81a52940d7a215fbbba2606268460266394670345f39087a682cd6b086",
    "dim_mercado.parquet": "d61cdeb1ac0936f136d3ab30f0b2230171af7fb1f67dae52d3a5e9b0642c504e",
    "dim_aeroporto.parquet": "02625bd368c5df3819769c5eba8bb6133014249768a687704415543b7883c6f9",
    "validacao.parquet": "c394efcda8c6a54c8d86359cc9a0d3a316806871939e144ae881e9c659cec0fd",
}

# Cidades com mais de um aeroporto usam o código metropolitano da IATA.
METRO = {"SAO": "SAO", "RIO": "RIO", "BHZ": "BHZ"}
AIRLINES = {"LATAM": "LA", "GOL": "G3", "AZUL": "AD"}

MIN_SEATS = 1_000
MIN_SHARE = 0.03
MONTHS = 12

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "rotas" / "rotas.json"


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "flights-build"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()  # type: ignore[no-any-return]


def load_marts(cache: Path) -> dict[str, Path]:
    cache.mkdir(parents=True, exist_ok=True)
    paths: dict[str, Path] = {}
    for name, expected in SHA256.items():
        path = cache / name
        if not path.exists():
            path.write_bytes(fetch(f"{BASE}/{name}"))
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != expected:
            raise SystemExit(f"{name}: hash {digest} difere do esperado {expected}")
        paths[name] = path
    return paths


def iata_by_icao(cache: Path) -> dict[str, str]:
    path = cache / "airports.csv"
    if not path.exists():
        path.write_bytes(fetch(AIRPORTS))
    rows = csv.DictReader(io.StringIO(path.read_text(encoding="utf-8")))
    return {
        row["icao_code"] or row["gps_code"] or row["ident"]: row["iata_code"]
        for row in rows
        if row["iso_country"] == "BR" and row["iata_code"]
    }


def build(cache: Path) -> dict[str, Any]:
    marts = load_marts(cache)
    iata = iata_by_icao(cache)
    db = duckdb.connect()
    first, last = db.execute(
        "select max(mes) - to_months(?), max(mes) from read_parquet(?)",
        [MONTHS - 1, str(marts["mercado_mes.parquet"])],
    ).fetchall()[0]
    totals = db.execute(
        """
        select mercado, sum(receita) as receita, sum(assentos_vendidos) as assentos,
               count(distinct mes) filter (where assentos_vendidos > 0) as meses
        from read_parquet(?) where mes >= ? group by 1
        """,
        [str(marts["mercado_mes.parquet"]), first],
    ).fetchall()
    by_airline = db.execute(
        """
        select mercado, grupo, sum(receita), sum(assentos_vendidos)
        from read_parquet(?) where mes >= ? group by 1, 2
        """,
        [str(marts["mercado_mes.parquet"]), first],
    ).fetchall()
    markets = {
        row[0]: row[1:]
        for row in db.execute(
            "select mercado, cidade_a, nome_cidade_a, cidade_b, nome_cidade_b, distancia_km"
            " from read_parquet(?)",
            [str(marts["dim_mercado.parquet"])],
        ).fetchall()
    }
    places = db.execute(
        "select cidade, any_value(uf), avg(latitude), avg(longitude) from read_parquet(?)"
        " group by 1",
        [str(marts["dim_aeroporto.parquet"])],
    ).fetchall()
    place = {row[0]: row[1:] for row in places}

    cities: dict[str, list[Any]] = {}
    routes: dict[str, dict[str, Any]] = {}
    skipped = 0
    for market, revenue, seats, months in totals:
        if months < MONTHS or seats < MIN_SEATS:
            continue
        city_a, name_a, city_b, name_b, km = markets[market]
        code_a = METRO.get(city_a) or iata.get(city_a)
        code_b = METRO.get(city_b) or iata.get(city_b)
        if not code_a or not code_b:
            skipped += 1
            continue
        mean = revenue / seats
        airlines: dict[str, list[float]] = {}
        for other, group, group_revenue, group_seats in by_airline:
            if other != market or group not in AIRLINES or not group_seats:
                continue
            share = group_seats / seats
            if share >= MIN_SHARE:
                airlines[AIRLINES[group]] = [
                    round(share, 3),
                    round(group_revenue / group_seats / mean, 3),
                ]
        if not airlines:
            skipped += 1
            continue
        for city, name, code in ((city_a, name_a, code_a), (city_b, name_b, code_b)):
            uf, lat, lon = place[city]
            # A base repete o código ICAO no nome quando há homônimos: "Belém (SBBE)".
            clean = re.sub(r"\s*\(S[A-Z0-9]{3}\)$", "", name)
            cities[code] = [clean, uf, round(lat, 2), round(lon, 2)]
        key = "-".join(sorted((code_a, code_b)))
        routes[key] = {
            "km": round(km),
            "tarifa": round(mean, 2),
            "assentos": int(seats),
            "cias": dict(sorted(airlines.items())),
        }

    print(f"{len(routes)} rotas, {len(cities)} cidades, {skipped} sem código ou empresa")
    return {
        "fonte": {
            "dado": "ANAC, tarifas aéreas domésticas comercializadas",
            "agregado": f"https://github.com/ivadivad/voos-em-numeros/tree/{COMMIT}",
            "licenca_agregado": "MIT, Copyright (c) 2026 Davi da Silva Guimarães",
            "aeroportos": "OurAirports (domínio público)",
        },
        "periodo": [first.strftime("%Y-%m"), last.strftime("%Y-%m")],
        "nota": (
            "Tarifa média ponderada pelos assentos vendidos, por trecho, nos valores do mês."
            " Não inclui taxa de embarque, bagagem nem assento."
            " cias: [participação nos assentos, tarifa da empresa dividida pela média da rota]."
        ),
        "cidades": dict(sorted(cities.items())),
        "rotas": dict(sorted(routes.items())),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache" / "rotas")
    args = parser.parse_args()
    data = build(args.cache)
    text = json.dumps(data, ensure_ascii=False, indent=1)
    # Uma rota por linha: o arquivo continua legível no diff sem virar milhares de linhas.
    text = compact(text)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(text + "\n", encoding="utf-8")
    print(f"{OUTPUT.relative_to(ROOT)}: {len(text) // 1024} KB")


def compact(text: str) -> str:
    data = json.loads(text)
    lines = ["{"]
    for key in ("fonte", "periodo", "nota"):
        lines.append(f' "{key}": {json.dumps(data[key], ensure_ascii=False)},')
    for position, key in enumerate(("cidades", "rotas")):
        items = [
            f"  {json.dumps(name)}: {json.dumps(value, ensure_ascii=False)}"
            for name, value in data[key].items()
        ]
        end = "," if position == 0 else ""
        lines.append(f' "{key}": {{\n' + ",\n".join(items) + f"\n }}{end}")
    lines.append("}")
    return "\n".join(lines)


if __name__ == "__main__":
    main()
