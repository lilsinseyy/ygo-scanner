"""Synthetische Station-Fotos mit bekannter Kartenlage.

Die Karte wird in Karten-mm gezeichnet (Rahmen, Namensleiste oben, Bild, Textfeld, abgerundete
Ecken) und mit einer bekannten Homographie ins Foto gesetzt – doppelt so groß gerendert und dann
flächengemittelt verkleinert, damit die Kanten wie bei einer echten Kamera weich sind.
Die „wahren“ Ecken sind die gedachten spitzen Ecken der Karte.
"""
from __future__ import annotations

import math

import cv2
import numpy as np

B, H = 59.0, 86.0
TEXTUR_PX_MM = 24

RAHMEN = (40, 120, 200)        # BGR, orange wie eine Effektmonster-Karte
NAMENSLEISTE = (30, 30, 200)   # rot – markiert die Oberkante
TEXTFELD = (215, 228, 232)


def textur(flecken: list[tuple[float, float, float]] = (), dunkel: bool = False, punkt=None):
    """Karte als BGR-Bild und Deckkraft (0–1) bei TEXTUR_PX_MM px/mm.
    flecken: weiße Flecken (x_mm, y_mm, radius_mm) – künstliches Whitening.
    punkt: (x_mm, y_mm) – kleiner schwarzer Messpunkt.
    dunkel: einfarbig dunkle Karte (Schattenriss im Durchlicht)."""
    s = TEXTUR_PX_MM
    w, h = round(B * s), round(H * s)
    rng = np.random.default_rng(7)
    if dunkel:
        bild = np.full((h, w, 3), 22, np.uint8)
    else:
        bild = np.empty((h, w, 3), np.uint8)
        bild[:] = RAHMEN

        def rechteck(x0, y0, x1, y1, farbe):
            cv2.rectangle(bild, (round(x0 * s), round(y0 * s)), (round(x1 * s), round(y1 * s)), farbe, -1)

        rechteck(4, 4, 55, 10, NAMENSLEISTE)
        kunst = cv2.GaussianBlur(rng.integers(0, 255, (round(44 * s / 8), round(44 * s / 8), 3), dtype=np.uint8),
                                 (0, 0), 1.5)
        kunst = cv2.resize(kunst, (round(44 * s), round(44 * s)), interpolation=cv2.INTER_CUBIC)
        y0, x0 = round(14 * s), round(7.5 * s)
        bild[y0:y0 + kunst.shape[0], x0:x0 + kunst.shape[1]] = kunst
        rechteck(5, 62, 54, 82, TEXTFELD)
        for zeile in range(6):
            yy = 64 + zeile * 2.8
            rechteck(7, yy, 50 - (zeile % 3) * 6, yy + 1.0, (60, 60, 60))
    def kreis(x_mm, y_mm, r_mm, farbe):
        # subpixelgenau (4 Nachkommabits); Pixelmitte i liegt bei (i + 0.5) / s mm
        f = 16
        cv2.circle(bild, (round((x_mm * s - 0.5) * f), round((y_mm * s - 0.5) * f)), max(f, round(r_mm * s * f)),
                   farbe, -1, cv2.LINE_AA, shift=4)

    for x, y, r in flecken:
        kreis(x, y, r, (255, 255, 255))
    if punkt is not None:
        kreis(punkt[0], punkt[1], 0.6, (0, 0, 0))
    # abgerundete Ecken (Radius 2 mm), weich gezeichnet
    deck = np.zeros((h * 4, w * 4), np.uint8)
    r = round(2.0 * s * 4)
    cv2.rectangle(deck, (r, 0), (w * 4 - 1 - r, h * 4 - 1), 255, -1)
    cv2.rectangle(deck, (0, r), (w * 4 - 1, h * 4 - 1 - r), 255, -1)
    for cx, cy in ((r, r), (w * 4 - 1 - r, r), (w * 4 - 1 - r, h * 4 - 1 - r), (r, h * 4 - 1 - r)):
        cv2.circle(deck, (cx, cy), r, 255, -1)
    deck = cv2.resize(deck, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    return bild, deck


def lage(groesse=(2304, 1296), px_pro_mm=14.0, oben="links", drehung_grad=0.0, perspektive=0.0,
         verschiebung=(0.0, 0.0), streckung=1.0) -> np.ndarray:
    """Homographie Karten-mm → Fotopixel. oben: wohin die Kartenoberkante im Bild zeigt.
    perspektive: Verkippung (Anteil der Kartenbreite, um den eine Seite kürzer wirkt).
    streckung: Karte in Längsrichtung gestreckt (für Seitenverhältnis-Fehler)."""
    basis = {"oben": 0.0, "links": 90.0, "unten": 180.0, "rechts": 270.0}[oben]
    a = math.radians(basis + drehung_grad)
    rot = np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]])
    mitte = np.array([groesse[0] / 2 + verschiebung[0], groesse[1] / 2 + verschiebung[1]])
    ecken_mm = np.array([[0, 0], [B, 0], [B, H], [0, H]], float)
    rel = (ecken_mm - [B / 2, H / 2]) * px_pro_mm
    rel[:, 1] *= streckung
    # Verkippung: Oberkante der Karte etwas kürzer als die Unterkante
    rel[:2, 0] *= 1 - perspektive
    ziel = mitte + rel @ rot.T
    return cv2.getPerspectiveTransform(ecken_mm.astype(np.float32), ziel.astype(np.float32)).astype(np.float64)


