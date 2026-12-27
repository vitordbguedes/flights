from __future__ import annotations

import json
from dataclasses import replace
from datetime import date

import httpx
import pytest
from hypothesis import given
from hypothesis import strategies as st

from flights.cost import Cost
from flights.models import Kind
from flights.spec import LANGUAGES, messages
from flights.writer.facts import Facts
from flights.writer.gemini import GeminiWriter
from flights.writer.template import compose, money
from flights.writer.verify import verify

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


@pytest.mark.parametrize("lang", LANGUAGES)
@pytest.mark.parametrize("kind", list(Kind))
@pytest.mark.parametrize("days", [0, 1, 9])
@pytest.mark.parametrize("comeback", [None, date(2027, 3, 24)])
def test_texto_padrao_completo_em_todos_os_idiomas(lang, kind, days, comeback):
    facts = replace(FACTS, lang=lang, kind=kind, days_left=days, comeback=comeback)
    message = compose(facts)
    text = "\n".join([message.title, *message.lines, message.footer, message.button])
    assert "{" not in text
    assert money(facts.total, lang) in message.title
    assert "GOL" in text


@pytest.mark.parametrize("lang", LANGUAGES)
def test_mensagens_tem_as_mesmas_chaves(lang):
    def keys(node, prefix=""):
        for key, value in node.items():
            yield from keys(value, f"{prefix}{key}.") if isinstance(value, dict) else [prefix + key]

    assert set(keys(messages(lang))) == set(keys(messages("pt")))


def test_dinheiro_no_formato_de_cada_idioma():
    assert [money(1234, lang) for lang in ("pt", "en")] == ["R$ 1.234", "R$ 1,234"]
    assert money(1234, "fr") == "1\u202f234\u00a0R$"


def test_custo_aberto_soma_o_total():
    facts = replace(FACTS, cost=Cost(fare=1012, bags=260, seat=60, credit=40))
    line = compose(facts).lines[1]
    assert line == "Tarifa R$ 1.012 + mala R$ 260 + assento R$ 60 − pontos R$ 40 = R$ 1.292."


def test_html_do_telegram_escapa_o_que_vem_de_fora():
    message = compose(replace(FACTS, destination="<b>x</b>"))
    assert "&lt;b&gt;x&lt;/b&gt;" in message.as_html()


@pytest.mark.parametrize(
    "sentence",
    [
        "Com mala, a GOL sai por R$ 1.272, R$ 78 abaixo da meta, e ainda faltam 12 dias.",
        "Em 23 leituras, esta combinação com a GOL caiu 9% desde o último aviso, de R$ 1.400.",
        "A volta em 24 de março mantém o total em 1.272 reais.",
    ],
)
def test_frase_com_fatos_corretos_passa(sentence):
    assert verify(sentence, FACTS).ok, verify(sentence, FACTS)


@pytest.mark.parametrize(
    ("sentence", "kind"),
    [
        ("Sai por R$ 1.270 com mala.", "money"),
        ("A economia é de R$ 23.", "money"),  # 23 é o número de leituras, não dinheiro
        ("Caiu 30% desde o último aviso.", "percent"),
        ("Faltam 23 dias para o prazo.", "days"),
        ("O melhor em 40 leituras.", "readings"),
        ("A LATAM tem o menor preço.", "airline"),
        ("Bom preço para Salvador.", "city"),
        ("Melhor preço de abril.", "month"),
        ("Compre agora, vai subir.", "promise"),
        ("É o melhor preço possível.", "promise"),
        ("Veja em https://exemplo.com", "markup"),
        ("Sai por R$ 1.272,50.", "money"),
        ("a" * 241, "length"),
        ("", "length"),
    ],
)
def test_frase_errada_e_descartada_pelo_motivo_certo(sentence, kind):
    verdict = verify(sentence, FACTS)
    assert not verdict.ok
    assert kind in {mark.kind for mark in verdict.marks if not mark.ok}


@given(st.integers(1, 9999))
def test_so_passa_valor_que_esta_nos_fatos(amount: int):
    known = {1012, 260, 1272, 1350, 1600, 1400, 78, 328, 128}
    assert verify(f"O total é R$ {amount}.", FACTS).ok is (amount in known)


def _writer(*answers: httpx.Response) -> tuple[GeminiWriter, list[httpx.Request]]:
    queue, seen = list(answers), []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return queue.pop(0)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    return GeminiWriter("chave", ("principal", "reserva"), client), seen


def _answer(sentence: str) -> httpx.Response:
    text = json.dumps({"sentence": sentence})
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})


def test_modelo_fora_do_ar_usa_o_reserva_uma_vez():
    writer, seen = _writer(httpx.Response(503), _answer("Fica R$ 78 abaixo da meta."))
    assert writer.note(FACTS) == "Fica R$ 78 abaixo da meta."
    assert len(seen) == 2


def test_modelo_que_inventa_numero_nao_chega_a_pessoa():
    writer, seen = _writer(_answer("Economia de R$ 500."), _answer("Economia de R$ 600."))
    assert writer.note(FACTS) is None
    assert len(seen) == 2


def test_chave_do_modelo_vai_no_cabecalho_e_nao_na_url():
    writer, seen = _writer(_answer("Fica R$ 78 abaixo da meta."))
    writer.note(FACTS)
    assert "chave" not in str(seen[0].url)
    assert seen[0].headers["x-goog-api-key"] == "chave"
