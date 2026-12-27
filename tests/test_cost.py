from datetime import date

from hypothesis import given
from hypothesis import strategies as st

from conftest import make_watch
from flights import cost
from flights.models import Offer, Quote
from flights.spec import bag_fees

DAY = date(2026, 10, 20)
airlines = st.sampled_from(sorted(bag_fees()))


def test_custo_total_soma_mala_e_assento_nos_dois_trechos_e_desconta_pontos():
    watch = make_watch(bags=1, seat_fee=30, points_credit={"G3": 25})
    result = cost.exact(watch, Offer(depart=DAY, airline="G3", fare=400))
    assert (result.bags, result.seat, result.credit) == (2 * bag_fees()["G3"], 60, 25)
    assert result.total == 400 + 260 + 60 - 25


def test_so_ida_paga_um_trecho():
    watch = make_watch(stay_days=None, bags=2)
    assert cost.exact(watch, Offer(depart=DAY, airline="LA", fare=300)).total == 300 + 280


def test_companhia_desconhecida_usa_a_maior_taxa():
    assert cost.bag_fee("XX") == max(bag_fees().values())


def test_a_tarifa_mais_barata_pode_nao_ser_a_viagem_mais_barata():
    watch = make_watch(bags=1)
    azul = cost.exact(watch, Offer(depart=DAY, airline="AD", fare=400)).total
    gol = cost.exact(watch, Offer(depart=DAY, airline="G3", fare=450)).total
    assert gol < azul


@given(
    fare=st.integers(80, 5000),
    bags=st.integers(0, 3),
    seat=st.integers(0, 100),
    airline=airlines,
    credit=st.dictionaries(airlines, st.integers(0, 300)),
    accepted=st.frozensets(airlines),
)
def test_o_limite_da_varredura_nunca_passa_do_custo_exato(
    fare, bags, seat, airline, credit, accepted
):
    """É o que garante que um dia bom não é descartado sem busca de detalhe."""
    watch = make_watch(
        bags=bags, seat_fee=seat, points_credit=credit, airlines=accepted | {airline}
    )
    exact = cost.exact(watch, Offer(depart=DAY, airline=airline, fare=fare)).total
    assert cost.lower_bound(watch, Quote(depart=DAY, fare=fare)) <= exact
