"""Gerador pseudoaleatório igual em Python e em TypeScript.

O simulador precisa produzir o mesmo mercado nos dois lados, senão o site mostraria uma
decisão diferente da que os testes verificam. `random` do Python e `Math.random` não servem:
um não tem par em JavaScript, o outro não aceita semente. mulberry32 cabe em cinco linhas,
usa só inteiros de 32 bits e é suficiente para sortear preço.
"""

from __future__ import annotations

_MASK = 0xFFFFFFFF


def hash32(text: str) -> int:
    """FNV-1a de 32 bits com mistura final, para que textos parecidos deem sementes distantes."""
    value = 0x811C9DC5
    for byte in text.encode("utf-8"):
        value = ((value ^ byte) * 0x01000193) & _MASK
    value ^= value >> 16
    value = (value * 0x85EBCA6B) & _MASK
    value ^= value >> 13
    value = (value * 0xC2B2AE35) & _MASK
    return value ^ (value >> 16)


class Rng:
    __slots__ = ("_state",)

    def __init__(self, key: str) -> None:
        self._state = hash32(key)

    def random(self) -> float:
        """Próximo número em [0, 1)."""
        self._state = (self._state + 0x6D2B79F5) & _MASK
        state = self._state
        mixed = ((state ^ (state >> 15)) * (state | 1)) & _MASK
        mixed ^= (mixed + (((mixed ^ (mixed >> 7)) * (mixed | 61)) & _MASK)) & _MASK
        return ((mixed ^ (mixed >> 14)) & _MASK) / 4294967296

    def below(self, limit: int) -> int:
        return int(self.random() * limit)
