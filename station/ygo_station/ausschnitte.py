"""Ecken und Kanten der Karte: Bereiche in Karten-mm und Ausschneiden aus der geradegezogenen Karte.

Jeder Bereich reicht `rand_mm` über die Kartenkante hinaus (Hintergrund), damit abgestoßene oder
ausgefranste Kanten mit drauf sind. Die vier Ecken und vier Kanten decken den Kartenrand lückenlos
und ohne Überlappung ab. Die Bereiche werden in Karten-mm gespeichert – so lassen sich Markierungen
später auf jedes Foto derselben Karte übertragen (Station und Handy).
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import KARTE_BREITE_MM as B, KARTE_HOEHE_MM as H


@dataclass(frozen=True)
class Bereich:
    name: str
    art: str            # "ecke" oder "kante"
    x_mm: float
    y_mm: float
    breite_mm: float
    hoehe_mm: float

    def als_dict(self) -> dict:
        return {"name": self.name, "art": self.art, "x_mm": round(self.x_mm, 4), "y_mm": round(self.y_mm, 4),
                "breite_mm": round(self.breite_mm, 4), "hoehe_mm": round(self.hoehe_mm, 4)}


def bereiche(rand_mm: float, ecke_mm: float, kante_mm: float) -> list[Bereich]:
    r, c, k = rand_mm, ecke_mm, kante_mm
    return [
        Bereich("ecke_oben_links", "ecke", -r, -r, c + r, c + r),
        Bereich("ecke_oben_rechts", "ecke", B - c, -r, c + r, c + r),
        Bereich("ecke_unten_rechts", "ecke", B - c, H - c, c + r, c + r),
        Bereich("ecke_unten_links", "ecke", -r, H - c, c + r, c + r),
        Bereich("kante_oben", "kante", c, -r, B - 2 * c, k + r),
        Bereich("kante_rechts", "kante", B - k, c, k + r, H - 2 * c),
        Bereich("kante_unten", "kante", c, H - k, B - 2 * c, k + r),
        Bereich("kante_links", "kante", -r, c, k + r, H - 2 * c),
    ]


def pixelbereich(bereich: Bereich, px_pro_mm: float, rand_mm: float) -> tuple[int, int, int, int]:
    """Pixel-Rechteck (x0, y0, x1, y1) in der geradegezogenen Karte (deren Bild beginnt bei -rand_mm)."""
    x0 = round((bereich.x_mm + rand_mm) * px_pro_mm)
    y0 = round((bereich.y_mm + rand_mm) * px_pro_mm)
    x1 = round((bereich.x_mm + bereich.breite_mm + rand_mm) * px_pro_mm)
    y1 = round((bereich.y_mm + bereich.hoehe_mm + rand_mm) * px_pro_mm)
    return x0, y0, x1, y1


def ausschneiden(karte: np.ndarray, bereich: Bereich, px_pro_mm: float, rand_mm: float) -> np.ndarray:
    x0, y0, x1, y1 = pixelbereich(bereich, px_pro_mm, rand_mm)
    h, w = karte.shape[:2]
    if x0 < 0 or y0 < 0 or x1 > w or y1 > h:
        raise ValueError(f"Bereich {bereich.name} liegt außerhalb der geradegezogenen Karte")
    return karte[y0:y1, x0:x1].copy()
