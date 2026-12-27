from __future__ import annotations

from dataclasses import replace

import pytest
from hypothesis import given
from hypothesis import strategies as st

from flights.models import Kind, Outcome
from flights.rule import LastAlert, Situation, decide, drop_limit, low_mark
from flights.spec import rule_params

PARAMS = rule_params()
BASE = Situation(total=690, exact=True, target=700, ceiling=1000, days_left=20)


def last(total: int, kind: Kind = Kind.TARGET, hours: float = 10, peak: int = 0) -> LastAlert:
    return LastAlert(total=total, kind=kind, hours_ago=hours, peak_since=peak or total)


def test_avisa_quando_o_custo_exato_bate_a_meta():
    decision = decide(BASE, PARAMS)
    assert decision.outcome is Outcome.ALERT
    assert decision.kind is Kind.TARGET
    assert decision.stopped_by is None


def test_sem_leitura_nao_e_silencio():
    decision = decide(replace(BASE, total=None), PARAMS)
    assert decision.outcome is Outcome.BLIND
    assert decision.stopped_by == "reading"


def test_limite_da_varredura_pede_confirmacao_antes_de_avisar():
    decision = decide(replace(BASE, exact=False), PARAMS)
    assert decision.outcome is Outcome.SILENCE
    assert decision.needs_detail


def test_acima_da_meta_fica_em_silencio_e_diz_onde_parou():
    decision = decide(replace(BASE, total=820), PARAMS)
    assert decision.outcome is Outcome.SILENCE
    assert decision.stopped_by == "reason"
    assert not decision.needs_detail


def test_todos_os_portoes_aparecem_mesmo_quando_o_primeiro_reprova():
    decision = decide(replace(BASE, total=1200), PARAMS)
    assert [gate.id for gate in decision.gates] == [
        "reading",
        "ceiling",
        "reason",
        "novelty",
        "confirmed",
    ]
    assert decision.stopped_by == "ceiling"


@pytest.mark.parametrize(
    ("total", "outcome"),
    [(691, Outcome.SILENCE), (680, Outcome.SILENCE), (679, Outcome.ALERT), (600, Outcome.ALERT)],
)
def test_so_repete_o_aviso_se_cair_mais_3_por_cento(total: int, outcome: Outcome):
    assert drop_limit(700, PARAMS) == 679
    assert decide(replace(BASE, total=total, last_alert=last(700)), PARAMS).outcome is outcome


def test_primeira_vez_na_meta_avisa_mesmo_depois_de_um_aviso_de_preco_baixo():
    situation = replace(BASE, total=699, last_alert=last(710, Kind.LOW))
    assert decide(situation, PARAMS).outcome is Outcome.ALERT


def test_preco_que_subiu_por_dias_e_voltou_merece_novo_aviso():
    came_back = replace(BASE, total=695, last_alert=last(700, hours=80, peak=790))
    assert decide(came_back, PARAMS).outcome is Outcome.ALERT
    too_soon = replace(came_back, last_alert=last(700, hours=20, peak=790))
    assert decide(too_soon, PARAMS).stopped_by == "novelty"
    never_left = replace(came_back, last_alert=last(700, hours=80, peak=705))
    assert decide(never_left, PARAMS).stopped_by == "novelty"


def test_preco_baixo_para_o_historico_avisa_acima_da_meta():
    history = [900, 910, 905, 880, 890, 920, 915, 900, 905, 910, 895, 900]
    decision = decide(replace(BASE, total=820, history=history), PARAMS)
    assert decision.outcome is Outcome.ALERT
    assert decision.kind is Kind.LOW


def test_preco_parado_nao_vira_preco_baixo():
    """Empatar com o próprio histórico não é novidade."""
    assert decide(replace(BASE, total=820, history=[820] * 60), PARAMS).stopped_by == "reason"


def test_historico_curto_nao_define_preco_baixo():
    assert low_mark([900] * (PARAMS.low_min_readings - 1), PARAMS) is None


def test_no_fim_do_prazo_avisa_uma_vez_se_couber_no_teto():
    late = replace(BASE, total=950, days_left=PARAMS.last_call_days)
    assert decide(late, PARAMS).kind is Kind.DEADLINE
    repeated = replace(late, deadline_sent=True, last_alert=last(950, Kind.DEADLINE))
    assert decide(repeated, PARAMS).outcome is Outcome.SILENCE
    assert decide(replace(late, total=1001), PARAMS).stopped_by == "ceiling"


situations = st.builds(
    Situation,
    total=st.integers(1, 3000),
    exact=st.booleans(),
    target=st.integers(1, 1500),
    ceiling=st.integers(1500, 2500),
    days_left=st.integers(0, 60),
    history=st.lists(st.integers(1, 3000), max_size=40),
    last_alert=st.none()
    | st.builds(
        LastAlert,
        total=st.integers(1, 3000),
        kind=st.sampled_from(list(Kind)),
        hours_ago=st.floats(0, 500),
        peak_since=st.integers(1, 3000),
    ),
    deadline_sent=st.booleans(),
)


@given(situations)
def test_nunca_avisa_acima_do_teto_nem_sem_preco_exato(situation: Situation):
    decision = decide(situation, PARAMS)
    if decision.outcome is Outcome.ALERT:
        assert situation.total is not None
        assert situation.total <= situation.ceiling
        assert situation.exact
        assert decision.kind is not None


@given(situations)
def test_silencio_sempre_tem_motivo(situation: Situation):
    decision = decide(situation, PARAMS)
    if decision.outcome is Outcome.SILENCE:
        assert decision.stopped_by is not None or decision.needs_detail


@given(situations, st.integers(0, 500))
def test_preco_menor_nunca_perde_o_aviso_por_meta(situation: Situation, cut: int):
    """Se avisou na meta por um valor, avisaria também por um valor menor."""
    if decide(situation, PARAMS).kind is Kind.TARGET:
        assert situation.total is not None
        cheaper = replace(situation, total=max(1, situation.total - cut))
        if decide(situation, PARAMS).outcome is Outcome.ALERT:
            assert decide(cheaper, PARAMS).outcome is Outcome.ALERT
