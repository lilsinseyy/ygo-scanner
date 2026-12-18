"""Einstellungen: Standardwerte, station.toml und verständliche Fehler bei Tippfehlern."""
import os

import pytest

from ygo_station.einstellungen import EinstellungsFehler, Einstellungen, aus_dict, laden

BEISPIEL = os.path.join(os.path.dirname(__file__), "..", "..", "station", "station.beispiel.toml")


def test_standardwerte_sind_gueltig():
    e = laden(None)
    assert e.licht_namen == ("oben", "streif")
    assert e.geometrie_licht == "oben"
    assert e == Einstellungen()


def test_beispieldatei_laedt():
    e = laden(BEISPIEL)
    assert e.geometrie_licht in e.licht_namen


def test_toml_ueberschreibt_nur_angegebenes(tmp_path):
    datei = tmp_path / "station.toml"
    datei.write_text('oben_im_bild = "rechts"\npx_pro_mm = 32.5\naufloesung = [2304, 1296]\n\n'
                     '[lichter.durchlicht]\npin = 22\n\n[lichter.oben]\npin = 17\nbelichtung_us = 12000\n'
                     'verstaerkung = 1.5\n', encoding="utf-8")
    e = laden(str(datei))
    assert e.oben_im_bild == "rechts" and e.px_pro_mm == 32.5 and e.aufloesung == (2304, 1296)
    assert e.licht_namen == ("durchlicht", "oben")           # Reihenfolge wie in der Datei
    assert e.licht("oben").belichtung_us == 12000 and e.licht("oben").verstaerkung == 1.5
    assert e.rand_mm == Einstellungen().rand_mm              # nicht angegeben → Standard


@pytest.mark.parametrize("daten,meldung", [
    ({"px_pro_mmm": 30}, "Unbekannte Einstellung"),
    ({"oben_im_bild": "schräg"}, "oben_im_bild"),
    ({"geometrie_licht": "seite"}, "geometrie_licht"),
    ({"lichter": {"a": {"pin": 17}, "b": {"pin": 17}}, "geometrie_licht": "a"}, "selben GPIO-Pin"),
    ({"lichter": {"a": {}}, "geometrie_licht": "a"}, "pin fehlt"),
    ({"lichter": {"a": {"pin": 17, "farbe": "rot"}}, "geometrie_licht": "a"}, "unbekannte Einstellung"),
    ({"lichter": {"a": {"pin": 40}}, "geometrie_licht": "a"}, "gibt es nicht"),
    ({"lichter": {"a b": {"pin": 5}}, "geometrie_licht": "a b"}, "nur Buchstaben"),
    ({"lichter": {"a": {"pin": 5, "verstaerkung": 0.5}}, "geometrie_licht": "a"}, "Verstärkung"),
    ({"lichter": {}}, "Mindestens ein Licht"),
    ({"ecke_mm": 40}, "ecke_mm"),
    ({"px_pro_mm": 0}, "px_pro_mm"),
    ({"jpeg_qualitaet": 101}, "jpeg_qualitaet"),
])
def test_fehler_werden_benannt(daten, meldung):
    with pytest.raises(EinstellungsFehler, match=meldung):
        aus_dict(daten)


def test_unbekanntes_licht():
    with pytest.raises(EinstellungsFehler, match="nicht eingerichtet"):
        laden(None).licht("blitz")
