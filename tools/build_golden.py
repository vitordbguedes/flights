"""Grava em `spec/golden/` o que o motor em Python responde para um conjunto fixo de casos.

O motor do site é outro código, em TypeScript, e precisa dar as mesmas respostas. Os testes dos
dois lados leem estes arquivos: se um mudar de opinião, o CI para.

Uso:
    uv run python tools/build_golden.py          grava
    uv run python tools/build_golden.py --check  falha se algo estiver diferente
"""

from __future__ import annotations

import argparse
import json
from collections.abc import Callable
from dataclasses import asdict, is_dataclass, replace
from datetime import UTC, date, datetime, timedelta
from enum import Enum
from typing import Any

from pydantic import BaseModel

from flights.cost import Cost, exact, lower_bound
from flights.market import Campaign, Market
from flights.models import Kind, Watch
from flights.planner import Budget, Load, plan
from flights.rng import Rng, hash32
from flights.rule import LastAlert, Situation, decide
from flights.simulation import simulate
from flights.spec import LANGUAGES, SPEC, market_params, rule_params
from flights.writer.facts import Facts
from flights.writer.template import compose
from flights.writer.verify import verify

FOLDER = SPEC / "golden"
START = datetime(2026, 9, 1, 12, 17, tzinfo=UTC)

WATCH = Watch(
    id="caso",
    origin="SAO",
    destination="REC",
    depart_from=date(2026, 10, 20),
    depart_to=date(2026, 11, 30),
    stay_days=7,
    buy_by=date(2026, 9, 30),
    target=700,
    ceiling=1000,
    bags=1,
)
FACTS = Facts(
    kind=Kind.TARGET,
    lang="pt",
    origin="São Paulo",
    destination="Recife",
    depart=date(2027, 3, 17),
    comeback=date(2027, 3, 24),
    airline="GOL",
    cost=Cost(fare=1012, bags=260, seat=0, credit=0),
    target=1350,
    ceiling=1600,
    days_left=12,
    readings=23,
    last_alert=1400,
)


def camel(name: str) -> str:
    first, *rest = name.split("_")
    return first + "".join(part.capitalize() for part in rest)


def plain(value: Any) -> Any:  # noqa: PLR0911
    """Converte para o formato do TypeScript: nomes em camelCase e datas em texto."""
    if isinstance(value, BaseModel):
        value = {name: getattr(value, name) for name in type(value).model_fields}
    elif is_dataclass(value) and not isinstance(value, type):
        value = asdict(value)
    if isinstance(value, dict):
        return {camel(str(key)): plain(item) for key, item in value.items()}
    if isinstance(value, frozenset):
        return sorted(value)
    if isinstance(value, list | tuple):
        return [plain(item) for item in value]
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat().replace("+00:00", "Z")
    if isinstance(value, date):
        return value.isoformat()
    return value


def rng_cases() -> Any:
    keys = ["", "a", "flights|SAO|REC|2026-10-20|G3", "São Paulo", "çãé|0"]
    return [
        {"key": key, "hash": hash32(key), "values": [rng.random() for _ in range(6)]}
        for key, rng in ((key, Rng(key)) for key in keys)
    ]


def market_cases() -> Any:
    cases = []
    for seed, origin, destination, stay in (
        ("a", "SAO", "REC", 7),
        ("b", "RIO", "POA", 4),
        ("c", "BSB", "MAO", None),
    ):
        watch = WATCH.model_copy(
            update={"origin": origin, "destination": destination, "stay_days": stay}
        )
        market = Market(seed, origin, destination)
        moments = [START + timedelta(days=offset, hours=5) for offset in (0, 13, 29)]
        cases.append(
            {
                "seed": seed,
                "watch": plain(watch),
                "moments": [
                    {
                        "at": plain(at),
                        "fares": [quote.fare for quote in market.quotes(watch, at)],
                        "firstDay": [
                            {
                                "airline": offer.airline,
                                "fare": offer.fare,
                                "total": exact(watch, offer).total,
                            }
                            for offer in market.offers(watch, watch.depart_from, at)
                        ],
                        "bound": min(lower_bound(watch, q) for q in market.quotes(watch, at)),
                    }
                    for at in moments
                ],
            }
        )
    campaign = Campaign("a|campanha|REC-SAO|G3", market_params())
    shifts = [campaign.shift(START + timedelta(days=day)) for day in range(60)]
    return {"markets": cases, "campaign": {"key": "a|campanha|REC-SAO|G3", "shifts": shifts}}


