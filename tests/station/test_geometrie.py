"""Karte finden und geradeziehen – gegen synthetische Fotos mit bekannter Lage."""
import cv2
import numpy as np
import pytest
import synth
from conftest import GROESSE, PX_PRO_MM

from ygo_station.geometrie import KarteNichtGefunden, Kartenlage, geradeziehen, karte_finden, mm_zu_bild

GENAUIGKEIT_PX = 0.1


@pytest.mark.parametrize("lage_args", [
    dict(),
    dict(drehung_grad=3.0),
    dict(drehung_grad=-7.0, perspektive=0.02),
    dict(drehung_grad=1.3, verschiebung=(37.3, -21.7)),
], ids=["gerade", "3grad", "-7grad_perspektive", "verschoben"])
def test_ecken_subpixelgenau(karte, lage_args):
    m = synth.lage(GROESSE, PX_PRO_MM, **lage_args)
    lage = karte_finden(synth.foto(m, GROESSE, karte), "links")
    fehler = np.linalg.norm(lage.ecken - synth.wahre_ecken(m), axis=1)
    assert fehler.max() < GENAUIGKEIT_PX, fehler
    assert lage.karte_hell


def test_volle_sensoraufloesung(karte):
    groesse = (4608, 2592)
    m = synth.lage(groesse, 28.0, drehung_grad=2.0)
    lage = karte_finden(synth.foto(m, groesse, karte), "links")
    assert np.linalg.norm(lage.ecken - synth.wahre_ecken(m), axis=1).max() < GENAUIGKEIT_PX
    assert lage.px_pro_mm == pytest.approx(28.0, rel=0.002)


def test_messung_folgt_halbem_pixel(karte):
    """Gegenprobe: Liegt die Karte einen halben Pixel weiter rechts, misst die Erkennung das auch –
    sie liefert also nicht bloß ungefähr passende Werte."""
    a = karte_finden(synth.foto(synth.lage(GROESSE, PX_PRO_MM), GROESSE, karte))
    b = karte_finden(synth.foto(synth.lage(GROESSE, PX_PRO_MM, verschiebung=(0.5, 0.0)), GROESSE, karte))
    versatz = b.ecken - a.ecken
    assert versatz[:, 0] == pytest.approx([0.5] * 4, abs=0.05)
    assert versatz[:, 1] == pytest.approx([0.0] * 4, abs=0.05)


def test_dunkle_karte_vor_hellem_grund():
    """Durchlicht: Karte als dunkler Schattenriss – wird genauso gefunden."""
    m = synth.lage(GROESSE, PX_PRO_MM, drehung_grad=-2.0)
    lage = karte_finden(synth.foto(m, GROESSE, synth.textur(dunkel=True), hintergrund=235))
    assert not lage.karte_hell
    assert np.linalg.norm(lage.ecken - synth.wahre_ecken(m), axis=1).max() < GENAUIGKEIT_PX


@pytest.mark.parametrize("oben", ["links", "rechts", "oben", "unten"])
def test_kartenoberkante_nach_einstellung(karte, oben):
    groesse = (1800, 1800)  # quadratisch, damit die Karte in jeder Richtung hineinpasst
    m = synth.lage(groesse, PX_PRO_MM, oben=oben, drehung_grad=2.0)
    lage = karte_finden(synth.foto(m, groesse, karte), oben)
    assert np.linalg.norm(lage.ecken - synth.wahre_ecken(m), axis=1).max() < GENAUIGKEIT_PX


def test_falsche_einlegerichtung_dreht_die_karte(karte):
    """Gegenprobe zur Einstellung: liegt die Oberkante links, aber eingestellt ist „rechts“, steht die
    Karte auf dem Kopf (Ecke oben links landet unten rechts)."""
    m = synth.lage(GROESSE, PX_PRO_MM, oben="links")
    lage = karte_finden(synth.foto(m, GROESSE, karte), "rechts")
    wahr = synth.wahre_ecken(m)
    assert np.linalg.norm(lage.ecken - np.roll(wahr, 2, axis=0), axis=1).max() < GENAUIGKEIT_PX


def test_leeres_bild():
    leer = synth.foto(synth.lage(GROESSE, PX_PRO_MM, verschiebung=(5000, 5000)), GROESSE)
    with pytest.raises(KarteNichtGefunden):
        karte_finden(leer)


def test_karte_ragt_aus_dem_bild(karte):
    m = synth.lage(GROESSE, PX_PRO_MM, verschiebung=(GROESSE[0] / 2 - 300, 0))
    with pytest.raises(KarteNichtGefunden, match="Bildrand"):
        karte_finden(synth.foto(m, GROESSE, karte))


def test_quadrat_ist_keine_karte():
    bild = np.full((1296, 2304, 3), 24, np.uint8)
    cv2.rectangle(bild, (900, 400), (1500, 1000), (40, 120, 200), -1)
    with pytest.raises(KarteNichtGefunden, match="Seitenverhältnis"):
        karte_finden(bild)


def test_geradeziehen_trifft_messpunkt():
    """Ein schwarzer Punkt bei (3,5 mm, 40 mm) – auf dem einfarbigen Rahmen – liegt in der
    geradegezogenen Karte genau dort."""
    karte = synth.textur(punkt=(3.5, 40.0))
    m = synth.lage(GROESSE, PX_PRO_MM, drehung_grad=4.0, perspektive=0.015)
    foto = synth.foto(m, GROESSE, karte)
    lage = karte_finden(foto)
    ppm, rand = 12.0, 2.0

    def punkt_in(bild):
        grau = bild.min(axis=2).astype(float)
        y0, y1, x0, x1 = (round((v + rand) * ppm) for v in (37.5, 42.5, 1.0, 6.0))
        fenster = np.clip(30 - grau[y0:y1, x0:x1], 0, None)    # Punkt schwarz, Rahmen (kleinster Kanal 40) zählt nicht
        ys, xs = np.mgrid[y0:y1, x0:x1]
        return np.array([(xs * fenster).sum(), (ys * fenster).sum()]) / fenster.sum()

    erwartet = (np.array([3.5, 40.0]) + rand) * ppm
    abweichung = np.linalg.norm(punkt_in(geradeziehen(foto, lage, ppm, rand)) - erwartet)
    assert abweichung < GENAUIGKEIT_PX
    # Gegenprobe: mit um 0,2 mm verschobenen Ecken liegt der Punkt messbar daneben
    falsch = Kartenlage(ecken=lage.ecken + [0.2 * PX_PRO_MM, 0.0], karte_hell=True)
    assert np.linalg.norm(punkt_in(geradeziehen(foto, falsch, ppm, rand)) - erwartet) > 1.5


def test_mm_zu_bild_trifft_die_ecken(karte):
    m = synth.lage(GROESSE, PX_PRO_MM, drehung_grad=5.0, perspektive=0.02)
    lage = karte_finden(synth.foto(m, GROESSE, karte))
    zurueck = mm_zu_bild(lage, np.array([[0, 0], [59, 0], [59, 86], [0, 86]]))
    assert np.allclose(zurueck, lage.ecken, atol=1e-6)
    innen = np.array([[29.5, 43.0], [10.0, 70.0]])
    wahr = cv2.perspectiveTransform(innen.reshape(-1, 1, 2), m).reshape(-1, 2)
    assert np.linalg.norm(mm_zu_bild(lage, innen) - wahr, axis=1).max() < GENAUIGKEIT_PX
