from __future__ import annotations

import json

import httpx
import pytest

from flights.spec import LANGUAGES, messages
from flights.telegram import Command, Telegram, TelegramError, parse_amount, parse_command

TOKEN = "segredo-do-bot"


def client(*answers: httpx.Response) -> tuple[Telegram, list[httpx.Request]]:
    queue, seen = list(answers), []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return queue.pop(0)

    return Telegram(TOKEN, "42", httpx.Client(transport=httpx.MockTransport(handler))), seen


def test_comandos_valem_em_todos_os_idiomas():
    for lang in LANGUAGES:
        for name, text in messages(lang)["commands"].items():
            assert parse_command(text) == Command(name)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("/meta 850", Command("target", "850")),
        ("  /META@flights_bot R$ 1.250 ", Command("target", "R$ 1.250")),
        ("comprei", None),
        ("/desconhecido", None),
        ("", None),
    ],
)
def test_leitura_de_comando(text, expected):
    assert parse_command(text) == expected


@pytest.mark.parametrize(
    ("text", "amount"),
    [("850", 850), ("R$ 1.250", 1250), ("1,250.00", 1250), ("1 250 R$", 1250), ("uns 800", None)],
)
def test_leitura_de_valor(text, amount):
    assert parse_amount(text) == amount


def test_envia_html_com_botao():
    bot, seen = client(httpx.Response(200, json={"ok": True, "result": {}}))
    bot.send("<b>oi</b>", ("Abrir", "https://www.google.com/travel/flights"))
    body = json.loads(seen[0].content)
    assert body["chat_id"] == "42"
    assert body["reply_markup"]["inline_keyboard"][0][0]["text"] == "Abrir"


def test_ignora_mensagem_de_outra_conversa_e_avanca_a_fila():
    updates = [
        {"update_id": 7, "message": {"chat": {"id": 99}, "text": "/comprei"}},
        {"update_id": 8, "message": {"chat": {"id": 42}, "text": "/parar"}},
        {"update_id": 9},
    ]
    bot, _ = client(httpx.Response(200, json={"ok": True, "result": updates}))
    inbox = bot.read(0)
    assert inbox.commands == (Command("stop"),)
    assert inbox.offset == 10


@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(200, json={"ok": False, "description": "chat not found"}),
        httpx.Response(502, text="ruim"),
    ],
)
def test_erro_do_telegram_nao_mostra_o_token(answer):
    bot, _ = client(answer)
    with pytest.raises(TelegramError) as caught:
        bot.send("oi")
    assert TOKEN not in repr(caught.value)
    assert caught.value.__cause__ is None
