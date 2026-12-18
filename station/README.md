# Scan-Station (Raspberry Pi 5 + Camera Module 3)

Aufnahme-Software für Trainingsdaten der Zustandserkennung: Pro Kartenseite fotografiert die Station
unter jedem eingerichteten Licht (gleichmäßig von oben, Streiflicht von der Seite), findet die Karte,
zieht sie gerade und speichert Ecken und Kanten in voller Auflösung mit allen Metadaten.

Stand: **Schritt 1 – Aufnahme und Verarbeitung.** Die Verarbeitung ist mit synthetischen Fotos
getestet; Kamera und Licht-Steuerung sind gegen Attrappen getestet und laufen erst nach dem Aufbau
auf echter Hardware. Bedienung übers Handy und Import in die App folgen.

## Ablauf je Kartenseite

1. Karte an den Anschlag legen (Oberkante zeigt in die eingestellte Richtung, Standard: links).
2. Für jedes Licht: nur dieses Licht an → Foto mit fester Belichtung → nächstes Licht. Danach alle aus.
3. Karte im Foto des Geometrie-Lichts suchen (subpixelgenau), dieselbe Entzerrung für alle Fotos.
4. Prüfen: Karte samt Rand im Bild, Seitenverhältnis 86:59, nicht verrutscht, Belichtung, Schärfe.
5. Speichern – nur wenn die Prüfung bestanden ist.

Vorder- und Rückseite sind getrennte Scans (`--seite vorne` / `--seite hinten`). Whitening sieht man
auf der Rückseite oft am deutlichsten.

## Gespeicherte Daten

```
scans/2026-12-18/20261218-153005-hinten-3fa9c1/
  scan.json                  Metadaten (Format ygo-station-scan, Version 1)
  foto_oben.jpg              Originalfoto (JPEG 95 %, volle Farbauflösung)
  foto_streif.jpg
  karte_oben.jpg             geradegezogene Karte samt 2 mm Rand, 30 px/mm
  karte_streif.jpg
  ecke_oben_links_oben.png   Ecken (8 mm) und Kanten (4 mm tief), verlustfrei
  …                          8 Bereiche × Anzahl Lichter
```

Alle Bereiche stehen in Karten-Millimetern in `scan.json` (Ursprung: Ecke oben links, x nach rechts,
y nach unten). So lassen sich Markierungen später auf jedes Foto derselben Karte übertragen – auch
auf Handyfotos. Die vier Ecken und vier Kanten decken den Kartenrand lückenlos ab.

**Platz (Schätzung, noch nicht gemessen):** rund 20 MB pro Kartenseite mit zwei Lichtern – bei
7000 Karten × 2 Seiten um die 250 GB. Nachgemessen wird mit den ersten echten Scans; wird es zu viel,
können die Originalfotos entfallen (Ausschnitte und geradegezogene Karte reichen fürs Training).
Eine USB-SSD am Pi einplanen.

## Hardware

| Teil | Hinweis |
|---|---|
| Raspberry Pi 5 (4 GB) | vorhanden; mit dem offiziellen 27-W-Netzteil |
| Camera Module 3, **Standard** (nicht Wide, nicht NoIR) | 4608 × 2592 px, Fokus ab 10 cm, 66° × 41°. Bei ~10–11 cm Abstand: Bildfeld ≈ 130 × 75 mm, Karte quer ≈ 35 px/mm. Wide müsste auf 5 cm heran (kein Platz fürs Streiflicht, stärkere Verzeichnung). |
| Kamerakabel Standard–Mini | Der Pi 5 hat die kleine 22-polige Kamerabuchse |
| Licht von oben | zwei LED-Streifen oder -Leisten links und rechts der Kamera, schräg nach unten, mit Diffusor (Milchglas/-folie) – gleichmäßig, ohne Spiegelung direkt in die Kamera. Neutralweiß, hoher Farbwiedergabewert (CRI ≥ 90) |
| Streiflicht | LED-Leiste auf Kartenhöhe an einer Seite, sehr flacher Winkel (5–15°). Später gern eine zweite von der Gegenseite – jedes Licht ist ein eigener Kanal |
| Schalter je Licht | Logic-Level-MOSFET-Modul (schaltet bei 3,3 V voll durch) – der GPIO liefert nur das Signal, die LEDs ihr eigenes Netzteil (Masse mit dem Pi verbinden) |
| Halterung | starr, Kamera senkrecht über der Karte; Abstand einstellbar. Anschlag (L-Winkel) für die Karte. Lichtdicht nach außen (Raumlicht verfälscht die Fotos) |
| Untergrund | matt und dunkel (schwarzer Filz/Samt) – helle, abgestoßene Kanten heben sich ab |
| Optional: Durchlicht | flache LED-Leuchtplatte als Untergrund, als drittes Licht. Gibt einen perfekten Schattenriss jeder Karte – auch Xyz-Karten (schwarzer Rahmen) auf dunklem Grund, die die Station sonst evtl. nicht findet. Dann `geometrie_licht = "durchlicht"` |
| USB-SSD | für die Scans |

