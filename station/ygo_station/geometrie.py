"""Karte im Foto finden und geradeziehen.

1. Grob: verkleinertes Bild, Otsu-Schwelle, größte kartenförmige Fläche. Beide Richtungen werden
   versucht – helle Karte auf dunklem Grund und dunkle Karte vor hellem Grund (Durchlicht).
2. Fein: an jeder Seite viele Helligkeitsprofile quer zur Kante in voller Auflösung, Kante mit
   Subpixel-Genauigkeit, robuste Gerade. Die abgerundeten Ecken bleiben außen vor; die Ecken der
   Karte sind die Schnittpunkte der Geraden („gedachte spitze Ecken“).
3. Geradeziehen: Perspektiv-Entzerrung auf festen Maßstab (px/mm) mit Rand um die Karte.

Koordinaten: Bildpixel mit Pixelmitte auf ganzen Zahlen (wie OpenCV). Karten-mm: Ursprung in der
gedachten Ecke oben links der Karte, x nach rechts (0–59), y nach unten (0–86).
"""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from . import KARTE_BREITE_MM, KARTE_HOEHE_MM, SEITENVERHAELTNIS

GROB_MAX_SEITE = 1000


class KarteNichtGefunden(Exception):
    pass


@dataclass(frozen=True)
class Kartenlage:
    """Die vier Kartenecken im Foto, in Karten-Reihenfolge: oben links, oben rechts, unten rechts, unten links."""
    ecken: np.ndarray           # (4, 2) float64, Bildpixel
    karte_hell: bool            # True: Karte heller als der Hintergrund

    @property
    def seitenlaengen(self) -> np.ndarray:
        return np.linalg.norm(np.roll(self.ecken, -1, axis=0) - self.ecken, axis=1)

    @property
    def seitenverhaeltnis(self) -> float:
        s = self.seitenlaengen
        return float((s[1] + s[3]) / (s[0] + s[2]))

    @property
    def px_pro_mm(self) -> float:
        """Auflösung im Foto (Mittel über alle vier Seiten)."""
        s = self.seitenlaengen
        return float((s[0] + s[2]) / (2 * KARTE_BREITE_MM) + (s[1] + s[3]) / (2 * KARTE_HOEHE_MM)) / 2


def graustufen(bild: np.ndarray) -> np.ndarray:
    return bild if bild.ndim == 2 else cv2.cvtColor(bild, cv2.COLOR_BGR2GRAY)


def _im_uhrzeigersinn(punkte: np.ndarray) -> np.ndarray:
    """Sortiert vier Punkte im Uhrzeigersinn (y zeigt nach unten), beginnend oben links."""
    mitte = punkte.mean(axis=0)
    winkel = np.arctan2(punkte[:, 1] - mitte[1], punkte[:, 0] - mitte[0])
    p = punkte[np.argsort(winkel)]
    start = int(np.argmin(p.sum(axis=1)))
    return np.roll(p, -start, axis=0)


