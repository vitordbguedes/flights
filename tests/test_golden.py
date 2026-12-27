"""Os casos de `spec/golden` são o contrato com o motor do site."""

from __future__ import annotations

import json

import pytest

import build_golden


@pytest.mark.parametrize("name", list(build_golden.FILES))
def test_casos_compartilhados_estao_em_dia(name: str):
    saved = json.loads((build_golden.FOLDER / f"{name}.json").read_text(encoding="utf-8"))
    built = json.loads(json.dumps(build_golden.FILES[name](), ensure_ascii=False))
    assert saved == built, "rode `uv run python tools/build_golden.py` e confira a diferença"
