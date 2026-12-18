"""Scan-Ordner schreiben: Originalfotos, geradegezogene Karten, Ausschnitte und scan.json.

Aufbau:  <speicher_ordner>/<JJJJ-MM-TT>/<scan-id>/
           scan.json                     alle Metadaten (Format: ygo-station-scan, Version 1)
           foto_<licht>.jpg              Originalfoto der Kamera
           karte_<licht>.jpg             geradegezogene Karte samt Rand
           <bereich>_<licht>.png         Ecken und Kanten, verlustfrei

Ein Scan wird erst in einen versteckten Ordner geschrieben und dann in einem Schritt umbenannt –
bricht etwas ab (Strom weg, Speicher voll), bleibt kein halber Scan liegen.
"""
from __future__ import annotations

import json
import os
import shutil
import uuid
from datetime import datetime

import cv2
import numpy as np

from . import FORMAT_VERSION
from .einstellungen import SEITEN, Einstellungen
from .ausschnitte import pixelbereich
from .verarbeitung import Ergebnis

FORMAT = "ygo-station-scan"


def _jpeg_optionen(qualitaet: int) -> list[int]:
    optionen = [cv2.IMWRITE_JPEG_QUALITY, qualitaet]
    # volle Farbauflösung (4:4:4) – feine farbige Ränder sollen nicht verwaschen
    if hasattr(cv2, "IMWRITE_JPEG_SAMPLING_FACTOR") and hasattr(cv2, "IMWRITE_JPEG_SAMPLING_FACTOR_444"):
        optionen += [cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]
    return optionen


def _schreiben(pfad: str, bild: np.ndarray, optionen: list[int] | None = None) -> None:
    if not cv2.imwrite(pfad, bild, optionen or []):
        raise OSError(f"Bild konnte nicht gespeichert werden: {pfad}")


def jsonfaehig(wert):
    """Kamera-Metadaten u. Ä. in JSON-Werte umwandeln (Tupel, numpy-Zahlen, Arrays)."""
    if isinstance(wert, dict):
        return {str(k): jsonfaehig(v) for k, v in wert.items()}
    if isinstance(wert, (list, tuple)):
        return [jsonfaehig(v) for v in wert]
    if isinstance(wert, np.ndarray):
        return jsonfaehig(wert.tolist())
    if isinstance(wert, np.generic):
        return wert.item()
    if wert is None or isinstance(wert, (bool, int, float, str)):
        return wert
    return str(wert)


def neue_id(zeit: datetime, seite: str) -> str:
    return f"{zeit:%Y%m%d-%H%M%S}-{seite}-{uuid.uuid4().hex[:6]}"


def speichern(ergebnis: Ergebnis, fotos: dict[str, np.ndarray], e: Einstellungen, seite: str, *,
              basis: str | None = None, zeit: datetime | None = None, karte: dict | None = None,
              kamera: dict | None = None) -> str:
    """Schreibt einen geprüften Scan und gibt den Pfad des Scan-Ordners zurück."""
    if seite not in SEITEN:
        raise ValueError(f"seite muss eines von {SEITEN} sein, nicht „{seite}“")
    if not ergebnis.pruefung.ok or ergebnis.lage is None:
        raise ValueError("Scan hat die Prüfung nicht bestanden und wird nicht gespeichert: "
                         + "; ".join(ergebnis.pruefung.fehler))
    zeit = zeit or datetime.now().astimezone()
    scan_id = neue_id(zeit, seite)
    tagesordner = os.path.join(basis or e.speicher_ordner, f"{zeit:%Y-%m-%d}")
    os.makedirs(tagesordner, exist_ok=True)
    ziel = os.path.join(tagesordner, scan_id)
    tmp = os.path.join(tagesordner, f".tmp-{scan_id}")
    os.makedirs(tmp)
    try:
        jpeg = _jpeg_optionen(e.jpeg_qualitaet)
        dateien_fotos, dateien_karten = {}, {}
        for licht in e.licht_namen:
            dateien_fotos[licht] = f"foto_{licht}.jpg"
            _schreiben(os.path.join(tmp, dateien_fotos[licht]), fotos[licht], jpeg)
            dateien_karten[licht] = f"karte_{licht}.jpg"
            _schreiben(os.path.join(tmp, dateien_karten[licht]), ergebnis.karten[licht], jpeg)
        ausschnitte = []
        for bereich in ergebnis.bereiche:
            dateien = {}
            for licht in e.licht_namen:
                dateien[licht] = f"{bereich.name}_{licht}.png"
                _schreiben(os.path.join(tmp, dateien[licht]), ergebnis.ausschnitte[(bereich.name, licht)])
            ausschnitte.append({**bereich.als_dict(),
                                "pixel": list(pixelbereich(bereich, e.px_pro_mm, e.rand_mm)),
                                "dateien": dateien})
        h, w = next(iter(fotos.values())).shape[:2]
        daten = {
            "format": FORMAT,
            "version": FORMAT_VERSION,
            "id": scan_id,
            "zeit": zeit.isoformat(timespec="seconds"),
            "seite": seite,
            "karte": {"id": None, "name": None, "set_code": None, **(karte or {})},
            "lichter": [{"name": l.name, "belichtung_us": l.belichtung_us, "verstaerkung": l.verstaerkung}
                        for l in e.lichter],
            "geometrie_licht": e.geometrie_licht,
            "oben_im_bild": e.oben_im_bild,
            "foto_groesse": [w, h],
            "px_pro_mm": e.px_pro_mm,
            "rand_mm": e.rand_mm,
            "ecke_mm": e.ecke_mm,
            "kante_mm": e.kante_mm,
            "ecken_foto": [[round(float(x), 3), round(float(y), 3)] for x, y in ergebnis.lage.ecken],
            "karte_hell": ergebnis.lage.karte_hell,
            "kamera": jsonfaehig(kamera or {}),
            "pruefung": jsonfaehig(ergebnis.pruefung.als_dict()),
            "dateien": {"fotos": dateien_fotos, "karten": dateien_karten},
            "ausschnitte": ausschnitte,
            "markierungen": [],
        }
        with open(os.path.join(tmp, "scan.json"), "w", encoding="utf-8") as f:
            json.dump(daten, f, ensure_ascii=False, indent=2)
        os.rename(tmp, ziel)
    except BaseException:
        shutil.rmtree(tmp, ignore_errors=True)
        raise
    return ziel


def laden(scan_ordner: str) -> dict:
    with open(os.path.join(scan_ordner, "scan.json"), encoding="utf-8") as f:
        daten = json.load(f)
    if daten.get("format") != FORMAT:
        raise ValueError(f"{scan_ordner}: kein Scan der Station")
    if daten.get("version") != FORMAT_VERSION:
        raise ValueError(f"{scan_ordner}: Format-Version {daten.get('version')} wird nicht unterstützt")
    return daten
