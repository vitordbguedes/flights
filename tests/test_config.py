from __future__ import annotations

from datetime import timedelta

import pytest
from pydantic import ValidationError

from conftest import START, make_watch
from flights import cli, config, publish
from flights.models import Watch
from flights.spec import ROOT
from flights.state import AgentState, Reading, Usage, WatchState


def test_arquivo_publicado_e_valido():
    assert config.load(ROOT / "config" / "vigias.toml").watches


@pytest.mark.parametrize(
    "changes",
    [
        {"destination": "SAO"},
        {"depart_to": START.date()},
        {"depart_to": make_watch().depart_from + timedelta(days=201)},
        {"buy_by": make_watch().depart_to + timedelta(days=1)},
        {"target": 1100},
        {"target": 0},
        {"lang": "de"},
        {"origin": "São Paulo"},
        {"bags": 9},
        {"campo_que_nao_existe": 1},
    ],
)
def test_vigia_incoerente_e_recusada(changes):
    with pytest.raises(ValidationError):
        make_watch(**changes)


def test_cidade_pode_ser_um_codigo_de_lugar_do_google():
    assert make_watch(origin="/m/022pfm").origin == "/m/022pfm"


def test_ids_repetidos_sao_recusados():
    with pytest.raises(ValidationError):
        config.Config(watches=(make_watch(), make_watch()))


def test_reserva_nao_pode_consumir_a_cota():
    with pytest.raises(ValidationError):
        config.BudgetConfig(quota=20, reserve=20)


def test_dias_da_semana_filtram_a_janela():
    watch: Watch = make_watch(weekdays={1, 2})
    days = [watch.depart_from + timedelta(days=offset) for offset in range(28)]
    assert {day.weekday() for day in days if watch.accepts(day)} == {1, 2}


def test_check_e_simulate_rodam_sem_chave(capsys, monkeypatch):
    monkeypatch.delenv("SERPAPI_KEY", raising=False)
    assert cli.main(["check"]) == 0
    assert cli.main(["simulate", "--days", "6", "--seed", "teste"]) == 0
    assert "preços fictícios" in capsys.readouterr().out
    assert cli.main(["run"]) == 2


def test_arquivo_ausente_vira_mensagem_e_nao_pilha(capsys, tmp_path):
    assert cli.main(["check", "--config", str(tmp_path / "nada.toml")]) == 2
    assert "erro:" in capsys.readouterr().err


def test_json_do_site_traz_a_meta_em_vigor(tmp_path):
    watch = make_watch()
    state = WatchState(started_at=START, target=640)
    state.add(Reading(at=START, outcome="silence", bound=700))
    memory = AgentState(usage=Usage(cycle_start=START.date(), used=3), watches={"teste": state})
    view = publish.live_view(config.Config(watches=(watch,)), memory, START)
    assert view["status"] == "on"
    assert view["watches"][0]["target"] == 640
    assert view["watches"][0]["readings"][0]["bound"] == 700
    publish.write_live(tmp_path / "x" / "live.json", view)
    assert (tmp_path / "x" / "live.json").exists()
