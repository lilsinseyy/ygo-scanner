"""Aufnahme-Ablauf, Kamera und Lichter – mit Attrappen für picamera2, libcamera und gpiozero.

Das prüft die Steuerlogik (Reihenfolge, Licht aus bei Fehlern, nur passend belichtete Bilder),
nicht die echte Hardware – die wird nach dem Aufbau auf dem Pi getestet.
"""
import os
import subprocess
import sys
import types

import numpy as np
import pytest
import synth
from conftest import GROESSE, PX_PRO_MM, STATION, fotopaar

from ygo_station import kamera as kamera_modul
from ygo_station.__main__ import main
from ygo_station.aufnahme import aufnehmen
from ygo_station.kamera import KameraFehler, PiKamera, passt
from ygo_station.licht import GpioLichter


class AttrappenLichter:
    def __init__(self, protokoll):
        self.protokoll = protokoll

    def nur(self, name):
        self.protokoll.append(f"licht {name}")

    def alle_aus(self):
        self.protokoll.append("alle aus")


class AttrappenKamera:
    def __init__(self, protokoll, fehler_bei=None):
        self.protokoll, self.fehler_bei = protokoll, fehler_bei

    def aufnehmen(self, belichtung_us, verstaerkung):
        self.protokoll.append(f"foto {belichtung_us}")
        if belichtung_us == self.fehler_bei:
            raise KameraFehler("Testfehler")
        return np.zeros((4, 4, 3), np.uint8), {"ExposureTime": belichtung_us}


def test_ablauf_je_licht(einstellungen):
    protokoll, gewartet = [], []
    fotos, meta = aufnehmen(AttrappenKamera(protokoll), AttrappenLichter(protokoll), einstellungen,
                            warten=gewartet.append)
    assert protokoll == ["licht oben", "foto 20000", "licht streif", "foto 40000", "alle aus"]
    assert gewartet == [einstellungen.licht_wartezeit_s] * 2
    assert set(fotos) == {"oben", "streif"} and meta["streif"] == {"ExposureTime": 40000}


def test_licht_aus_auch_bei_kamerafehler(einstellungen):
    protokoll = []
    with pytest.raises(KameraFehler):
        aufnehmen(AttrappenKamera(protokoll, fehler_bei=40000), AttrappenLichter(protokoll), einstellungen,
                  warten=lambda s: None)
    assert protokoll[-1] == "alle aus"


def test_passt():
    assert passt({"ExposureTime": 19800, "AnalogueGain": 1.02}, 20000, 1.0)
    assert not passt({"ExposureTime": 10000, "AnalogueGain": 1.0}, 20000, 1.0)   # altes Bild
    assert not passt({"ExposureTime": 20000, "AnalogueGain": 2.0}, 20000, 1.0)
    assert not passt({}, 20000, 1.0)


