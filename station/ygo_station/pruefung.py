"""Qualitätsprüfung eines Scans.

Fehler machen den Scan unbrauchbar (er wird nicht gespeichert, die Karte muss neu aufgenommen
werden). Warnungen werden mit dem Scan gespeichert und in der Bedienung angezeigt.
Alle Messwerte landen in scan.json – damit lassen sich die Schwellen später mit echten Fotos
nachjustieren.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from . import KARTE_BREITE_MM as B, KARTE_HOEHE_MM as H, SEITENVERHAELTNIS
from .einstellungen import Einstellungen
from .geometrie import Kartenlage, KarteNichtGefunden, graustufen, karte_finden, mm_zu_bild


@dataclass
class Pruefung:
    fehler: list[str] = field(default_factory=list)
    warnungen: list[str] = field(default_factory=list)
    messwerte: dict = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return not self.fehler

    def als_dict(self) -> dict:
        return {"ok": self.ok, "fehler": list(self.fehler), "warnungen": list(self.warnungen),
                "messwerte": self.messwerte}


def lage_pruefen(p: Pruefung, lage: Kartenlage, bildgroesse: tuple[int, int], e: Einstellungen) -> None:
    h, w = bildgroesse
    verhaeltnis = lage.seitenverhaeltnis
    p.messwerte["seitenverhaeltnis"] = round(verhaeltnis, 5)
    p.messwerte["px_pro_mm_foto"] = round(lage.px_pro_mm, 3)
    abweichung = abs(verhaeltnis / SEITENVERHAELTNIS - 1)
    if abweichung > e.seitenverhaeltnis_toleranz:
        p.fehler.append(f"Seitenverhältnis {verhaeltnis:.3f} statt {SEITENVERHAELTNIS:.3f} – "
                        "Karte schief, verdeckt oder keine Yu-Gi-Oh!-Karte")
    r = e.rand_mm
    aussen = mm_zu_bild(lage, np.array([[-r, -r], [B + r, -r], [B + r, H + r], [-r, H + r]]))
    if (aussen < 0).any() or (aussen[:, 0] > w - 1).any() or (aussen[:, 1] > h - 1).any():
        p.fehler.append(f"Karte samt {r:g} mm Rand nicht ganz im Bild – Karte mittiger hinlegen")
    if lage.px_pro_mm < e.px_pro_mm * 0.95:
        p.warnungen.append(f"Foto hat nur {lage.px_pro_mm:.1f} px/mm, gespeichert wird mit {e.px_pro_mm:g} px/mm "
                           "(hochgerechnet) – Kamera näher an die Karte")


def bewegung_pruefen(p: Pruefung, lage: Kartenlage, fotos: dict[str, np.ndarray], e: Einstellungen) -> None:
    """Hat sich die Karte zwischen den Fotos bewegt? Geprüft wird, wo die Karte auch im anderen Licht
    zu finden ist; sonst wird das als „nicht prüfbar“ vermerkt."""
    bewegung = {}
    for name, foto in fotos.items():
        if name == e.geometrie_licht:
            continue
        try:
            andere = karte_finden(foto, e.oben_im_bild)
        except KarteNichtGefunden:
            bewegung[name] = None
            continue
        versatz_mm = float(np.linalg.norm(andere.ecken - lage.ecken, axis=1).max()) / lage.px_pro_mm
        bewegung[name] = round(versatz_mm, 4)
        if versatz_mm > e.max_bewegung_mm:
            p.fehler.append(f"Karte hat sich zwischen den Fotos bewegt ({versatz_mm:.2f} mm unter Licht „{name}“)")
    p.messwerte["bewegung_mm"] = bewegung


def _kartenflaeche(karte: np.ndarray, e: Einstellungen, innen_mm: float = 0.0) -> np.ndarray:
    a = round((e.rand_mm + innen_mm) * e.px_pro_mm)
    h, w = karte.shape[:2]
    return karte[a:h - a, a:w - a]


def bild_pruefen(p: Pruefung, karten: dict[str, np.ndarray], e: Einstellungen) -> None:
    schaerfe, ausgebrannt, helligkeit = {}, {}, {}
    for name, karte in karten.items():
        flaeche = _kartenflaeche(karte, e)
        grau = graustufen(flaeche)
        hell = flaeche.max(axis=2) if flaeche.ndim == 3 else flaeche
        ausgebrannt[name] = round(float((hell >= 250).mean()), 5)
        helligkeit[name] = round(float(grau.mean()), 2)
        innen = graustufen(_kartenflaeche(karte, e, innen_mm=8.0))
        schaerfe[name] = round(float(cv2.Laplacian(innen, cv2.CV_64F).var()), 2)
        if ausgebrannt[name] > e.max_ueberbelichtet:
            p.warnungen.append(f"Licht „{name}“: {ausgebrannt[name]:.1%} der Karte überbelichtet – Belichtung verringern")
        if helligkeit[name] < e.min_helligkeit:
            p.warnungen.append(f"Licht „{name}“: Karte zu dunkel (Mittel {helligkeit[name]:.0f}) – Belichtung erhöhen")
    p.messwerte.update(schaerfe=schaerfe, ueberbelichtet=ausgebrannt, helligkeit=helligkeit)
    if e.schaerfe_min is not None:
        wert = schaerfe[e.geometrie_licht]
        if wert < e.schaerfe_min:
            p.warnungen.append(f"Foto unscharf (Schärfe {wert:.0f}, mindestens {e.schaerfe_min:g}) – Fokus prüfen")
