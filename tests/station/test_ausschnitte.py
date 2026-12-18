"""Ecken und Kanten: lückenlose Abdeckung des Kartenrands und richtige Zuordnung von Fundstellen."""
import numpy as np
import pytest
import synth
from conftest import PX_PRO_MM, GROESSE, fotopaar

from ygo_station.ausschnitte import ausschneiden, bereiche, pixelbereich
from ygo_station.verarbeitung import verarbeiten

B, H = 59.0, 86.0


def abdeckung(liste, rand, schritt=0.1):
    """Wie oft jeder Punkt (Raster 0,1 mm) von einem Bereich abgedeckt wird."""
    xs = np.arange(-rand + schritt / 2, B + rand, schritt)
    ys = np.arange(-rand + schritt / 2, H + rand, schritt)
    gx, gy = np.meshgrid(xs, ys)
    zahl = np.zeros_like(gx, dtype=int)
    for b in liste:
        zahl += (gx >= b.x_mm) & (gx < b.x_mm + b.breite_mm) & (gy >= b.y_mm) & (gy < b.y_mm + b.hoehe_mm)
    return gx, gy, zahl


@pytest.mark.parametrize("rand,ecke,kante", [(2.0, 8.0, 4.0), (1.0, 6.0, 3.0), (0.0, 10.0, 5.0)])
def test_rand_lueckenlos_und_ohne_ueberlappung(rand, ecke, kante):
    gx, gy, zahl = abdeckung(bereiche(rand, ecke, kante), rand)
    # Rand = alles außer dem Inneren, das mindestens `kante` von jeder Kante entfernt ist
    innen = (gx > kante) & (gx < B - kante) & (gy > kante) & (gy < H - kante)
    eckinnen = ((gx < ecke) | (gx > B - ecke)) & ((gy < ecke) | (gy > H - ecke))
    soll = ~innen | eckinnen
    assert zahl.max() == 1                      # keine Überlappung
    assert (zahl[soll] == 1).all()              # Rand und Ecken ganz abgedeckt
    # Gegenprobe: tief im Inneren der Karte (Bild, Text) liegt kein Bereich
    mitte = (gx > ecke + 1) & (gx < B - ecke - 1) & (gy > ecke + 1) & (gy < H - ecke - 1)
    assert (zahl[mitte] == 0).all()


def test_pixelgroessen():
    ppm, rand = 30.0, 2.0
    liste = {b.name: b for b in bereiche(rand, 8.0, 4.0)}
    assert len(liste) == 8
    x0, y0, x1, y1 = pixelbereich(liste["ecke_oben_links"], ppm, rand)
    assert (x0, y0, x1, y1) == (0, 0, 300, 300)
    x0, y0, x1, y1 = pixelbereich(liste["kante_rechts"], ppm, rand)
    assert (x1 - x0, y1 - y0) == (180, 2100)
    karte = np.zeros((round((H + 4) * ppm), round((B + 4) * ppm), 3), np.uint8)
    assert ausschneiden(karte, liste["ecke_unten_rechts"], ppm, rand).shape == (300, 300, 3)
    with pytest.raises(ValueError, match="außerhalb"):
        ausschneiden(karte[:-10], liste["ecke_unten_rechts"], ppm, rand)


def weisse_pixel(bild):
    return int((bild.min(axis=2) > 235).sum())


@pytest.mark.parametrize("fleck,bereich", [
    ((1.2, 1.2), "ecke_oben_links"),
    ((57.8, 1.0), "ecke_oben_rechts"),
    ((57.9, 43.0), "kante_rechts"),
    ((30.0, 85.0), "kante_unten"),
    ((1.0, 84.8), "ecke_unten_links"),
])
def test_whitening_landet_im_richtigen_ausschnitt(einstellungen, fleck, bereich):
    """Ein weißer Fleck am Kartenrand taucht genau in seinem Ausschnitt auf – unter beiden Lichtern –
    und in keinem anderen (Gegenprobe: die übrigen sieben Ausschnitte bleiben frei)."""
    karte = synth.textur(flecken=[(*fleck, 0.5)])
    m = synth.lage(GROESSE, PX_PRO_MM, drehung_grad=-3.0, perspektive=0.01)
    ergebnis = verarbeiten(fotopaar(m, karte), einstellungen)
    assert ergebnis.pruefung.ok, ergebnis.pruefung.fehler
    for b in ergebnis.bereiche:
        anzahl = weisse_pixel(ergebnis.ausschnitte[(b.name, "oben")])
        if b.name == bereich:
            assert anzahl > 20, (b.name, anzahl)
        else:
            assert anzahl == 0, (b.name, anzahl)
    streif = ergebnis.ausschnitte[(bereich, "streif")]
    assert streif.shape == ergebnis.ausschnitte[(bereich, "oben")].shape
