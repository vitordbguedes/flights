from datetime import timedelta

from conftest import START
from flights.health import BLIND_AFTER_HOURS, Pulse, assess


def test_avisa_depois_de_um_dia_sem_leitura_e_so_uma_vez():
    pulse = Pulse(last_success=START, started_at=START, warned=False)
    almost = START + timedelta(hours=BLIND_AFTER_HOURS - 0.1)
    assert assess(pulse, False, almost) is None
    event = assess(pulse, False, START + timedelta(hours=BLIND_AFTER_HOURS))
    assert event is not None
    assert (event.kind, event.hours) == ("blind", 24)
    warned = Pulse(last_success=START, started_at=START, warned=True)
    assert assess(warned, False, START + timedelta(hours=60)) is None


def test_quem_nunca_leu_conta_desde_o_comeco():
    pulse = Pulse(last_success=None, started_at=START, warned=False)
    assert assess(pulse, False, START + timedelta(hours=30)) is not None


def test_avisa_a_volta_so_para_quem_foi_avisado_da_falta():
    later = START + timedelta(hours=50)
    quiet = Pulse(last_success=START, started_at=START, warned=False)
    assert assess(quiet, True, later) is None
    warned = Pulse(last_success=START, started_at=START, warned=True)
    event = assess(warned, True, later)
    assert event is not None
    assert (event.kind, event.hours) == ("recovered", 50)
