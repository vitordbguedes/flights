"""O mercado simulado precisa repetir o que as fontes medem. Os alvos estão em docs/analise."""

from __future__ import annotations

import itertools
from datetime import UTC, date, datetime, timedelta
from functools import cache
from statistics import fmean, stdev

import pytest
from hypothesis import given
from hypothesis import strategies as st

from conftest import make_watch
from flights.market import Campaign, Itinerary, Market, round_half_up
from flights.rng import Rng
from flights.spec import market_params, routes

PARAMS = market_params()
SAMPLE = 700


@cache
def paths() -> list[list[int]]:
    """Preço de cada voo a cada seis horas nos últimos 60 dias antes da decolagem."""
    result = []
    for index in range(SAMPLE):
        depart = date(2026, 6, 1) + timedelta(days=index % 180)
        campaign = Campaign(f"teste|campanha|{index}", PARAMS)
        flight = Itinerary(f"teste|{index}", 600.0, depart, campaign, PARAMS)
        takeoff = datetime(depart.year, depart.month, depart.day, tzinfo=UTC)
        result.append(
            [flight.price(takeoff - timedelta(hours=6 * step)) for step in range(240, 0, -1)]
        )
    return result


def test_tarifa_media_fica_no_nivel_da_anac():
    assert fmean(price for path in paths() for price in path) == pytest.approx(600, rel=0.05)


def test_numero_de_mudancas_por_voo_segue_o_estudo():
    changes = fmean(sum(a != b for a, b in itertools.pairwise(path)) for path in paths())
    assert changes == pytest.approx(10.6, abs=1.0)


def test_tarifa_quase_dobra_nos_ultimos_60_dias():
    first, last = fmean(path[0] for path in paths()), fmean(path[-1] for path in paths())
    assert last / first == pytest.approx(2.0, abs=0.25)


@pytest.mark.parametrize(("days", "share"), [(21, 0.48), (14, 0.51), (7, 0.59)])
def test_saltos_por_antecedencia(days: int, share: float):
    index = (60 - days) * 4
    up = fmean(path[index] > path[index - 4] for path in paths())
    assert up == pytest.approx(share, abs=0.07)


def test_campanhas_reproduzem_a_oscilacao_mensal_da_anac():
    """Desvio do nível mensal por rota e companhia: 0,117 ponderado, 0,129 mediano na ANAC."""
    ladder = PARAMS.ladder
    start = datetime(2026, 1, 1, tzinfo=UTC)
    gaps = []
    for index in range(150):
        campaign = Campaign(f"mensal|{index}", PARAMS)
        months = [
            fmean(
                ladder[7 + campaign.shift(start + timedelta(days=30 * month, hours=6 * slot))]
                for slot in range(120)
            )
            for month in range(7)
        ]
        gaps += [b / a - 1 for a, b in itertools.pairwise(months)]
    assert 0.09 < stdev(gaps) / 2**0.5 < 0.15


def test_mesma_semente_mesmo_mercado():
    now = datetime(2026, 9, 1, 12, tzinfo=UTC)
    first, second = (Market("a", "SAO", "REC").quotes(make_watch(), now) for _ in range(2))
    assert first == second
    assert first != Market("b", "SAO", "REC").quotes(make_watch(), now)


def test_preco_nao_depende_da_ordem_das_consultas():
    watch, early = make_watch(), datetime(2026, 9, 1, tzinfo=UTC)
    late = early + timedelta(days=20)
    forward, backward = Market("x", "SAO", "REC"), Market("x", "SAO", "REC")
    assert (forward.quotes(watch, early), forward.quotes(watch, late)) == tuple(
        reversed((backward.quotes(watch, late), backward.quotes(watch, early)))
    )


def test_varredura_devolve_o_menor_preco_do_detalhe():
    watch, now = make_watch(), datetime(2026, 9, 3, 7, tzinfo=UTC)
    market = Market("y", "SAO", "REC")
    for quote in market.quotes(watch, now):
        assert quote.fare == min(offer.fare for offer in market.offers(watch, quote.depart, now))


def test_rotas_tem_empresas_e_tarifa():
    assert len(routes()) == 248
    for route in routes().values():
        assert route.tarifa > 0
        assert route.cias


@given(st.floats(0, 1e6))
def test_arredondamento_igual_ao_do_navegador(value: float):
    assert abs(round_half_up(value) - value) <= 0.5
    assert round_half_up(2.5) == 3


@given(st.text(max_size=20))
def test_sorteio_fica_entre_zero_e_um(key: str):
    rng = Rng(key)
    assert all(0 <= rng.random() < 1 for _ in range(50))