def rule_cases() -> Any:
    base = Situation(total=690, exact=True, target=700, ceiling=1000, days_left=20)
    falling = [900, 910, 905, 880, 890, 920, 915, 900, 905, 910, 895, 900]
    alert = LastAlert(total=700, kind=Kind.TARGET, hours_ago=10, peak_since=700)
    cases = {
        "na meta": base,
        "sem leitura": replace(base, total=None),
        "limite da varredura pede detalhe": replace(base, exact=False),
        "acima da meta": replace(base, total=820),
        "acima do teto": replace(base, total=1200),
        "mesmo preço do último aviso": replace(base, last_alert=alert),
        "caiu 3%": replace(base, total=679, last_alert=alert),
        "caiu menos de 3%": replace(base, total=680, last_alert=alert),
        "subiu e voltou": replace(
            base, total=695, last_alert=replace(alert, hours_ago=80, peak_since=790)
        ),
        "subiu e voltou cedo demais": replace(
            base, total=695, last_alert=replace(alert, hours_ago=20, peak_since=790)
        ),
        "baixo para o histórico": replace(base, total=820, history=falling),
        "preço parado": replace(base, total=820, history=[820] * 30),
        "histórico curto": replace(base, total=820, history=falling[:11]),
        "primeira vez na meta": replace(
            base, total=699, last_alert=replace(alert, total=710, kind=Kind.LOW)
        ),
        "fim do prazo": replace(base, total=950, days_left=2),
        "fim do prazo repetido": replace(
            base,
            total=950,
            days_left=1,
            deadline_sent=True,
            last_alert=replace(alert, total=950, kind=Kind.DEADLINE),
        ),
        "fim do prazo depois de um aviso melhor": replace(
            base, total=950, days_left=1, last_alert=alert
        ),
    }
    result = []
    for name, situation in cases.items():
        decision = decide(situation, rule_params())
        result.append(
            {
                "name": name,
                "situation": plain(situation),
                "decision": plain(decision)
                | {"stoppedBy": decision.stopped_by, "needsDetail": decision.needs_detail},
            }
        )
    return result


def planner_cases() -> Any:
    renews = datetime(2026, 10, 1, tzinfo=UTC)
    cases = {
        "primeira": ([Load("a", 1, None)], 0),
        "cedo": ([Load("a", 1, START - timedelta(hours=1))], 1),
        "na vez": ([Load("a", 1, START - timedelta(hours=9))], 1),
        "sem cota": ([Load("a", 1, START - timedelta(hours=9))], 225),
        "duas vigias": (
            [Load("a", 1, START - timedelta(hours=9)), Load("b", 2, START - timedelta(hours=5), 2)],
            40,
        ),
    }
    result = []
    for name, (loads, used) in cases.items():
        budget = Budget(quota=250, reserve=25, used=used, renews_at=renews)
        turns = [
            plain(turn) | {"nextAt": round(turn.next_at.timestamp()) if turn.next_at else None}
            for turn in plan(loads, budget, START)
        ]
        result.append(
            {
                "name": name,
                "now": plain(START),
                "loads": plain(loads),
                "budget": plain(budget),
                "turns": turns,
            }
        )
    return result


