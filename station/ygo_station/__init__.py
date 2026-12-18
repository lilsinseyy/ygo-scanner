"""Scan-Station für den YGO Scanner (Raspberry Pi 5 + Camera Module 3).

Pro Kartenseite nimmt die Station mehrere Fotos unter verschiedenem Licht auf, findet die Karte,
zieht sie gerade und schneidet Ecken und Kanten in voller Auflösung aus – Trainingsdaten für die
Zustandserkennung (Whitening, später Kratzer und Dellen).

Module:
  einstellungen  Einstellungen (station.toml) mit geprüften Standardwerten
  geometrie      Karte im Foto finden (subpixelgenau) und geradeziehen
  ausschnitte    Ecken und Kanten in Kartenkoordinaten (mm) festlegen und ausschneiden
  pruefung       Qualitätsprüfung: Lage, Seitenverhältnis, Schärfe, Belichtung, Bewegung
  verarbeitung   alles zusammen: Fotos → Ergebnis
  speicher       Scan-Ordner mit Fotos, Ausschnitten und scan.json schreiben
  kamera, licht  Hardware (picamera2, gpiozero) – werden nur auf dem Pi geladen
  aufnahme       Ablauf einer Aufnahme: Licht an, Foto, Licht aus – für jedes Licht
"""

# Yu-Gi-Oh!-Karten (TCG/OCG) sind 59 × 86 mm groß.
KARTE_BREITE_MM = 59.0
KARTE_HOEHE_MM = 86.0
SEITENVERHAELTNIS = KARTE_HOEHE_MM / KARTE_BREITE_MM

FORMAT_VERSION = 1
