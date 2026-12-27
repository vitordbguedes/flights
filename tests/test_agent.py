from __future__ import annotations

from datetime import datetime, timedelta

import pytest

from conftest import START, Outbox, make_watch
from flights import state as memory
from flights.agent import Agent, cycle_start, next_cycle
from flights.config import BudgetConfig, Config
from flights.models import Offer, Outcome, Quote, Status, Watch
from flights.sources import SourceError
from flights.state import AgentState, Usage
from flights.telegram import Command


class Shelf:
    """Fonte com preço controlado pelo teste."""

    name = "teste"
    scan_cost = 1
    detail_cost = 1

    def __init__(self, fare: int = 600) -> None:
        self.fare = fare
        self.failure: str | None = None
        self.left: int | None = None
        self.scans = self.details = 0

    def scan(self, watch: Watch, now: datetime) -> list[Quote]:  # noqa: ARG002
        if self.failure:
            raise SourceError(self.failure)
        self.scans += 1
        back = watch.depart_from + timedelta(days=7)
        other = watch.depart_from + timedelta(days=1)
        return [
            Quote(depart=other, comeback=back, fare=self.fare + 500),
            Quote(depart=watch.depart_from, comeback=back, fare=self.fare),
        ]

    def detail(self, watch: Watch, depart, now: datetime) -> list[Offer]:  # noqa: ARG002
        self.details += 1
        back = depart + timedelta(days=7)
        return [
            Offer(
                depart=depart, comeback=back, airline="AD", fare=self.fare, link="https://g.co/f"
            ),
            Offer(depart=depart, comeback=back, airline="G3", fare=self.fare + 20),
        ]

    def searches_left(self) -> int | None:
        return self.left


@pytest.fixture
def shelf() -> Shelf:
    return Shelf()


@pytest.fixture
def agent(shelf: Shelf, outbox: Outbox) -> Agent:
    state = AgentState(usage=Usage(cycle_start=START.date().replace(day=1)))
    return Agent(Config(watches=(make_watch(),)), shelf, outbox, state)


def wake(agent: Agent, hours: float = 0):
    return agent.wake(START + timedelta(hours=hours))


def test_acima_da_meta_gasta_uma_busca_e_nao_avisa(agent, shelf, outbox):
    reading = wake(agent).readings["teste"]
    assert reading.outcome is Outcome.SILENCE
    assert reading.stopped_by == "reason"
    assert (shelf.scans, shelf.details, reading.searches) == (1, 0, 1)
    assert outbox.sent == []


def test_candidato_a_aviso_e_confirmado_com_o_custo_da_companhia(agent, shelf, outbox):
    shelf.fare = 400
    reading = wake(agent).readings["teste"]
    # Azul tem a menor tarifa, mas a mala da GOL custa menos: 420 + 260 ganha de 400 + 350.
    assert (reading.total, reading.airline) == (680, "G3")
    assert reading.outcome is Outcome.ALERT
    assert reading.searches == 2
    assert "R$ 680" in outbox.sent[0]


def test_custo_exato_acima_da_meta_segura_o_aviso(agent, shelf, outbox):
    """O limite da varredura passa (430 + 260), o custo verdadeiro não (450 + 260)."""
    shelf.fare = 430
    reading = wake(agent).readings["teste"]
    assert (reading.bound, reading.total) == (690, 710)
    assert reading.outcome is Outcome.SILENCE
    assert outbox.sent == []


def test_nao_repete_aviso_para_o_mesmo_preco(agent, shelf, outbox):
    shelf.fare = 400
    for step in range(5):
        wake(agent, step * 9)
    assert len(outbox.sent) == 1


def test_acordar_cedo_demais_nao_gasta_busca(agent, shelf):
    wake(agent)
    report = wake(agent, 0.5)
    assert report.turns[0].reason == "wait"
    assert shelf.scans == 1


def test_falha_longa_avisa_uma_vez_e_avisa_a_volta(agent, shelf, outbox):
    wake(agent)
    shelf.failure = "quota"
    for step in range(1, 8):
        wake(agent, step * 9)
    assert len(outbox.sent) == 1
    assert "a cota de buscas do mês acabou" in outbox.sent[0]
    shelf.failure = None
    wake(agent, 8 * 9)
    assert "Voltei a ler" in outbox.sent[1]
    assert agent.state.watches["teste"].warned_blind is False


