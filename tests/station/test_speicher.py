"""Scan-Ordner: Dateien, scan.json, verlustfreie Ausschnitte, kein halber Scan bei Fehlern."""
import json
import os
from datetime import datetime, timedelta, timezone

import cv2
import numpy as np
import pytest
import synth
from conftest import GROESSE, PX_PRO_MM, fotopaar

from ygo_station import speicher
from ygo_station.speicher import jsonfaehig, laden, speichern
from ygo_station.verarbeitung import verarbeiten

ZEIT = datetime(2026, 12, 18, 15, 30, 5, tzinfo=timezone(timedelta(hours=1)))


@pytest.fixture
def scan(einstellungen, karte):
    fotos = fotopaar(synth.lage(GROESSE, PX_PRO_MM, drehung_grad=1.0), karte)
    return fotos, verarbeiten(fotos, einstellungen)


def test_scan_ordner(tmp_path, einstellungen, scan):
    fotos, ergebnis = scan
    pfad = speichern(ergebnis, fotos, einstellungen, "hinten", basis=str(tmp_path), zeit=ZEIT,
                     kamera={"oben": {"ExposureTime": np.int64(20000), "ColourGains": (2.0, 1.6)}})
    assert os.path.dirname(pfad) == str(tmp_path / "2026-12-18")
    assert os.path.basename(pfad).startswith("20261218-153005-hinten-")
    assert [n for n in os.listdir(tmp_path / "2026-12-18") if n.startswith(".")] == []

    daten = laden(pfad)
    assert daten["seite"] == "hinten" and daten["zeit"] == "2026-12-18T15:30:05+01:00"
    assert daten["karte"] == {"id": None, "name": None, "set_code": None}
    assert daten["kamera"]["oben"] == {"ExposureTime": 20000, "ColourGains": [2.0, 1.6]}
    assert daten["pruefung"]["ok"] is True
    assert daten["foto_groesse"] == list(GROESSE)
    assert np.allclose(daten["ecken_foto"], ergebnis.lage.ecken, atol=1e-3)
    assert len(daten["ausschnitte"]) == 8 and daten["markierungen"] == []

    erwartet = {"scan.json"} | {f"foto_{l}.jpg" for l in ("oben", "streif")} | {f"karte_{l}.jpg" for l in ("oben", "streif")}
    for a in daten["ausschnitte"]:
        erwartet |= set(a["dateien"].values())
    assert set(os.listdir(pfad)) == erwartet

    # Ausschnitte sind verlustfrei (PNG): Pixel für Pixel gleich
    for a in daten["ausschnitte"]:
        for licht, datei in a["dateien"].items():
            gelesen = cv2.imread(os.path.join(pfad, datei))
            assert np.array_equal(gelesen, ergebnis.ausschnitte[(a["name"], licht)])
            x0, y0, x1, y1 = a["pixel"]
            assert gelesen.shape[:2] == (y1 - y0, x1 - x0)
    # Gegenprobe: das JPEG-Originalfoto ist nicht bitgleich (verlustbehaftet), aber sehr nah dran
    foto = cv2.imread(os.path.join(pfad, "foto_oben.jpg"))
    assert foto.shape == fotos["oben"].shape
    assert not np.array_equal(foto, fotos["oben"])
    assert np.abs(foto.astype(int) - fotos["oben"]).mean() < 3


def test_karteninfo_wird_uebernommen(tmp_path, einstellungen, scan):
    fotos, ergebnis = scan
    pfad = speichern(ergebnis, fotos, einstellungen, "vorne", basis=str(tmp_path), zeit=ZEIT,
                     karte={"name": "Dunkler Magier", "set_code": "LOB-DE005"})
    assert laden(pfad)["karte"] == {"id": None, "name": "Dunkler Magier", "set_code": "LOB-DE005"}


def test_durchgefallener_scan_wird_nicht_gespeichert(tmp_path, einstellungen):
    leer = np.full((GROESSE[1], GROESSE[0], 3), 24, np.uint8)
    fotos = {"oben": leer, "streif": leer}
    with pytest.raises(ValueError, match="nicht bestanden"):
        speichern(verarbeiten(fotos, einstellungen), fotos, einstellungen, "vorne", basis=str(tmp_path))
    assert list(tmp_path.iterdir()) == []


def test_falsche_seite(tmp_path, einstellungen, scan):
    fotos, ergebnis = scan
    with pytest.raises(ValueError, match="seite"):
        speichern(ergebnis, fotos, einstellungen, "seitlich", basis=str(tmp_path))


def test_abbruch_hinterlaesst_keinen_halben_scan(tmp_path, einstellungen, scan, monkeypatch):
    fotos, ergebnis = scan
    echt = cv2.imwrite
    aufrufe = []

    def bricht_ab(pfad, bild, optionen=()):
        aufrufe.append(pfad)
        return False if len(aufrufe) == 5 else echt(pfad, bild, list(optionen))

    monkeypatch.setattr(speicher.cv2, "imwrite", bricht_ab)
    with pytest.raises(OSError, match="nicht gespeichert"):
        speichern(ergebnis, fotos, einstellungen, "vorne", basis=str(tmp_path), zeit=ZEIT)
    assert len(aufrufe) == 5
    assert os.listdir(tmp_path / "2026-12-18") == []


def test_laden_erkennt_fremde_und_neuere_dateien(tmp_path):
    (tmp_path / "scan.json").write_text(json.dumps({"format": "etwas anderes"}))
    with pytest.raises(ValueError, match="kein Scan"):
        laden(str(tmp_path))
    (tmp_path / "scan.json").write_text(json.dumps({"format": "ygo-station-scan", "version": 99}))
    with pytest.raises(ValueError, match="Version 99"):
        laden(str(tmp_path))


def test_jsonfaehig():
    werte = {"a": (1, 2), "b": np.float32(0.5), "c": np.array([[1, 2]]), 3: None, "d": object}
    ergebnis = jsonfaehig(werte)
    assert ergebnis["a"] == [1, 2] and ergebnis["b"] == 0.5 and ergebnis["c"] == [[1, 2]]
    assert ergebnis["3"] is None and isinstance(ergebnis["d"], str)
    json.dumps(ergebnis)