def grob_finden(grau: np.ndarray) -> tuple[np.ndarray, bool]:
    """Ungefähre Ecken (Uhrzeigersinn, Bildkoordinaten) und ob die Karte heller ist als der Grund."""
    h, w = grau.shape
    skala = min(1.0, GROB_MAX_SEITE / max(h, w))
    klein = cv2.resize(grau, (round(w * skala), round(h * skala)), interpolation=cv2.INTER_AREA) if skala < 1 else grau
    klein = cv2.GaussianBlur(klein, (5, 5), 0)
    _, binaer = cv2.threshold(klein, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    kh, kw = klein.shape
    kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    beste = None
    gruende = []
    for karte_hell in (True, False):
        maske = binaer if karte_hell else cv2.bitwise_not(binaer)
        maske = cv2.morphologyEx(maske, cv2.MORPH_OPEN, kern)
        maske = cv2.morphologyEx(maske, cv2.MORPH_CLOSE, kern)
        konturen, _ = cv2.findContours(maske, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        for k in konturen:
            flaeche = cv2.contourArea(k)
            if flaeche < 0.03 * kh * kw:
                continue
            x, y, bw, bh = cv2.boundingRect(k)
            if x <= 1 or y <= 1 or x + bw >= kw - 1 or y + bh >= kh - 1:
                gruende.append("Karte berührt den Bildrand")
                continue
            rechteck = cv2.minAreaRect(k)
            rw, rh = rechteck[1]
            if min(rw, rh) <= 0:
                continue
            verhaeltnis = max(rw, rh) / min(rw, rh)
            fuellung = flaeche / (rw * rh)
            if abs(verhaeltnis / SEITENVERHAELTNIS - 1) > 0.08:
                gruende.append(f"Seitenverhältnis {verhaeltnis:.2f} statt {SEITENVERHAELTNIS:.2f}")
                continue
            if fuellung < 0.9:
                gruende.append("Fläche nicht rechteckig")
                continue
            if beste is None or flaeche > beste[0]:
                beste = (flaeche, cv2.boxPoints(rechteck), karte_hell)
    if beste is None:
        grund = "; ".join(sorted(set(gruende))) or "keine kartengroße Fläche"
        raise KarteNichtGefunden(f"Keine Karte gefunden ({grund})")
    _, ecken, karte_hell = beste
    # Pixelmitten: klein i  ↔  groß (i + 0.5) / skala - 0.5
    ecken = (ecken.astype(np.float64) + 0.5) / skala - 0.5
    return _im_uhrzeigersinn(ecken), karte_hell


def _gerade_schnitt(a: tuple[np.ndarray, np.ndarray], b: tuple[np.ndarray, np.ndarray]) -> np.ndarray:
    (p, d), (q, e) = a, b
    matrix = np.array([[d[0], -e[0]], [d[1], -e[1]]])
    if abs(np.linalg.det(matrix)) < 1e-9:
        raise KarteNichtGefunden("Kanten sind parallel")
    t = np.linalg.solve(matrix, q - p)[0]
    return p + t * d


def _kante_messen(grau_f: np.ndarray, a: np.ndarray, b: np.ndarray, aussen: np.ndarray, radius: float,
                  karte_hell: bool, proben: int = 240) -> tuple[np.ndarray, np.ndarray]:
    """Misst eine Kartenseite zwischen den ungefähren Ecken a und b. Liefert Gerade (Punkt, Richtung)."""
    laenge = float(np.linalg.norm(b - a))
    richtung = (b - a) / laenge
    t = np.linspace(0.15, 0.85, proben) * laenge          # abgerundete Ecken auslassen
    # Abtastung in ganzen Pixeln: feiner abgetastet wäre die Steigung zwischen zwei Pixelmitten
    # (lineare Interpolation) konstant – argmax nähme dann immer den innersten Punkt (Versatz ≈ ½ px).
    schritt = 1.0
    s = np.arange(-round(radius), round(radius) + 1, dtype=np.float64)
    basis = a[None, :] + t[:, None] * richtung[None, :]
    punkte = basis[:, None, :] + s[None, :, None] * aussen[None, None, :]
    map_x = punkte[..., 0].astype(np.float32)
    map_y = punkte[..., 1].astype(np.float32)
    profile = cv2.remap(grau_f, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    steigung = np.gradient(profile, schritt, axis=1)
    # Von innen (Karte) nach außen (Grund): helle Karte → Helligkeit fällt
    staerke = -steigung if karte_hell else steigung
    k = np.argmax(staerke, axis=1)
    zeilen = np.arange(len(k))
    gut = (k > 0) & (k < len(s) - 1) & (staerke[zeilen, k] > 4.0)
    if gut.sum() < proben * 0.4:
        raise KarteNichtGefunden("Kartenkante nicht deutlich genug")
    zeilen, k = zeilen[gut], k[gut]
    y0, y1, y2 = staerke[zeilen, k - 1], staerke[zeilen, k], staerke[zeilen, k + 1]
    # Spitze der Steigung: Parabel durch die Logarithmen (exakt für eine gaußförmige Kante),
    # wo ein Nachbar nicht positiv ist, durch die Werte selbst
    positiv = (y0 > 0) & (y2 > 0)
    l0, l1, l2 = (np.log(np.where(positiv, v, 1.0)) for v in (y0, y1, y2))
    y0, y1, y2 = np.where(positiv, l0, y0), np.where(positiv, l1, y1), np.where(positiv, l2, y2)
    nenner = y0 - 2 * y1 + y2
    versatz = np.where(np.abs(nenner) > 1e-9, np.clip((y0 - y2) / (2 * nenner + 1e-12), -0.5, 0.5), 0.0)
    abstand = s[k] + versatz * schritt
    kantenpunkte = basis[zeilen] + abstand[:, None] * aussen[None, :]

    def anpassen(p):
        vx, vy, x0, y0_ = cv2.fitLine(p.astype(np.float32), cv2.DIST_HUBER, 0, 0.01, 0.01).ravel()
        return np.array([x0, y0_], dtype=np.float64), np.array([vx, vy], dtype=np.float64)

    punkt, d = anpassen(kantenpunkte)
    normale = np.array([-d[1], d[0]])
    rest = np.abs((kantenpunkte - punkt) @ normale)
    grenze = max(0.75, 3.0 * 1.4826 * float(np.median(rest)))
    behalten = rest <= grenze
    if behalten.sum() >= proben * 0.3:
        punkt, d = anpassen(kantenpunkte[behalten])
    return punkt, d


def fein_messen(grau: np.ndarray, grob: np.ndarray, karte_hell: bool, radius: float) -> np.ndarray:
    """Verfeinert vier Ecken (Uhrzeigersinn) über Geraden an den vier Seiten."""
    grau_f = cv2.GaussianBlur(grau.astype(np.float32), (0, 0), 1.0)
    mitte = grob.mean(axis=0)
    geraden = []
    for i in range(4):
        a, b = grob[i], grob[(i + 1) % 4]
        richtung = (b - a) / np.linalg.norm(b - a)
        aussen = np.array([richtung[1], -richtung[0]])
        if np.dot((a + b) / 2 - mitte, aussen) < 0:
            aussen = -aussen
        geraden.append(_kante_messen(grau_f, a, b, aussen, radius, karte_hell))
    return np.array([_gerade_schnitt(geraden[i - 1], geraden[i]) for i in range(4)])


def _nach_kartenoben(ecken_uz: np.ndarray, oben_im_bild: str) -> np.ndarray:
    """Dreht die Ecken (Uhrzeigersinn) so, dass ecken[0]→ecken[1] die Oberkante der Karte ist.

    Die Kamera schaut von oben auf die Karte, das Bild ist nicht gespiegelt: Uhrzeigersinn im Bild ist
    auch Uhrzeigersinn auf der Karte (oben links → oben rechts → unten rechts → unten links)."""
    seiten = np.linalg.norm(np.roll(ecken_uz, -1, axis=0) - ecken_uz, axis=1)
    kurz = [0, 2] if seiten[0] + seiten[2] <= seiten[1] + seiten[3] else [1, 3]
    mitten = {i: (ecken_uz[i] + ecken_uz[(i + 1) % 4]) / 2 for i in kurz}
    wert = {"links": lambda m: m[0], "rechts": lambda m: -m[0], "oben": lambda m: m[1], "unten": lambda m: -m[1]}
    oben = min(kurz, key=lambda i: wert[oben_im_bild](mitten[i]))
    return np.roll(ecken_uz, -oben, axis=0)


def karte_finden(bild: np.ndarray, oben_im_bild: str = "links") -> Kartenlage:
    grau = graustufen(bild)
    grob, karte_hell = grob_finden(grau)
    skala = max(grau.shape) / GROB_MAX_SEITE
    # erster Durchgang großzügig (Rundungsfehler der Grobsuche), zweiter eng um die gemessene Kante
    ecken = fein_messen(grau, grob, karte_hell, radius=max(8.0, 4.0 * skala + 6.0))
    ecken = fein_messen(grau, ecken, karte_hell, radius=6.0)
    return Kartenlage(ecken=_nach_kartenoben(ecken, oben_im_bild), karte_hell=karte_hell)


def ziel_ecken(px_pro_mm: float, rand_mm: float) -> np.ndarray:
    b, h = KARTE_BREITE_MM, KARTE_HOEHE_MM
    return (np.array([[0, 0], [b, 0], [b, h], [0, h]], dtype=np.float64) + rand_mm) * px_pro_mm


def entzerrung(lage: Kartenlage, px_pro_mm: float, rand_mm: float) -> tuple[np.ndarray, tuple[int, int]]:
    """Homographie Foto → geradegezogene Karte und Bildgröße (Breite, Höhe)."""
    ziel = ziel_ecken(px_pro_mm, rand_mm)
    matrix = cv2.getPerspectiveTransform(lage.ecken.astype(np.float32), ziel.astype(np.float32))
    groesse = (round((KARTE_BREITE_MM + 2 * rand_mm) * px_pro_mm), round((KARTE_HOEHE_MM + 2 * rand_mm) * px_pro_mm))
    return matrix.astype(np.float64), groesse


def geradeziehen(bild: np.ndarray, lage: Kartenlage, px_pro_mm: float, rand_mm: float) -> np.ndarray:
    matrix, groesse = entzerrung(lage, px_pro_mm, rand_mm)
    return cv2.warpPerspective(bild, matrix, groesse, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def mm_zu_bild(lage: Kartenlage, punkte_mm: np.ndarray) -> np.ndarray:
    """Karten-mm → Fotopixel (für Markierungen, die im Originalfoto gezeigt werden)."""
    matrix = cv2.getPerspectiveTransform(ziel_ecken(1.0, 0.0).astype(np.float32), lage.ecken.astype(np.float32))
    p = cv2.perspectiveTransform(np.asarray(punkte_mm, dtype=np.float64).reshape(-1, 1, 2), matrix)
    return p.reshape(-1, 2)
