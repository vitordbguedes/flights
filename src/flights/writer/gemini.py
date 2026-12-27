"""Pede ao Gemini uma frase de contexto. É a única parte do sistema que usa modelo.

A versão 1 deixava o modelo decidir se avisava e insistia até alguém responder: cada execução
levou de 9 a 15 tentativas. Aqui há um modelo e um reserva, uma tentativa cada, com tempo
limite. Se nenhum responder com uma frase que passe na conferência, vai o texto padrão.
"""

from __future__ import annotations

import json
import logging
from dataclasses import asdict

import httpx
from pydantic import BaseModel, ValidationError

from flights.writer.facts import Facts
from flights.writer.template import day, money
from flights.writer.verify import MAX_LENGTH, verify

API = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
LANGUAGE_NAMES = {
    "pt": "português do Brasil",
    "en": "inglês",
    "es": "espanhol",
    "it": "italiano",
    "fr": "francês",
}

log = logging.getLogger(__name__)


class Sentence(BaseModel):
    sentence: str


class GeminiWriter:
    def __init__(
        self, api_key: str, models: tuple[str, ...], client: httpx.Client | None = None
    ) -> None:
        self._key = api_key
        self._models = models
        self._client = client or httpx.Client(timeout=20)

    def note(self, facts: Facts) -> str | None:
        """Uma frase conferida, ou None."""
        for model in self._models:
            try:
                sentence = self._ask(model, facts)
            except (httpx.HTTPError, ValidationError, LookupError, ValueError) as error:
                log.warning("modelo %s sem resposta aproveitável: %s", model, type(error).__name__)
                continue
            verdict = verify(sentence, facts)
            if verdict.ok:
                return sentence
            wrong = sorted({mark.kind for mark in verdict.marks if not mark.ok})
            log.warning("frase do modelo %s descartada: %s", model, ", ".join(wrong))
        return None

    def _ask(self, model: str, facts: Facts) -> str:
        response = self._client.post(
            API.format(model=model),
            headers={"x-goog-api-key": self._key},
            json={
                "contents": [{"parts": [{"text": prompt(facts)}]}],
                "generationConfig": {
                    "temperature": 0.3,
                    "responseMimeType": "application/json",
                    "responseSchema": {
                        "type": "OBJECT",
                        "properties": {"sentence": {"type": "STRING"}},
                        "required": ["sentence"],
                    },
                },
            },
        )
        response.raise_for_status()
        text = response.json()["candidates"][0]["content"]["parts"][0]["text"]
        return Sentence.model_validate_json(text).sentence.strip()


def prompt(facts: Facts) -> str:
    data = {
        "motivo_do_aviso": str(facts.kind),
        "origem": facts.origin,
        "destino": facts.destination,
        "ida": day(facts.depart, facts.lang),
        "volta": day(facts.comeback, facts.lang) if facts.comeback else None,
        "companhia": facts.airline,
        "custo": {key: money(value, facts.lang) for key, value in asdict(facts.cost).items()},
        "custo_total": money(facts.total, facts.lang),
        "meta": money(facts.target, facts.lang),
        "teto": money(facts.ceiling, facts.lang),
        "ultimo_aviso": money(facts.last_alert, facts.lang) if facts.last_alert else None,
        "leituras_ate_aqui": facts.readings,
        "dias_ate_o_prazo": facts.days_left,
    }
    return (
        f"Escreva uma única frase em {LANGUAGE_NAMES[facts.lang]}, com até {MAX_LENGTH - 40}"
        " caracteres, que ajude a pessoa a decidir se compra agora esta passagem. A decisão de"
        " avisar já foi tomada; não a repita nem a discuta. Use somente os dados abaixo e copie"
        " os números exatamente como estão. Não preveja o preço, não prometa nada, não use"
        " emoji, link nem ponto de exclamação.\n\n" + json.dumps(data, ensure_ascii=False, indent=1)
    )
