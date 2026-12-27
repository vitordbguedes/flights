"""Google Flights pela SerpApi.

A varredura usa o calendário de preços, que devolve o menor valor de cada dia de uma janela de
até 200 dias em uma única busca. A versão 1 fazia 18 buscas para olhar 6 datas.

Documentação: https://serpapi.com/google-flights-calendar-api e
https://serpapi.com/google-flights-api. Busca com erro não conta na cota.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

import httpx
from pydantic import BaseModel, ValidationError

from flights.models import Offer, Quote, Watch
from flights.sources import SourceError

SEARCH = "https://serpapi.com/search.json"
ACCOUNT = "https://serpapi.com/account.json"


class _Price(BaseModel):
    outbound_date: date
    return_date: date | None = None
    price: int


class _Calendar(BaseModel):
    prices: list[_Price] = []


class _Airport(BaseModel):
    time: str = ""


class _Flight(BaseModel):
    departure_airport: _Airport = _Airport()
    flight_number: str = ""


class _Option(BaseModel):
    flights: list[_Flight]
    price: int | None = None

    @property
    def airline(self) -> str:
        """Código da companhia, tirado do número do voo ("G3 1234")."""
        return self.flights[0].flight_number.split(" ")[0] if self.flights else ""


class _Metadata(BaseModel):
    google_flights_url: str | None = None


class _Results(BaseModel):
    search_metadata: _Metadata = _Metadata()
    best_flights: list[_Option] = []
    other_flights: list[_Option] = []


class _Account(BaseModel):
    total_searches_left: int


class SerpApiSource:
    name = "serpapi"
    scan_cost = 1
    detail_cost = 1

    def __init__(self, api_key: str, client: httpx.Client | None = None) -> None:
        self._key = api_key
        self._client = client or httpx.Client(timeout=60)

    def scan(self, watch: Watch, now: datetime) -> list[Quote]:
        start = max(watch.depart_from, now.date())
        params = self._trip(watch) | {
            "engine": "google_flights_calendar",
            "date_range_start": start.isoformat(),
            "date_range_end": watch.depart_to.isoformat(),
        }
        if watch.stay_days is not None:
            params["round_trip_days"] = str(watch.stay_days)
        calendar = self._get(SEARCH, params, _Calendar)
        quotes = [
            Quote(depart=item.outbound_date, comeback=item.return_date, fare=item.price)
            for item in calendar.prices
            if item.price > 0 and watch.accepts(item.outbound_date)
        ]
        if not quotes:
            raise SourceError("empty", "calendário sem preços")
        return quotes

    def detail(self, watch: Watch, depart: date, now: datetime) -> list[Offer]:  # noqa: ARG002
        params = self._trip(watch) | {
            "engine": "google_flights",
            "outbound_date": depart.isoformat(),
        }
        comeback = None
        if watch.stay_days is not None:
            comeback = depart + timedelta(days=watch.stay_days)
            params["return_date"] = comeback.isoformat()
        results = self._get(SEARCH, params, _Results)
        offers = [
            Offer(
                depart=depart,
                comeback=comeback,
                airline=option.airline,
                fare=option.price,
                departs_at=option.flights[0].departure_airport.time[-5:] or None,
                stops=len(option.flights) - 1,
                link=results.search_metadata.google_flights_url,
            )
            for option in [*results.best_flights, *results.other_flights]
            if option.price and option.airline
        ]
        if not offers:
            raise SourceError("empty", f"sem voos em {depart.isoformat()}")
        return offers

    def searches_left(self) -> int | None:
        """A consulta da conta é gratuita e vale mais que a nossa contagem."""
        try:
            return self._get(ACCOUNT, {}, _Account).total_searches_left
        except SourceError:
            return None

    def _trip(self, watch: Watch) -> dict[str, str]:
        params = {
            "departure_id": watch.origin,
            "arrival_id": watch.destination,
            "type": "2" if watch.stay_days is None else "1",
            "currency": "BRL",
            "gl": "br",
            "hl": "pt-br",
        }
        if watch.max_stops is not None:
            params["stops"] = str(watch.max_stops + 1)
        if watch.airlines:
            params["include_airlines"] = ",".join(sorted(watch.airlines))
        return params

    def _get[Model: BaseModel](self, url: str, params: dict[str, str], model: type[Model]) -> Model:
        """Classifica a falha sem deixar a chave aparecer no registro."""
        try:
            response = self._client.get(url, params=params | {"api_key": self._key})
        except httpx.HTTPError as error:
            raise SourceError("network", type(error).__name__) from None
        if response.status_code == httpx.codes.TOO_MANY_REQUESTS:
            raise SourceError("quota", "HTTP 429")
        if response.status_code in (httpx.codes.UNAUTHORIZED, httpx.codes.FORBIDDEN):
            raise SourceError("auth", f"HTTP {response.status_code}")
        if response.status_code != httpx.codes.OK:
            raise SourceError("network", f"HTTP {response.status_code}")
        try:
            payload: Any = response.json()
            if payload.get("error"):
                raise SourceError("empty", str(payload["error"])[:120])
            return model.model_validate(payload)
        except (ValidationError, ValueError, AttributeError) as error:
            raise SourceError("format", type(error).__name__) from None
