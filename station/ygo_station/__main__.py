"""Befehle der Station.

  python3 -m ygo_station aufnehmen --seite vorne          Karte fotografieren, prüfen, speichern (nur auf dem Pi)
  python3 -m ygo_station verarbeiten --seite hinten --foto oben=a.jpg --foto streif=b.jpg
                                                          vorhandene Fotos verarbeiten (überall)
  python3 -m ygo_station licht oben --sekunden 5          ein Licht testen (nur auf dem Pi)

Gemeinsame Option: --einstellungen station.toml (sonst Standardwerte).
Rückgabewert: 0 gespeichert, 2 Prüfung nicht bestanden, 1 sonstiger Fehler.
"""
from __future__ import annotations

import argparse
import sys
import time

import cv2

from .einstellungen import SEITEN, EinstellungsFehler, laden
from .speicher import speichern
from .verarbeitung import verarbeiten


def _bericht(ergebnis, pfad: str | None) -> int:
    p = ergebnis.pruefung
    for fehler in p.fehler:
        print(f"FEHLER: {fehler}")
    for warnung in p.warnungen:
        print(f"Warnung: {warnung}")
    if pfad:
        print(f"Gespeichert: {pfad}")
        return 0
    return 2


def _foto_argumente(werte: list[str]) -> dict[str, str]:
    paare = {}
    for wert in werte:
        name, gleich, pfad = wert.partition("=")
        if not gleich or not name or not pfad:
            raise EinstellungsFehler(f"--foto erwartet LICHT=DATEI, nicht „{wert}“")
        paare[name] = pfad
    return paare


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="ygo_station", description="Scan-Station für den YGO Scanner")
    parser.add_argument("--einstellungen", help="Pfad zu station.toml")
    befehle = parser.add_subparsers(dest="befehl", required=True)
    auf = befehle.add_parser("aufnehmen", help="Karte fotografieren, prüfen und speichern")
    auf.add_argument("--seite", choices=SEITEN, required=True)
    ver = befehle.add_parser("verarbeiten", help="vorhandene Fotos verarbeiten")
    ver.add_argument("--seite", choices=SEITEN, required=True)
    ver.add_argument("--foto", action="append", default=[], metavar="LICHT=DATEI", required=True)
    ver.add_argument("--ziel", help="Speicherordner (sonst aus den Einstellungen)")
    lic = befehle.add_parser("licht", help="ein Licht zum Testen einschalten")
    lic.add_argument("name")
    lic.add_argument("--sekunden", type=float, default=5.0)
    args = parser.parse_args(argv)

    try:
        e = laden(args.einstellungen)
        if args.befehl == "verarbeiten":
            dateien = _foto_argumente(args.foto)
            fotos = {}
            for name, pfad in dateien.items():
                e.licht(name)
                bild = cv2.imread(pfad, cv2.IMREAD_COLOR)
                if bild is None:
                    raise EinstellungsFehler(f"Foto nicht lesbar: {pfad}")
                fotos[name] = bild
            ergebnis = verarbeiten(fotos, e)
            pfad = speichern(ergebnis, fotos, e, args.seite, basis=args.ziel) if ergebnis.pruefung.ok else None
            return _bericht(ergebnis, pfad)

        from .licht import GpioLichter
        lichter = GpioLichter(e)
        try:
            if args.befehl == "licht":
                lichter.nur(e.licht(args.name).name)
                time.sleep(args.sekunden)
                return 0
            from .aufnahme import aufnehmen
            from .kamera import PiKamera
            kamera = PiKamera(e)
            try:
                fotos, metadaten = aufnehmen(kamera, lichter, e)
            finally:
                kamera.schliessen()
            ergebnis = verarbeiten(fotos, e)
            pfad = speichern(ergebnis, fotos, e, args.seite, kamera=metadaten) if ergebnis.pruefung.ok else None
            return _bericht(ergebnis, pfad)
        finally:
            lichter.schliessen()
    except (EinstellungsFehler, ValueError, OSError) as fehler:
        print(f"FEHLER: {fehler}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
