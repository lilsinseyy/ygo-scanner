"""Fotos einer Kartenseite → Kartenlage, geradegezogene Karten, Ausschnitte und Prüfung.

Die Karte wird nur im Foto unter dem Geometrie-Licht gesucht; dieselbe Entzerrung gilt für alle
Fotos (Kamera und Karte bewegen sich zwischen den Fotos nicht – das prüft `bewegung_pruefen`).
So liegen Ecken und Kanten in allen Lichtern pixelgenau übereinander.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .ausschnitte import Bereich, ausschneiden, bereiche
from .einstellungen import Einstellungen
from .geometrie import Kartenlage, KarteNichtGefunden, geradeziehen, karte_finden
from .pruefung import Pruefung, bewegung_pruefen, bild_pruefen, lage_pruefen


@dataclass
class Ergebnis:
    pruefung: Pruefung
    lage: Kartenlage | None = None
    karten: dict[str, np.ndarray] = field(default_factory=dict)                  # Licht → geradegezogene Karte
    ausschnitte: dict[tuple[str, str], np.ndarray] = field(default_factory=dict)  # (Bereich, Licht) → Bild
    bereiche: list[Bereich] = field(default_factory=list)


def verarbeiten(fotos: dict[str, np.ndarray], e: Einstellungen) -> Ergebnis:
    fehlend = [name for name in e.licht_namen if name not in fotos]
    if fehlend:
        raise ValueError(f"Foto(s) fehlen für Licht {', '.join(fehlend)}")
    groessen = {foto.shape[:2] for foto in fotos.values()}
    if len(groessen) != 1:
        raise ValueError(f"Fotos unterschiedlich groß: {sorted(groessen)}")

    p = Pruefung()
    geometrie_foto = fotos[e.geometrie_licht]
    try:
        lage = karte_finden(geometrie_foto, e.oben_im_bild)
    except KarteNichtGefunden as fehler:
        p.fehler.append(str(fehler))
        return Ergebnis(pruefung=p)

    lage_pruefen(p, lage, geometrie_foto.shape[:2], e)
    bewegung_pruefen(p, lage, fotos, e)
    if not p.ok:
        return Ergebnis(pruefung=p, lage=lage)

    karten = {name: geradeziehen(fotos[name], lage, e.px_pro_mm, e.rand_mm) for name in e.licht_namen}
    bild_pruefen(p, karten, e)
    liste = bereiche(e.rand_mm, e.ecke_mm, e.kante_mm)
    ausschnitte = {(b.name, name): ausschneiden(karten[name], b, e.px_pro_mm, e.rand_mm)
                   for b in liste for name in e.licht_namen}
    return Ergebnis(pruefung=p, lage=lage, karten=karten, ausschnitte=ausschnitte, bereiche=liste)