def test_falha_curta_nao_incomoda(agent, shelf, outbox):
    wake(agent)
    shelf.failure = "network"
    wake(agent, 9)
    shelf.failure = None
    wake(agent, 18)
    assert outbox.sent == []
    outcomes = [reading.outcome for reading in agent.state.watches["teste"].readings]
    assert outcomes == [Outcome.SILENCE, Outcome.BLIND, Outcome.SILENCE]


def test_cota_gasta_fora_daqui_tambem_conta(agent, shelf, outbox):
    shelf.left = 10  # sobra menos que a reserva
    report = wake(agent)
    assert report.turns[0].reason == "no_budget"
    wake(agent, 30)
    assert "cota" in outbox.sent[0]
    assert shelf.scans == 0


def test_mensagem_que_nao_saiu_e_tentada_de_novo(agent, shelf, outbox):
    shelf.fare = 400
    outbox.broken = True
    wake(agent)
    assert agent.state.watches["teste"].alerts == []
    outbox.broken = False
    wake(agent, 9)
    assert len(agent.state.watches["teste"].alerts) == 1


def test_comprei_encerra(agent, shelf, outbox):
    wake(agent)
    outbox.commands = [Command("bought")]
    wake(agent, 9)
    assert agent.state.watches["teste"].status is Status.BOUGHT
    assert shelf.scans == 1
    assert "Boa viagem" in outbox.sent[0]


def test_parar_e_voltar(agent, shelf, outbox):
    outbox.commands = [Command("stop")]
    wake(agent)
    assert shelf.scans == 0
    outbox.commands = [Command("resume")]
    wake(agent, 9)
    assert shelf.scans == 1


def test_meta_nova_vale_na_mesma_execucao(agent, shelf, outbox):
    shelf.fare = 600
    outbox.commands = [Command("target", "R$ 900")]
    wake(agent)
    assert agent.state.watches["teste"].target == 900
    assert "Meta nova: R$ 900." in outbox.sent[0]
    assert "Na meta" in outbox.sent[1]


@pytest.mark.parametrize("argument", ["", "barato", "5000"])
def test_meta_invalida_explica_o_formato(agent, outbox, argument):
    outbox.commands = [Command("target", argument)]
    wake(agent)
    assert agent.state.watches["teste"].target is None
    assert "/meta 850" in outbox.sent[0]


def test_status_responde_com_a_ultima_leitura(agent, outbox):
    outbox.commands = [Command("status")]
    wake(agent)
    assert "ainda sem leitura" in outbox.sent[0]
    outbox.commands = [Command("status")]
    wake(agent, 9)
    assert "Agora, R$ 860" in outbox.sent[1]


def test_prazo_vencido_encerra_com_resumo(agent, shelf, outbox):
    wake(agent)
    wake(agent, 24 * 30)
    assert agent.state.watches["teste"].status is Status.EXPIRED
    assert "terminou" in outbox.sent[-1]
    scans = shelf.scans
    wake(agent, 24 * 31)
    assert shelf.scans == scans


def test_memoria_sobrevive_ao_disco(agent, shelf, tmp_path):
    shelf.fare = 400
    wake(agent)
    path = tmp_path / "estado" / "estado.json"
    memory.save(path, agent.state)
    assert memory.load(path, START.date()) == agent.state
    assert memory.load(tmp_path / "nada.json", START.date()).watches == {}


def test_ciclo_da_cota_vira_no_dia_configurado():
    day = START.date().replace(day=9)
    assert cycle_start(day, 10).isoformat() == "2026-08-10"
    assert cycle_start(day, 9).isoformat() == "2026-09-09"
    assert next_cycle(cycle_start(day.replace(month=12), 5)).isoformat() == "2027-01-05"


def test_ciclo_novo_zera_o_uso(shelf, outbox):
    config = Config(watches=(make_watch(),), budget=BudgetConfig(renews_on_day=5))
    state = AgentState(usage=Usage(cycle_start=START.date().replace(month=8, day=5), used=200))
    agent = Agent(config, shelf, outbox, state)
    wake(agent)
    assert state.usage.used == 201
    wake(agent, 24 * 5)
    assert state.usage.used == 1
