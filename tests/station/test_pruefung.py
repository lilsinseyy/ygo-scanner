"""Qualitätsprüfung: was einen Scan unbrauchbar macht und was nur eine Warnung ist."""
from dataclasses import replace

import numpy as np
import pytest
import synth
from conftest import GROESSE, PX_PRO_MM, fotopaar

from ygo_station.verarbeitung import verarbeiten


@pytest.fixture
def lage():
    return synth.lage(GROESSE, PX_PRO_MM, drehung_grad=2.0)


def test_guter_scan(einstellungen, karte, lage):
    ergebnis = verarbeiten(fotopaar(lage, karte), einstellungen)
    p = ergebnis.pruefung
    assert p.ok and p.fehler == [] and p.warnungen == []
    assert p.messwerte["seitenverhaeltnis"] == pytest.approx(86 / 59, rel=1e-3)
    assert p.messwerte["px_pro_mm_foto"] == pytest.approx(PX_PRO_MM, rel=1e-3)
    assert set(ergebnis.karten) == {"oben", "streif"}
    assert len(ergebnis.ausschnitte) == 16


def test_bewegung_zwischen_den_fotos(einstellungen, karte, lage):
    verrutscht = synth.lage(GROESSE, PX_PRO_MM, drehung_grad=2.0, verschiebung=(0.5 * PX_PRO_MM, 0))
    p = verarbeiten(fotopaar(lage, karte, streif_matrix=verrutscht), einstellungen).pruefung
    assert not p.ok
    assert any("bewegt" in f for f in p.fehler)
    assert p.messwerte["bewegung_mm"]["streif"] == pytest.approx(0.5, abs=0.02)


def test_kleine_bewegung_ist_erlaubt(einstellungen, karte, lage):
    """Gegenprobe: 0,05 mm (unter der Grenze von 0,3 mm) ist kein Fehler."""
    kaum = synth.lage(GROESSE, PX_PRO_MM, drehung_grad=2.0, verschiebung=(0.05 * PX_PRO_MM, 0))
    p = verarbeiten(fotopaar(lage, karte, streif_matrix=kaum), einstellungen).pruefung
    assert p.ok
    assert p.messwerte["bewegung_mm"]["streif"] == pytest.approx(0.05, abs=0.02)


def test_bewegung_nicht_pruefbar_wenn_karte_im_streiflicht_unsichtbar(einstellungen, karte, lage):
    fotos = fotopaar(lage, karte)
    fotos["streif"] = np.full_like(fotos["streif"], 3)   # fast schwarz: keine Karte zu finden
    p = verarbeiten(fotos, einstellungen).pruefung
    assert p.messwerte["bewegung_mm"] == {"streif": None}
    assert not any("bewegt" in f for f in p.fehler)
    assert any("streif" in w and "dunkel" in w for w in p.warnungen)


def test_ueberbelichtung_warnt(einstellungen, karte, lage):
    fotos = fotopaar(lage, karte)
    fotos["streif"] = synth.foto(lage, GROESSE, karte, helligkeit=2.5, seed=3)
    p = verarbeiten(fotos, einstellungen).pruefung
    assert p.ok
    assert any("überbelichtet" in w and "streif" in w for w in p.warnungen)
    assert not any("oben" in w for w in p.warnungen)          # Gegenprobe: das gute Foto warnt nicht


def test_schaerfe_wird_gemessen_und_nur_mit_schwelle_geprueft(einstellungen, karte, lage):
    scharf = verarbeiten(fotopaar(lage, karte), einstellungen).pruefung.messwerte["schaerfe"]["oben"]
    unscharf_fotos = fotopaar(lage, karte, unschaerfe=2.5)
    unscharf = verarbeiten(unscharf_fotos, einstellungen).pruefung
    assert unscharf.messwerte["schaerfe"]["oben"] < scharf / 3
    assert unscharf.warnungen == []                            # ohne Schwelle keine Warnung
    schwelle = (scharf + unscharf.messwerte["schaerfe"]["oben"]) / 2
    mit_schwelle = replace(einstellungen, schaerfe_min=schwelle)
    assert any("unscharf" in w for w in verarbeiten(unscharf_fotos, mit_schwelle).pruefung.warnungen)
    assert verarbeiten(fotopaar(lage, karte), mit_schwelle).pruefung.warnungen == []


def test_rand_muss_im_bild_liegen(einstellungen, karte):
    # Karte ganz im Bild, aber der 2-mm-Rand nicht: knapp an den linken Bildrand geschoben
    kurze_seite = 59 * PX_PRO_MM
    x = -(GROESSE[0] / 2) + kurze_seite / 2 + 0.8 * PX_PRO_MM
    m = synth.lage(GROESSE, PX_PRO_MM, oben="oben", verschiebung=(x, 0))
    p = verarbeiten(fotopaar(m, karte), einstellungen).pruefung
    assert any("Rand nicht ganz im Bild" in f for f in p.fehler), p.fehler


def test_falsches_seitenverhaeltnis(einstellungen, karte):
    m = synth.lage(GROESSE, PX_PRO_MM, streckung=1.05)
    p = verarbeiten(fotopaar(m, karte), einstellungen).pruefung
    assert any("Seitenverhältnis" in f for f in p.fehler)


def test_zu_geringe_aufloesung_warnt(karte, einstellungen, lage):
    p = verarbeiten(fotopaar(lage, karte), replace(einstellungen, px_pro_mm=20.0)).pruefung
    assert p.ok and any("px/mm" in w for w in p.warnungen)


def test_fehlende_oder_ungleiche_fotos(einstellungen, karte, lage):
    fotos = fotopaar(lage, karte)
    with pytest.raises(ValueError, match="fehlen"):
        verarbeiten({"oben": fotos["oben"]}, einstellungen)
    with pytest.raises(ValueError, match="unterschiedlich groß"):
        verarbeiten({"oben": fotos["oben"], "streif": fotos["streif"][:-2]}, einstellungen)


def test_keine_karte(einstellungen):
    leer = np.full((GROESSE[1], GROESSE[0], 3), 24, np.uint8)
    ergebnis = verarbeiten({"oben": leer, "streif": leer}, einstellungen)
    assert not ergebnis.pruefung.ok and ergebnis.lage is None
    assert "Keine Karte" in ergebnis.pruefung.fehler[0]