def wahre_ecken(matrix: np.ndarray) -> np.ndarray:
    p = np.array([[0, 0], [B, 0], [B, H], [0, H]], float).reshape(-1, 1, 2)
    return cv2.perspectiveTransform(p, matrix).reshape(-1, 2)


def foto(matrix: np.ndarray, groesse=(2304, 1296), karte=None, hintergrund=24, helligkeit=1.0,
         rauschen=2.0, unschaerfe=0.0, verlauf=0.0, seed=1) -> np.ndarray:
    """Foto der Karte. helligkeit: Faktor fürs Licht; verlauf: Helligkeitsverlauf von links nach rechts
    (Streiflicht); hintergrund: Grauwert des Untergrunds."""
    bild_tex, deck = karte if karte is not None else textur()
    s = TEXTUR_PX_MM
    w, h = groesse
    tex_zu_mm = np.array([[1 / s, 0, 0.5 / s], [0, 1 / s, 0.5 / s], [0, 0, 1]])
    # doppelt groß rendern: Foto-Pixel x  ↔  großes Bild 2x + 0.5
    gross = np.array([[2, 0, 0.5], [0, 2, 0.5], [0, 0, 1]])
    m = gross @ matrix @ tex_zu_mm
    # Rand wiederholen: sonst mischt die Interpolation am Texturrand Schwarz in die Kartenfarbe
    # und die Kante wirkt nach innen verschoben (die Kantenlage bestimmt allein die Deckkraft)
    farbe = cv2.warpPerspective(bild_tex, m, (2 * w, 2 * h), flags=cv2.INTER_LINEAR,
                                borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    alpha = cv2.warpPerspective(deck, m, (2 * w, 2 * h), flags=cv2.INTER_LINEAR)[..., None]
    grund = np.full_like(farbe, float(hintergrund))
    gemischt = farbe * alpha + grund * (1 - alpha)
    gemischt = cv2.resize(gemischt, (w, h), interpolation=cv2.INTER_AREA)
    if verlauf:
        gemischt *= np.linspace(1 - verlauf, 1, w, dtype=np.float32)[None, :, None]
    gemischt *= helligkeit
    if unschaerfe:
        gemischt = cv2.GaussianBlur(gemischt, (0, 0), unschaerfe)
    rng = np.random.default_rng(seed)
    gemischt += rng.normal(0, rauschen, gemischt.shape).astype(np.float32)
    return np.clip(gemischt + 0.5, 0, 255).astype(np.uint8)
