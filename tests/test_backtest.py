"""A comparação só vale se as regras do jogo forem iguais para todas as políticas."""

from __future__ import annotations

from functools import cache

from flights.backtest import policies, run
from flights.backtest.trips import Scenario, Trip


@cache
def trips() -> tuple[Trip, ...]:
    return tuple(Trip("teste", index, Scenario(window_days=14)) for index in range(12))


def test_ninguem_paga_menos_que_o_melhor_possivel():
    for trip in trips():
        best = policies.best_possible(trip).paid
        # Entre dois intervalos de preço o valor não muda, então o mínimo vale para qualquer hora.
        assert best <= min(
            policies.buy_today(trip).paid,
            policies.look_once_a_day(trip).paid,
            policies.version_one(trip).paid,
            policies.version_two(trip).paid,
        )


def test_janela_de_um_dia_nao_escapa_para_datas_de_fora():
    for index in range(8):
        trip = Trip("teste", index, Scenario(window_days=1))
        first = policies.version_one(trip)
        assert first.paid >= policies.best_possible(trip).paid
        assert first.searches == policies.V1_SEARCHES_PER_DATE * first.readings


def test_versao_1_esgota_a_cota_em_treze_leituras():
    results = [policies.version_one(trip) for trip in trips()]
    assert max(result.searches for result in results) <= policies.QUOTA
    assert max(result.readings for result in results) == 13


def test_versao_2_cabe_na_cota():
    for trip in trips():
        assert policies.version_two(trip).searches <= policies.QUOTA


def test_resultado_e_reproduzivel():
    first, second = (run.compare(4, Scenario(window_days=7), workers=1) for _ in range(2))
    assert first == second


def test_resumo_tem_o_preco_de_hoje_como_100():
    summary = run.compare(4, Scenario(window_days=7), workers=1)["politicas"]
    assert summary["hoje"]["media"] == 100
    assert summary["melhor"]["media"] <= 100
