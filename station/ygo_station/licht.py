"""Lichter über GPIO schalten (gpiozero, nur auf dem Pi). Je Licht ein Ausgang, der über einen
MOSFET-Schalter den LED-Streifen schaltet – der Pi selbst liefert nur das Schaltsignal (3,3 V)."""
from __future__ import annotations

from .einstellungen import Einstellungen


class GpioLichter:
    def __init__(self, e: Einstellungen):
        from gpiozero import DigitalOutputDevice  # nur auf dem Pi vorhanden

        self._ausgaenge = {licht.name: DigitalOutputDevice(licht.pin, active_high=licht.aktiv_hoch,
                                                           initial_value=False)
                           for licht in e.lichter}

    def nur(self, name: str) -> None:
        """Genau dieses Licht an, alle anderen aus (erst aus, dann an – nie zwei gleichzeitig)."""
        if name not in self._ausgaenge:
            raise KeyError(f"Licht „{name}“ ist nicht eingerichtet")
        for anderes, ausgang in self._ausgaenge.items():
            if anderes != name:
                ausgang.off()
        self._ausgaenge[name].on()

    def alle_aus(self) -> None:
        for ausgang in self._ausgaenge.values():
            ausgang.off()

    def schliessen(self) -> None:
        self.alle_aus()
        for ausgang in self._ausgaenge.values():
            ausgang.close()
