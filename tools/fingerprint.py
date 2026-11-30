"""Bild-Fingerabdruck für Kartenbilder (Artwork).

WICHTIG: Muss exakt dem Algorithmus in app.js (artFingerprint) entsprechen.
Änderungen hier immer auch dort machen und FP_VERSION erhöhen.

Fingerabdruck = pHash mit 99 Bits (Graustufen, DCT 10×10 aus 32×32, in 16 Bytes)
+ 4×4-Farbraster (normalisiert). Getestet: guter Kompromiss aus Unterscheidbarkeit
und Robustheit gegen Verschiebung/Spiegelung (die App sucht zusätzlich versetzt).
"""

import math

import numpy as np

FP_VERSION = 2
INSET = 0.06      # Rand, der weggeschnitten wird (Rahmen, ungenauer Zuschnitt)
GRID = 32         # Verkleinerung vor der DCT
FREQ = 10         # genutzte DCT-Frequenzen je Richtung → 10×10 = 100 (99 genutzte) Bits
PHASH_BYTES = 16  # 100 Bits, aufgerundet auf 4 × 32 Bit
COLOR_GRID = 4    # Farbraster 4×4

# Kosinus-Tabelle für DCT-II: COS[u][x] = cos((2x+1)·u·π / (2·GRID))
COS = np.array([[math.cos((2 * x + 1) * u * math.pi / (2 * GRID)) for x in range(GRID)] for u in range(FREQ)])


def _area_resize(arr, size):
    """Mittelwert über Blöcke – identisch zur JS-Version (feste Blockgrenzen)."""
    h, w = arr.shape[:2]
    out = np.zeros((size, size) + arr.shape[2:], dtype=np.float64)
    for i in range(size):
        y0 = (i * h) // size
        y1 = max(y0 + 1, ((i + 1) * h) // size)
        for j in range(size):
            x0 = (j * w) // size
            x1 = max(x0 + 1, ((j + 1) * w) // size)
            out[i, j] = arr[y0:y1, x0:x1].mean(axis=(0, 1))
    return out


def fingerprint(img):
    """img: PIL.Image (nur das Artwork). Gibt (phash_bytes[16], color_bytes[48]) zurück."""
    rgb = np.asarray(img.convert("RGB"), dtype=np.float64)
    h, w = rgb.shape[:2]
    dy, dx = int(h * INSET), int(w * INSET)
    rgb = rgb[dy:h - dy, dx:w - dx]

    gray = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    small = _area_resize(gray, GRID)

    # DCT-II, nur die FREQ×FREQ niedrigsten Frequenzen: D[v][u] = Σy Σx g[y][x]·COS[u][x]·COS[v][y]
    dct = COS @ small.T  # (u, y)
    dct = (COS @ dct.T)  # (v, u)
    coeffs = dct.flatten()  # Index k = v*FREQ + u
    median = float(np.median(coeffs[1:]))
    phash = bytearray(PHASH_BYTES)
    for k in range(1, FREQ * FREQ):
        if coeffs[k] > median:
            phash[k >> 3] |= 1 << (k & 7)

    grid = _area_resize(rgb, COLOR_GRID).reshape(-1, 3)  # 16 Zellen × RGB
    color = bytearray(COLOR_GRID * COLOR_GRID * 3)
    for c in range(3):
        values = grid[:, c]
        mean = values.mean()
        std = values.std()
        for cell in range(len(values)):
            z = 0.0 if std < 1e-6 else (values[cell] - mean) / std
            q = max(-127, min(127, math.floor(z * 40 + 0.5)))  # wie Math.round in JS
            color[cell * 3 + c] = q + 128
    return bytes(phash), bytes(color)