class AttrappenAnfrage:
    def __init__(self, meta, log):
        self.meta, self.log = meta, log

    def get_metadata(self):
        return dict(self.meta)

    def make_array(self, name):
        self.log.append(f"array {name}")
        return np.full((2, 2, 3), self.meta["ExposureTime"] // 1000, np.uint8)

    def release(self):
        self.log.append("release")


class AttrappenSteuerung:
    def __init__(self, cam):
        self.cam = cam

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.cam.log.append(f"steuerung {self.ExposureTime} {self.AnalogueGain}")


class AttrappenPicamera2:
    def __init__(self):
        self.log, self.gesetzt, self.metas = [], {}, []
        self.controls = AttrappenSteuerung(self)

    def create_still_configuration(self, **kw):
        self.konfig_args = kw
        return {"still": kw}

    def configure(self, konfig):
        self.log.append("configure")

    def set_controls(self, werte):
        self.gesetzt.update(werte)

    def start(self):
        self.log.append("start")

    def capture_request(self, flush=False):
        self.log.append(f"capture flush={flush}")
        return AttrappenAnfrage(self.metas.pop(0), self.log)

    def stop(self):
        self.log.append("stop")

    def close(self):
        self.log.append("close")


@pytest.fixture
def picamera(monkeypatch):
    cam = AttrappenPicamera2()
    monkeypatch.setitem(sys.modules, "picamera2", types.SimpleNamespace(Picamera2=lambda: cam))
    enum = types.SimpleNamespace(Manual="MANUAL")
    monkeypatch.setitem(sys.modules, "libcamera", types.SimpleNamespace(controls=types.SimpleNamespace(AfModeEnum=enum)))
    return cam


def test_pikamera_feste_einstellungen(einstellungen, picamera):
    k = PiKamera(einstellungen)
    assert picamera.konfig_args["main"] == {"size": (4608, 2592), "format": "RGB888"}
    assert picamera.konfig_args["queue"] is False
    g = picamera.gesetzt
    assert g["AeEnable"] is False and g["AwbEnable"] is False and g["AfMode"] == "MANUAL"
    assert g["LensPosition"] == einstellungen.fokus_dioptrien and g["ColourGains"] == einstellungen.farbverstaerkung
    k.schliessen()
    assert picamera.log[-2:] == ["stop", "close"]


def test_pikamera_verwirft_alte_bilder(einstellungen, picamera):
    k = PiKamera(einstellungen)
    picamera.metas = [{"ExposureTime": 40000, "AnalogueGain": 1.0},   # noch mit der alten Belichtung
                      {"ExposureTime": 20000, "AnalogueGain": 1.0}]
    picamera.log.clear()
    bild, meta = k.aufnehmen(20000, 1.0)
    assert meta["ExposureTime"] == 20000 and bild[0, 0, 0] == 20
    assert picamera.log == ["steuerung 20000 1.0", "capture flush=True", "release",
                            "capture flush=True", "array main", "release"]


def test_pikamera_gibt_auf(einstellungen, picamera):
    k = PiKamera(einstellungen)
    picamera.metas = [{"ExposureTime": 40000, "AnalogueGain": 1.0}] * kamera_modul.MAX_VERSUCHE
    with pytest.raises(KameraFehler, match="übernimmt die Belichtung nicht"):
        k.aufnehmen(20000, 1.0)
    assert picamera.log.count("release") == kamera_modul.MAX_VERSUCHE


class AttrappenAusgang:
    alle = {}

    def __init__(self, pin, active_high=True, initial_value=False):
        self.pin, self.an, self.zu = pin, initial_value, False
        AttrappenAusgang.alle[pin] = self
        self.log = AttrappenAusgang.log

    def on(self):
        self.an = True
        self.log.append(f"{self.pin} an")

    def off(self):
        self.an = False
        self.log.append(f"{self.pin} aus")

    def close(self):
        self.zu = True


@pytest.fixture
def gpio(monkeypatch):
    AttrappenAusgang.alle, AttrappenAusgang.log = {}, []
    monkeypatch.setitem(sys.modules, "gpiozero", types.SimpleNamespace(DigitalOutputDevice=AttrappenAusgang))
    return AttrappenAusgang


def test_gpio_nie_zwei_lichter_gleichzeitig(einstellungen, gpio):
    lichter = GpioLichter(einstellungen)
    assert {p: a.an for p, a in gpio.alle.items()} == {17: False, 27: False}
    lichter.nur("oben")
    lichter.nur("streif")
    assert gpio.log == ["27 aus", "17 an", "17 aus", "27 an"]    # erst das andere aus, dann an
    with pytest.raises(KeyError):
        lichter.nur("blitz")
    lichter.schliessen()
    assert all(not a.an and a.zu for a in gpio.alle.values())


def test_ohne_pi_bibliotheken_importierbar():
    """Die Verarbeitung läuft auf jedem Rechner: picamera2 und gpiozero werden erst auf dem Pi geladen."""
    code = ("import sys; import ygo_station.verarbeitung, ygo_station.speicher, ygo_station.aufnahme, "
            "ygo_station.kamera, ygo_station.licht, ygo_station.__main__; "
            "assert not {'picamera2', 'libcamera', 'gpiozero'} & set(sys.modules)")
    r = subprocess.run([sys.executable, "-c", code], cwd=STATION, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr


@pytest.fixture
def fotodateien(tmp_path, karte):
    import cv2
    fotos = fotopaar(synth.lage(GROESSE, PX_PRO_MM, drehung_grad=1.5), karte)
    pfade = {}
    for name, bild in fotos.items():
        pfade[name] = str(tmp_path / f"{name}.png")
        cv2.imwrite(pfade[name], bild)
    toml = tmp_path / "station.toml"
    toml.write_text("px_pro_mm = 12.0\n", encoding="utf-8")
    return pfade, str(toml)


def test_befehl_verarbeiten(tmp_path, fotodateien, capsys):
    pfade, toml = fotodateien
    ziel = tmp_path / "scans"
    code = main(["--einstellungen", toml, "verarbeiten", "--seite", "vorne",
                 "--foto", f"oben={pfade['oben']}", "--foto", f"streif={pfade['streif']}", "--ziel", str(ziel)])
    assert code == 0
    assert "Gespeichert:" in capsys.readouterr().out
    tage = os.listdir(ziel)
    assert len(tage) == 1 and len(os.listdir(ziel / tage[0])) == 1


def test_befehl_verarbeiten_ohne_karte(tmp_path, fotodateien, capsys):
    import cv2
    pfade, toml = fotodateien
    leer = str(tmp_path / "leer.png")
    cv2.imwrite(leer, np.full((GROESSE[1], GROESSE[0], 3), 24, np.uint8))
    code = main(["--einstellungen", toml, "verarbeiten", "--seite", "vorne",
                 "--foto", f"oben={leer}", "--foto", f"streif={leer}", "--ziel", str(tmp_path / "scans")])
    assert code == 2
    assert "FEHLER: Keine Karte" in capsys.readouterr().out
    assert not (tmp_path / "scans").exists()


@pytest.mark.parametrize("foto,meldung", [("oben", "LICHT=DATEI"), ("blitz=a.png", "nicht eingerichtet"),
                                          ("oben=/gibt/es/nicht.png", "nicht lesbar")])
def test_befehl_verarbeiten_fehler(foto, meldung, capsys):
    assert main(["verarbeiten", "--seite", "vorne", "--foto", foto]) == 1
    assert meldung in capsys.readouterr().err
