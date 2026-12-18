"""Camera Module 3 über picamera2 – nur auf dem Raspberry Pi verfügbar (picamera2 wird erst hier geladen).

Für vergleichbare Trainingsbilder ist alles fest eingestellt: Belichtungszeit, Verstärkung,
Weißabgleich und Fokus. Nach dem Umschalten des Lichts zählt nur ein Bild, das
  1. erst nach dem Umschalten belichtet wurde (capture_request(flush=True)) und
  2. laut seinen Metadaten mit der gewünschten Belichtung aufgenommen wurde.

Belegt in der Picamera2-Anleitung (Raspberry Pi Ltd): Format „RGB888“ liefert Pixel in der
Reihenfolge B, G, R (passt zu OpenCV); LensPosition ist in Dioptrien (1 / Abstand in m);
capture_request(flush=True) liefert ein Bild, dessen Belichtung nicht vor dem Aufruf begann.
"""
from __future__ import annotations

import numpy as np

from .einstellungen import Einstellungen

MAX_VERSUCHE = 10


class KameraFehler(RuntimeError):
    pass


class PiKamera:
    def __init__(self, e: Einstellungen):
        from libcamera import controls  # nur auf dem Pi vorhanden
        from picamera2 import Picamera2

        self._e = e
        self.cam = Picamera2()
        konfiguration = self.cam.create_still_configuration(
            main={"size": tuple(e.aufloesung), "format": "RGB888"}, buffer_count=2, queue=False)
        self.cam.configure(konfiguration)
        erste = e.lichter[0]
        self.cam.set_controls({
            "AeEnable": False,
            "AwbEnable": False,
            "ColourGains": tuple(e.farbverstaerkung),
            "ExposureTime": erste.belichtung_us,
            "AnalogueGain": erste.verstaerkung,
            "AfMode": controls.AfModeEnum.Manual,
            "LensPosition": e.fokus_dioptrien,
        })
        self.cam.start()

    def _einstellen(self, belichtung_us: int, verstaerkung: float) -> None:
        # im with-Block gelten Belichtung und Verstärkung ab demselben Bild
        with self.cam.controls as c:
            c.ExposureTime = belichtung_us
            c.AnalogueGain = verstaerkung

    def aufnehmen(self, belichtung_us: int, verstaerkung: float) -> tuple[np.ndarray, dict]:
        self._einstellen(belichtung_us, verstaerkung)
        letzte = None
        for _ in range(MAX_VERSUCHE):
            anfrage = self.cam.capture_request(flush=True)
            try:
                meta = anfrage.get_metadata()
                if passt(meta, belichtung_us, verstaerkung):
                    return anfrage.make_array("main"), meta
                letzte = meta
            finally:
                anfrage.release()
        raise KameraFehler(f"Kamera übernimmt die Belichtung nicht (gewünscht {belichtung_us} µs × {verstaerkung}, "
                           f"zuletzt {letzte and letzte.get('ExposureTime')} µs × {letzte and letzte.get('AnalogueGain')})")

    def schliessen(self) -> None:
        self.cam.stop()
        self.cam.close()


def passt(meta: dict, belichtung_us: int, verstaerkung: float) -> bool:
    """Wurde das Bild mit (fast) der gewünschten Belichtung aufgenommen?

    Der Sensor stellt die Belichtung in Zeilenschritten ein, die Verstärkung in Stufen – kleine
    Abweichungen sind normal (2 % bzw. 3 %)."""
    zeit = meta.get("ExposureTime")
    gain = meta.get("AnalogueGain")
    if zeit is None or gain is None:
        return False
    return abs(zeit - belichtung_us) <= 0.02 * belichtung_us and abs(gain - verstaerkung) <= 0.03 * verstaerkung
