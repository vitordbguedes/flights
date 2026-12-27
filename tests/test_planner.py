from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from flights.planner import MIN_GAP_HOURS, Budget, Load, gap_hours, plan

NOW = datetime(2026, 9, 1, tzinfo=UTC)
RENEWS = datetime(2026, 10, 1, tzinfo=UTC)


def budget(used: int = 0, quota: int = 250, reserve: int = 25) -> Budget:
    return Budget(quota=quota, reserve=reserve, used=used, renews_at=RENEWS)


def test_ritmo_distribui_a_cota_ate_a_renovacao():
    load = Load("a", 1, None)
    assert gap_hours(load, [load], budget(), NOW) == pytest.approx(720 / 225)


def test_primeira_leitura_e_imediata_e_a_segunda_espera_a_vez():
    assert plan([Load("a", 1, None)], budget(), NOW)[0].reason == "first"
    early = plan([Load("a", 1, NOW)], budget(1), NOW + timedelta(hours=1))[0]
    assert (early.due, early.reason) == (False, "wait")
    late = plan([Load("a", 1, NOW)], budget(1), NOW + timedelta(hours=4))[0]
    assert (late.due, late.reason) == (True, "due")


def test_sem_cota_a_vez_vira_a_data_da_renovacao():
    turn = plan([Load("a", 1, NOW)], budget(used=225), NOW + timedelta(days=9))[0]
    assert (turn.due, turn.reason, turn.next_at) == (False, "no_budget", RENEWS)


def test_nao_repete_busca_dentro_da_hora_de_cache():
    load = Load("a", 1, NOW)
    close = RENEWS - timedelta(hours=2)
    assert gap_hours(load, [load], budget(used=0), close) == MIN_GAP_HOURS


def test_peso_maior_recebe_mais_leituras():
    urgent, calm = Load("urgente", 1, NOW, weight=3), Load("calma", 1, NOW)
    loads = [urgent, calm]
    assert gap_hours(urgent, loads, budget(), NOW) == pytest.approx(
        gap_hours(calm, loads, budget(), NOW) / 3
    )


@settings(max_examples=60, deadline=None)
@given(
    wakes=st.lists(st.floats(0.5, 30), min_size=20, max_size=120),
    watches=st.integers(1, 4),
    cost=st.integers(1, 3),
    details=st.lists(st.booleans(), min_size=400, max_size=400),
)
def test_a_cota_nunca_estoura_e_dura_ate_a_ultima_semana(wakes, watches, cost, details):
    """Relógio irregular, várias vigias e detalhes gastos fora do plano: a cota aguenta o mês."""
    now, used, last = NOW, 0, dict.fromkeys(range(watches))
    spare = iter(details)
    latest = NOW
    for hours in wakes * 10:
        if now >= RENEWS:
            break
        loads = [Load(str(key), cost, last[key]) for key in last]
        for turn in plan(loads, budget(used), now):
            if turn.due and budget(used).left >= cost:
                used += cost
                last[int(turn.id)] = now
                latest = now
                used += int(next(spare, False) and used < 250)
            assert used <= 250
        now += timedelta(hours=hours)
    if now >= RENEWS:
        assert RENEWS - latest <= timedelta(days=7)
