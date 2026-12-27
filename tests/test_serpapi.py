from __future__ import annotations

from datetime import UTC, date, datetime

import httpx
import pytest

from conftest import make_watch
from flights.sources import SourceError
from flights.sources.serpapi import SerpApiSource

NOW = datetime(2026, 9, 1, tzinfo=UTC)
KEY = "segredo-da-fonte"

CALENDAR = {
    "prices": [
        {"outbound_date": "2026-10-20", "return_date": "2026-10-27", "price": 912},
        {
            "outbound_date": "2026-10-21",
            "return_date": "2026-10-28",
            "price": 845,
            "low_price": True,
        },
        {"outbound_date": "2026-12-01", "return_date": "2026-12-08", "price": 300},
    ]
}
RESULTS = {
    "search_metadata": {"google_flights_url": "https://www.google.com/travel/flights?x=1"},
    "best_flights": [
        {
            "flights": [
                {"departure_airport": {"time": "2026-10-21 06:40"}, "flight_number": "G3 1234"},
                {"departure_airport": {"time": "2026-10-21 09:10"}, "flight_number": "G3 99"},
            ],
            "price": 845,
        }
    ],
    "other_flights": [{"flights": [{"flight_number": "AD 4001"}]}],
}


def source(answer: httpx.Response | Exception) -> tuple[SerpApiSource, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if isinstance(answer, Exception):
            raise answer
        return answer

    return SerpApiSource(KEY, httpx.Client(transport=httpx.MockTransport(handler))), seen


def test_uma_busca_cobre_a_janela_inteira():
    serpapi, seen = source(httpx.Response(200, json=CALENDAR))
    quotes = serpapi.scan(make_watch(max_stops=0, airlines={"G3", "LA"}), NOW)
    assert [quote.fare for quote in quotes] == [912, 845]  # dezembro fica fora da janela
    params = seen[0].url.params
    assert len(seen) == 1
    assert params["engine"] == "google_flights_calendar"
    assert (params["date_range_start"], params["date_range_end"]) == ("2026-10-20", "2026-11-16")
    assert (params["round_trip_days"], params["type"], params["stops"]) == ("7", "1", "1")
    assert params["include_airlines"] == "G3,LA"


def test_so_ida_nao_manda_dias_de_estadia():
    serpapi, seen = source(httpx.Response(200, json=CALENDAR))
    serpapi.scan(make_watch(stay_days=None), NOW)
    assert seen[0].url.params["type"] == "2"
    assert "round_trip_days" not in seen[0].url.params


def test_detalhe_traz_companhia_escala_horario_e_link():
    serpapi, seen = source(httpx.Response(200, json=RESULTS))
    offers = serpapi.detail(make_watch(), date(2026, 10, 21), NOW)
    assert len(offers) == 1  # a opção sem preço fica de fora
    assert (offers[0].airline, offers[0].stops, offers[0].departs_at) == ("G3", 1, "06:40")
    assert offers[0].link == "https://www.google.com/travel/flights?x=1"
    assert seen[0].url.params["return_date"] == "2026-10-28"


@pytest.mark.parametrize(
    ("answer", "cause"),
    [
        (httpx.Response(429), "quota"),
        (httpx.Response(401), "auth"),
        (httpx.Response(500), "network"),
        (httpx.ConnectError("caiu"), "network"),
        (httpx.Response(200, text="<html>"), "format"),
        (httpx.Response(200, json={"prices": [{"price": "?"}]}), "format"),
        (httpx.Response(200, json={"prices": []}), "empty"),
        (httpx.Response(200, json={"error": "sem resultados"}), "empty"),
    ],
)
def test_cada_falha_tem_uma_causa_e_nenhuma_mostra_a_chave(answer, cause):
    serpapi, _ = source(answer)
    with pytest.raises(SourceError) as caught:
        serpapi.scan(make_watch(), NOW)
    assert caught.value.cause == cause
    assert KEY not in repr(caught.value)
    assert caught.value.__cause__ is None


def test_saldo_da_conta():
    serpapi, _ = source(httpx.Response(200, json={"total_searches_left": 180}))
    assert serpapi.searches_left() == 180
    offline, _ = source(httpx.Response(500))
    assert offline.searches_left() is None
