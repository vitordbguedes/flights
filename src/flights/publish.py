"""O que o site mostra quando o modo real está ligado: um JSON estático, sem servidor."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from flights.config import Config
from flights.models import Watch
from flights.state import AgentState, WatchState

MAX_POINTS = 240


def live_view(config: Config, state: AgentState, now: datetime) -> dict[str, Any]:
    return {
        "status": "on",
        "generated_at": now.isoformat(),
        "usage": {
            "used": state.usage.used,
            "quota": config.budget.quota,
            "reserve": config.budget.reserve,
            "cycle_start": state.usage.cycle_start.isoformat(),
        },
        "watches": [
            _watch(watch, state.watches[watch.id])
            for watch in config.watches
            if watch.id in state.watches
        ],
    }


def _watch(watch: Watch, state: WatchState) -> dict[str, Any]:
    view = watch.model_dump(mode="json", exclude_defaults=True)
    view["target"] = state.target or watch.target
    view["status"] = state.status
    view["readings"] = [
        reading.model_dump(mode="json", exclude_none=True)
        for reading in state.readings[-MAX_POINTS:]
    ]
    view["alerts"] = [alert.model_dump(mode="json", exclude_none=True) for alert in state.alerts]
    return view


def write_live(path: Path, view: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(view, ensure_ascii=False), encoding="utf-8")
