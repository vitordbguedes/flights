"""O script que guarda a memória do agente em um ramo só de dados."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

from flights.spec import ROOT

SCRIPT = ROOT / "tools" / "memoria.sh"


def git(folder: Path, *args: str) -> str:
    done = subprocess.run(["git", *args], cwd=folder, capture_output=True, text=True, check=True)
    return done.stdout.strip()


def memory(folder: Path, *args: str) -> str:
    env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
    done = subprocess.run(
        [str(SCRIPT), *args], cwd=folder, capture_output=True, text=True, check=True, env=env
    )
    return done.stdout


@pytest.fixture
def clone(tmp_path: Path) -> Path:
    """Um clone com a main no servidor, como o GitHub Actions entrega."""
    server, work = tmp_path / "servidor.git", tmp_path / "clone"
    git(tmp_path, "init", "--quiet", "--bare", "--initial-branch=main", str(server))
    git(tmp_path, "clone", "--quiet", str(server), str(work))
    git(work, "checkout", "--quiet", "-B", "main")
    (work / "codigo.txt").write_text("código\n", encoding="utf-8")
    git(work, "add", ".")
    identity = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]
    git(work, *identity, "commit", "--quiet", "-m", "início")
    git(work, "push", "--quiet", "origin", "main")
    return work


def test_sem_o_ramo_a_leitura_nao_cria_nada(clone: Path):
    memory(clone, "ler", "estado.json", "state/estado.json")
    assert not (clone / "state").exists()


def test_o_que_foi_gravado_volta_igual_na_proxima_execucao(clone: Path):
    state = clone / "state"
    state.mkdir()
    (state / "estado.json").write_text('{"lidas": 1}', encoding="utf-8")
    (state / "live.json").write_text('{"status": "on"}', encoding="utf-8")
    memory(clone, "gravar", "state/estado.json", "state/live.json")
    (state / "estado.json").write_text('{"lidas": 2}', encoding="utf-8")
    memory(clone, "gravar", "state/estado.json")

    memory(clone, "ler", "estado.json", "volta/estado.json")
    memory(clone, "ler", "live.json", "volta/live.json")
    assert (clone / "volta" / "estado.json").read_text(encoding="utf-8") == '{"lidas": 2}'
    assert (clone / "volta" / "live.json").read_text(encoding="utf-8") == '{"status": "on"}'


def test_o_ramo_de_dados_nao_leva_codigo_nem_mexe_na_pasta(clone: Path):
    (clone / "estado.json").write_text("{}", encoding="utf-8")
    memory(clone, "gravar", "estado.json")
    git(clone, "fetch", "--quiet", "origin", "dados")
    assert git(clone, "ls-tree", "--name-only", "FETCH_HEAD") == "estado.json"
    assert git(clone, "status", "--porcelain") == "?? estado.json"


def test_sem_mudanca_nao_ha_commit_novo(clone: Path):
    (clone / "estado.json").write_text("{}", encoding="utf-8")
    memory(clone, "gravar", "estado.json")
    before = git(clone, "ls-remote", "origin", "dados")
    assert "nada mudou" in memory(clone, "gravar", "estado.json")
    assert git(clone, "ls-remote", "origin", "dados") == before
