"""Leitura do arquivo de vigias. As chaves ficam fora dele, em variáveis de ambiente."""

from __future__ import annotations

import tomllib
from pathlib import Path
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from flights.models import Watch


class BudgetConfig(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    quota: int = Field(default=250, gt=0)  # plano gratuito da SerpApi
    reserve: int = Field(default=25, ge=0)  # guardadas para confirmar preço no detalhe
    renews_on_day: int = Field(default=1, ge=1, le=28)

    @model_validator(mode="after")
    def _leaves_something(self) -> Self:
        if self.reserve >= self.quota:
            raise ValueError("a reserva consome a cota inteira")
        return self


class WriterConfig(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    models: tuple[str, ...] = Field(
        default=("gemini-3.5-flash-lite", "gemini-3.1-flash-lite"), max_length=2
    )


class Config(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid", populate_by_name=True)

    budget: BudgetConfig = BudgetConfig()
    writer: WriterConfig = WriterConfig()
    watches: tuple[Watch, ...] = Field(alias="watch", min_length=1)

    @model_validator(mode="after")
    def _unique_ids(self) -> Self:
        ids = [watch.id for watch in self.watches]
        if len(ids) != len(set(ids)):
            raise ValueError("há duas vigias com o mesmo id")
        return self


def load(path: Path) -> Config:
    with path.open("rb") as file:
        return Config.model_validate(tomllib.load(file))
