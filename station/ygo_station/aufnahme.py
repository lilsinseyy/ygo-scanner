"""Ablauf einer Aufnahme: für jedes Licht – nur dieses Licht an, kurz warten, Foto – danach alle aus.

Kamera und Lichter werden übergeben (auf dem Pi PiKamera und GpioLichter, in Tests Attrappen),
damit der Ablauf ohne Hardware geprüft werden kann.
"""
from __future__ import annotations

import time
from typing import Callable, Protocol

import numpy as np

from .einstellungen import Einstellungen


class Kamera(Protocol):
    def aufnehmen(self, belichtung_us: int, verstaerkung: float) -> tuple[np.ndarray, dict]: ...


class Lichter(Protocol):
    def nur(self, name: str) -> None: ...
    def alle_aus(self) -> None: ...


def aufnehmen(kamera: Kamera, lichter: Lichter, e: Einstellungen,
              warten: Callable[[float], None] = time.sleep) -> tuple[dict[str, np.ndarray], dict[str, dict]]:
    """Ein Foto je Licht. Die Lichter sind danach immer aus – auch wenn die Kamera einen Fehler meldet."""
    fotos, metadaten = {}, {}
    try:
        for licht in e.lichter:
            lichter.nur(licht.name)
            warten(e.licht_wartezeit_s)
            fotos[licht.name], metadaten[licht.name] = kamera.aufnehmen(licht.belichtung_us, licht.verstaerkung)
    finally:
        lichter.alle_aus()
    return fotos, metadaten
