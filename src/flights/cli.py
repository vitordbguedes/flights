"""Linha de comando.

flights check      confere o arquivo de vigias
flights run        acorda o agente uma vez, com as chaves do ambiente
flights simulate   roda uma vigia inteira no mercado simulado, sem chave nenhuma
flights backtest   refaz a comparação entre políticas de compra
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

from pydantic import ValidationError

from flights import config, publish, simulation, state
from flights.agent import Agent, NoteWriter
from flights.models import Outcome, Watch
from flights.sources.serpapi import SerpApiSource
from flights.spec import ROOT
from flights.telegram import Console, Notifier, Telegram
from flights.writer.gemini import GeminiWriter
from flights.writer.template import money

DEFAULT_CONFIG = ROOT / "config" / "vigias.toml"


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # o registro dele inclui a URL com a chave
    args = _parser().parse_args(argv)
    try:
        return int(args.command(args))
    except (OSError, ValidationError, ValueError) as error:
        print(f"erro: {error}", file=sys.stderr)
        return 2


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="flights", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(required=True)

    check = commands.add_parser("check", help="confere o arquivo de vigias")
    check.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    check.set_defaults(command=_check)

    run = commands.add_parser("run", help="acorda o agente uma vez")
    run.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    run.add_argument("--state", type=Path, default=ROOT / "state" / "estado.json")
    run.add_argument("--live", type=Path, help="grava o JSON que o site lê")
    run.set_defaults(command=_run)

    simulate = commands.add_parser("simulate", help="roda uma vigia no mercado simulado")
    simulate.add_argument("--origin", default="SAO")
    simulate.add_argument("--destination", default="REC")
    simulate.add_argument("--target", type=int, default=650)
    simulate.add_argument("--ceiling", type=int, default=950)
    simulate.add_argument("--bags", type=int, default=1)
    simulate.add_argument("--days", type=int, default=30)
    simulate.add_argument("--seed", default="flights")
    simulate.set_defaults(command=_simulate)

    backtest = commands.add_parser("backtest", help="refaz a comparação entre políticas")
    backtest.add_argument("--trips", type=int, default=2000)
    backtest.add_argument("--small", type=int, default=600, help="viagens por cenário e parâmetro")
    backtest.add_argument("--workers", type=int, default=os.cpu_count() or 1)
    backtest.add_argument("--out", type=Path, default=ROOT / "data" / "backtest" / "resultado.json")
    backtest.set_defaults(command=_backtest)
    return parser


def _check(args: argparse.Namespace) -> int:
    loaded = config.load(args.config)
    for watch in loaded.watches:
        window = (watch.depart_to - watch.depart_from).days + 1
        print(
            f"{watch.id}: {window} datas de ida, meta {money(watch.target, 'pt')},"
            f" teto {money(watch.ceiling, 'pt')}, decidir até {watch.buy_by:%d/%m/%Y}"
        )
    return 0


def _run(args: argparse.Namespace) -> int:
    key = os.environ.get("SERPAPI_KEY")
    if not key:
        print("SERPAPI_KEY não está definida. Use `flights simulate` para ver sem chaves.")
        return 2
    now = datetime.now(UTC)
    loaded = config.load(args.config)
    memory = state.load(args.state, now.date())
    agent = Agent(loaded, SerpApiSource(key), _notifier(), memory, note_writer=_note_writer(loaded))
    report = agent.wake(now)
    state.save(args.state, memory)
    if args.live:
        publish.write_live(args.live, publish.live_view(loaded, memory, now))
    for turn in report.turns:
        reading = report.readings.get(turn.id)
        print(f"{turn.id}: {turn.reason}" + (f", {reading.outcome}" if reading else ""))
    print(f"cota: {memory.usage.used} de {loaded.budget.quota} buscas neste ciclo")
    return 0


def _notifier() -> Notifier:
    token, chat = os.environ.get("TELEGRAM_BOT_TOKEN"), os.environ.get("TELEGRAM_CHAT_ID")
    return Telegram(token, chat) if token and chat else Console()


def _note_writer(loaded: config.Config) -> NoteWriter | None:
    key = os.environ.get("GEMINI_API_KEY")
    return GeminiWriter(key, loaded.writer.models).note if key and loaded.writer.models else None


def _simulate(args: argparse.Namespace) -> int:
    start = datetime.now(UTC).replace(minute=17, second=0, microsecond=0)
    first = start.date() + timedelta(days=50)
    watch = Watch(
        id="simulada",
        origin=args.origin,
        destination=args.destination,
        depart_from=first,
        depart_to=first + timedelta(days=41),
        stay_days=7,
        buy_by=start.date() + timedelta(days=args.days),
        target=args.target,
        ceiling=args.ceiling,
        bags=args.bags,
    )
    print("Mercado simulado: preços fictícios, com nível de tarifa da ANAC.\n")
    steps = simulation.simulate(watch, args.seed, start)
    for step in steps:
        for text in step.messages:
            Console().send(f"\n{text}\n")
        if step.reading:
            total = step.reading.total or step.reading.bound or 0
            alert = step.reading.outcome is Outcome.ALERT
            reason = "aviso" if alert else f"parou em {step.reading.stopped_by}"
            print(f"{step.at:%d/%m %H:%M}  {money(total, 'pt'):>9}  {reason}")
    alerts = sum(step.facts is not None for step in steps)
    readings = sum(step.reading is not None for step in steps)
    print(f"\n{readings} leituras, {alerts} avisos, {steps[-1].used} buscas de 250 por mês")
    return 0


def _backtest(args: argparse.Namespace) -> int:
    from flights.backtest import run  # noqa: PLC0415  (só este comando precisa dele)

    result = run.run_all(args.trips, args.small, args.workers)
    run.write(result, args.out)
    for name, row in result["principal"]["politicas"].items():
        print(f"{name:10} {row['media']:6.1f}  ±{row['margem_95']:.1f}  avisos {row['avisos']:.1f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
