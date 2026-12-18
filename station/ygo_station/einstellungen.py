"""Einstellungen der Station: Standardwerte im Code, Abweichungen in station.toml.

Unbekannte Schlüssel und unsinnige Werte führen zu einem Fehler mit Namen – ein Tippfehler in der
Datei soll nicht still einen Standardwert benutzen.
"""
from __future__ import annotations

import tomllib
from dataclasses import dataclass, fields, replace

RICHTUNGEN = ("links", "rechts", "oben", "unten")
SEITEN = ("vorne", "hinten")


class EinstellungsFehler(ValueError):
    pass


@dataclass(frozen=True)
class Licht:
    """Ein Licht-Kanal: GPIO-Pin und die Belichtung, mit der unter diesem Licht fotografiert wird."""
    name: str
    pin: int
    belichtung_us: int = 20000
    verstaerkung: float = 1.0
    aktiv_hoch: bool = True


@dataclass(frozen=True)
class Einstellungen:
    # Lichter in Aufnahme-Reihenfolge
    lichter: tuple[Licht, ...] = (
        Licht("oben", pin=17, belichtung_us=20000),
        Licht("streif", pin=27, belichtung_us=40000),
    )
    # Unter welchem Licht die Karte gesucht wird (die Lage gilt dann für alle Fotos)
    geometrie_licht: str = "oben"
    # Wohin die Oberkante der Karte im Kamerabild zeigt (wie die Karte eingelegt wird)
    oben_im_bild: str = "links"

    # Geradegezogene Karte: Pixel pro mm (fest, damit alle Trainingsbilder denselben Maßstab haben)
    px_pro_mm: float = 30.0
    # Rand um die Karte, der mit ausgeschnitten wird (Hintergrund – zeigt abgestoßene Kanten)
    rand_mm: float = 2.0
    # Ecken: Quadrat dieser Größe ab der Kartenecke; Kanten: Streifen dieser Tiefe
    ecke_mm: float = 8.0
    kante_mm: float = 4.0

    # Qualitätsprüfung
    seitenverhaeltnis_toleranz: float = 0.03      # 3 % Abweichung von 86:59
    max_bewegung_mm: float = 0.3                   # Karte darf sich zwischen den Fotos kaum bewegen
    max_ueberbelichtet: float = 0.02               # Anteil ausgebrannter Pixel auf der Karte
    min_helligkeit: float = 25.0                   # mittlere Helligkeit auf der Karte (0–255)
    schaerfe_min: float | None = None              # erst nach Messungen mit echten Fotos festlegen

    # Kamera
    aufloesung: tuple[int, int] = (4608, 2592)
    fokus_dioptrien: float = 9.0                   # 1 / Abstand in m – 9 dpt ≈ 11 cm
    farbverstaerkung: tuple[float, float] = (2.0, 1.6)   # Weißabgleich (rot, blau), fest für gleiche Farben
    licht_wartezeit_s: float = 0.15

    # Speicher
    jpeg_qualitaet: int = 95
    speicher_ordner: str = "scans"

    def licht(self, name: str) -> Licht:
        for licht in self.lichter:
            if licht.name == name:
                return licht
        raise EinstellungsFehler(f"Licht „{name}“ ist nicht eingerichtet")

    @property
    def licht_namen(self) -> tuple[str, ...]:
        return tuple(licht.name for licht in self.lichter)


def pruefe(e: Einstellungen) -> Einstellungen:
    namen = e.licht_namen
    if not namen:
        raise EinstellungsFehler("Mindestens ein Licht muss eingerichtet sein")
    if len(set(namen)) != len(namen):
        raise EinstellungsFehler(f"Lichter doppelt benannt: {namen}")
    pins = [licht.pin for licht in e.lichter]
    if len(set(pins)) != len(pins):
        raise EinstellungsFehler(f"Zwei Lichter am selben GPIO-Pin: {pins}")
    for licht in e.lichter:
        if not licht.name.isidentifier():
            raise EinstellungsFehler(f"Lichtname „{licht.name}“: nur Buchstaben, Ziffern und _")
        if not 0 <= licht.pin <= 27:
            raise EinstellungsFehler(f"Licht „{licht.name}“: GPIO-Pin {licht.pin} gibt es nicht (0–27)")
        if licht.belichtung_us <= 0 or licht.verstaerkung < 1.0:
            raise EinstellungsFehler(f"Licht „{licht.name}“: Belichtung > 0 und Verstärkung ≥ 1 nötig")
    if e.geometrie_licht not in namen:
        raise EinstellungsFehler(f"geometrie_licht „{e.geometrie_licht}“ ist keines der Lichter {namen}")
    if e.oben_im_bild not in RICHTUNGEN:
        raise EinstellungsFehler(f"oben_im_bild muss eines von {RICHTUNGEN} sein, nicht „{e.oben_im_bild}“")
    if e.px_pro_mm <= 0 or e.rand_mm < 0:
        raise EinstellungsFehler("px_pro_mm muss > 0 und rand_mm ≥ 0 sein")
    if not 0 < e.ecke_mm < 59.0 / 2 or not 0 < e.kante_mm < 59.0 / 2:
        raise EinstellungsFehler("ecke_mm und kante_mm müssen zwischen 0 und 29,5 mm liegen")
    if not 1 <= e.jpeg_qualitaet <= 100:
        raise EinstellungsFehler("jpeg_qualitaet muss zwischen 1 und 100 liegen")
    return e


_TUPEL = {"aufloesung", "farbverstaerkung"}


def aus_dict(daten: dict) -> Einstellungen:
    """Baut Einstellungen aus einem (TOML-)Dict; fehlende Schlüssel behalten ihren Standardwert."""
    daten = dict(daten)
    erlaubt = {f.name for f in fields(Einstellungen)}
    unbekannt = set(daten) - erlaubt
    if unbekannt:
        raise EinstellungsFehler(f"Unbekannte Einstellung(en): {', '.join(sorted(unbekannt))}")
    werte = {}
    if "lichter" in daten:
        lichter_roh = daten.pop("lichter")
        if not isinstance(lichter_roh, dict):
            raise EinstellungsFehler("[lichter.NAME]-Abschnitte erwartet")
        licht_felder = {f.name for f in fields(Licht)} - {"name"}
        lichter = []
        for name, roh in lichter_roh.items():
            falsch = set(roh) - licht_felder
            if falsch:
                raise EinstellungsFehler(f"Licht „{name}“: unbekannte Einstellung(en) {', '.join(sorted(falsch))}")
            if "pin" not in roh:
                raise EinstellungsFehler(f"Licht „{name}“: pin fehlt")
            lichter.append(Licht(name=name, **roh))
        werte["lichter"] = tuple(lichter)
    for name, wert in daten.items():
        werte[name] = tuple(wert) if name in _TUPEL else wert
    return pruefe(replace(Einstellungen(), **werte))


def laden(pfad: str | None) -> Einstellungen:
    if pfad is None:
        return pruefe(Einstellungen())
    with open(pfad, "rb") as f:
        return aus_dict(tomllib.load(f))


__all__ = ["Einstellungen", "Licht", "EinstellungsFehler", "laden", "aus_dict", "pruefe", "SEITEN",
           "RICHTUNGEN"]