def message_cases() -> Any:
    variants = {
        "meta": FACTS,
        "meta exata": replace(FACTS, target=1272, last_alert=None),
        "só ida com extras": replace(
            FACTS, comeback=None, cost=Cost(fare=420, bags=130, seat=35, credit=20), target=600
        ),
        "preço baixo": replace(FACTS, kind=Kind.LOW, target=1100, last_alert=None),
        "prazo": replace(FACTS, kind=Kind.DEADLINE, target=1100, days_left=2),
        "prazo amanhã": replace(FACTS, kind=Kind.DEADLINE, target=1100, days_left=1),
        "prazo hoje": replace(FACTS, kind=Kind.DEADLINE, target=1100, days_left=0),
        "voltou": replace(FACTS, last_alert=1280, returned=True),
    }
    return [
        {
            "name": f"{name} ({lang})",
            "facts": plain(replace(facts, lang=lang)),
            "message": plain(compose(replace(facts, lang=lang))),
        }
        for name, facts in variants.items()
        for lang in LANGUAGES
    ]


def verify_cases() -> Any:
    sentences = {
        "pt": [
            "Com mala, a GOL sai por R$ 1.272, R$ 78 abaixo da meta, e ainda faltam 12 dias.",
            "Em 23 leituras, esta combinação caiu 9% desde o último aviso, de R$ 1.400.",
            "A volta em 24 de março mantém o total em 1.272 reais.",
            "Sai por R$ 1.270 com mala.",
            "A economia é de R$ 23.",
            "A LATAM vai subir em abril, corra para Salvador.",
            "Sai por R$ 1.272,50 em 18 mar.",
            "",
        ],
        "en": [
            "At R$ 1,272 it is 6% under your target, with 12 days left.",
            "Prices will rise, this is your last chance.",
        ],
        "fr": ["À 1\u202f272 R$, c'est 78 R$ sous l'objectif, après 23 relevés."],
        "es": ["Faltan 12 días y el total es R$ 1.272, garantizado."],
        "it": ["Mancano 12 giorni: 1.272 reais con GOL, ritorno il 24 marzo."],
    }
    return [
        {
            "text": text,
            "facts": plain(replace(FACTS, lang=lang)),
            "ok": verdict.ok,
            "marks": plain(verdict.marks),
        }
        for lang, texts in sentences.items()
        for text in texts
        for verdict in [verify(text, replace(FACTS, lang=lang))]
    ]


def simulation_cases() -> Any:
    outage = (START + timedelta(days=9), START + timedelta(days=12))
    cases = []
    for name, seed, watch, outages in (
        ("sem falha", "flights", WATCH, []),
        ("com a fonte fora do ar por três dias", "flights-2", WATCH, [outage]),
        (
            "só ida, sem mala, meta difícil",
            "flights-3",
            WATCH.model_copy(update={"stay_days": None, "bags": 0, "target": 180, "ceiling": 420}),
            [],
        ),
    ):
        steps = simulate(watch, seed, START, outages)
        cases.append(
            {
                "name": name,
                "seed": seed,
                "start": plain(START),
                "watch": plain(watch),
                "outages": plain(outages),
                "steps": [
                    {
                        "at": plain(step.at),
                        "turn": step.turn,
                        "used": step.used,
                        "messages": len(step.messages),
                        "reading": plain(step.reading.model_dump(exclude_none=True))
                        if step.reading
                        else None,
                    }
                    for step in steps
                ],
            }
        )
    return cases


FILES: dict[str, Callable[[], Any]] = {
    "sorteio": rng_cases,
    "mercado": market_cases,
    "regra": rule_cases,
    "cota": planner_cases,
    "mensagens": message_cases,
    "conferencia": verify_cases,
    "simulacao": simulation_cases,
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    stale = []
    FOLDER.mkdir(parents=True, exist_ok=True)
    for name, build in FILES.items():
        path = FOLDER / f"{name}.json"
        text = json.dumps(build(), ensure_ascii=False, indent=1) + "\n"
        if args.check:
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                stale.append(path.name)
        else:
            path.write_text(text, encoding="utf-8")
            print(f"{path.name}: {len(text) // 1024} KB")
    if stale:
        print("fora de dia:", ", ".join(stale))
        print("rode `uv run python tools/build_golden.py` e confira a diferença antes de aceitar")
    return 1 if stale else 0


if __name__ == "__main__":
    raise SystemExit(main())