Bildschirm am Pi: **nicht nötig** – bedient wird über das Handy im WLAN (kommt im nächsten Schritt).

## Einrichtung auf dem Pi

1. Raspberry Pi OS (64 Bit) mit dem Raspberry Pi Imager aufspielen; dabei WLAN, Benutzer und SSH eintragen.
2. Pakete (Kamera-Bibliothek und GPIO sind bei Raspberry Pi OS dabei, OpenCV kommt dazu):
   ```
   sudo apt install python3-picamera2 python3-opencv python3-gpiozero
   ```
3. Repository holen und Einstellungen anlegen:
   ```
   git clone https://github.com/lilsinseyy/ygo-scanner
   cd ygo-scanner/station
   cp station.beispiel.toml station.toml
   ```
4. Lichter testen: `python3 -m ygo_station --einstellungen station.toml licht oben --sekunden 5`
5. Karte scannen: `python3 -m ygo_station --einstellungen station.toml aufnehmen --seite vorne`

Vorhandene Fotos (z. B. Probefotos) lassen sich auf jedem Rechner verarbeiten:
```
python3 -m ygo_station verarbeiten --seite vorne --foto oben=a.jpg --foto streif=b.jpg
```
Rückgabewert: 0 gespeichert, 2 Prüfung nicht bestanden (Gründe werden ausgegeben), 1 sonstiger Fehler.

## Nach dem Aufbau einzustellen

- `fokus_dioptrien` = 1 / Abstand Kamera–Karte in Metern (11 cm → 9,1)
- Belichtung je Licht (`belichtung_us`), sodass die Prüfung weder „überbelichtet“ noch „zu dunkel“ meldet
- `farbverstaerkung` (Weißabgleich) einmal für die LEDs festlegen
- `schaerfe_min` aus den gemessenen Schärfewerten in `scan.json` ableiten (bis dahin wird nur gemessen)
- Die Standard-Linse verzeichnet wenig, aber messbar – eine Kalibrierung mit Schachbrettmuster kann
  später dazukommen, falls die Kanten im Ergebnis sichtbar gebogen sind

## Tests

`pytest tests/station` – synthetische Fotos mit bekannter Kartenlage (Drehung, Perspektive, Rauschen,
Durchlicht). Gemessen: Ecken auf unter 0,1 px genau (Testgrenze; auf echten Fotos wird es durch
Linse und Schärfe ungenauer). Kamera und GPIO laufen dabei gegen Attrappen.

## Aufbau des Codes

```
ygo_station/
  einstellungen.py   Standardwerte + station.toml, Prüfung mit verständlichen Fehlern
  geometrie.py       Karte finden (grob + subpixelgenau), Oberkante bestimmen, geradeziehen
  ausschnitte.py     Ecken/Kanten in Karten-mm, Ausschneiden
  pruefung.py        Qualitätsprüfung
  verarbeitung.py    Fotos → Ergebnis
  speicher.py        Scan-Ordner + scan.json (atomar geschrieben)
  kamera.py          Camera Module 3 über picamera2 (nur auf dem Pi)
  licht.py           Lichter über gpiozero (nur auf dem Pi)
  aufnahme.py        Ablauf: Licht an → Foto → … → alle aus
  __main__.py        Befehle aufnehmen / verarbeiten / licht
```
