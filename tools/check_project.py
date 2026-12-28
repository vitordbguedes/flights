"""Confere se os números de teste que o site publica são os das suítes.

Uso: uv run python tools/check_project.py
"""

from __future__ import annotations

import os
import re
import subprocess
import sys

from flights.spec import ROOT

SITE = ROOT / "site"
PUBLISHED = SITE / "src" / "project.ts"


def output(*command: str, folder: str = "") -> str:
    done = subprocess.run(
        command,
        cwd=ROOT / folder,
        env=os.environ | {"NO_COLOR": "1"},
        capture_output=True,
        text=True,
        check=True,
        encoding="utf-8",
    )
    return done.stdout


def last_number(text: str, pattern: str) -> int:
    found = re.findall(pattern, text)
    if not found:
        raise ValueError(f"não achei {pattern!r} na saída")
    return int(found[-1])


def counted() -> dict[str, int]:
    collected = output(sys.executable, "-m", "pytest", "--collect-only", "-o", "addopts=")
    shared = output("npx", "vitest", "run", "tests/golden.test.ts", folder="site")
    browser = output("npx", "playwright", "test", "--list", folder="site")
    return {
        "python": last_number(collected, r"(\d+) tests? collected"),
        "shared": last_number(shared, r"Tests\s+(\d+) passed"),
        "browser": last_number(browser, r"Total: (\d+) tests?"),
    }


def published() -> dict[str, int]:
    line = re.search(r"export const TESTS = \{(.*?)\}", PUBLISHED.read_text(encoding="utf-8"))
    if line is None:
        raise ValueError(f"TESTS não está em {PUBLISHED}")
    return {name: int(value) for name, value in re.findall(r"(\w+): (\d+)", line.group(1))}


def main() -> int:
    real, shown = counted(), published()
    for name, value in real.items():
        mark = "ok" if shown.get(name) == value else f"o site diz {shown.get(name)}"
        print(f"{name}: {value} ({mark})")
    return 0 if real == shown else 1


if __name__ == "__main__":
    raise SystemExit(main())
