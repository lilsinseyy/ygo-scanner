"""Tests der Scan-Station (station/ygo_station) – laufen ohne Kamera und GPIO mit synthetischen Fotos."""
import os
import sys

import pytest

HIER = os.path.dirname(os.path.abspath(__file__))
STATION = os.path.join(os.path.dirname(os.path.dirname(HIER)), "station")
for pfad in (STATION, HIER):
    if pfad not in sys.path:
        sys.path.insert(0, pfad)

import synth  # noqa: E402
from ygo_station.einstellungen import Einstellungen, Licht, pruefe  # noqa: E402

GROESSE = (2304, 1296)   # halbe Sensorauflösung – schneller, Maßstab passend dazu
PX_PRO_MM = 14.0


@pytest.fixture(scope="session")
def karte():
    return synth.textur()


@pytest.fixture
def einstellungen():
    """Zwei Lichter wie geplant; Maßstab passend zu den halb so großen Testfotos."""
    return pruefe(Einstellungen(
        lichter=(Licht("oben", pin=17, belichtung_us=20000), Licht("streif", pin=27, belichtung_us=40000)),
        geometrie_licht="oben", oben_im_bild="links", px_pro_mm=12.0))


def fotopaar(matrix, karte, streif_matrix=None, **oben):
    """Foto unter Licht von oben und unter Streiflicht (dunkler, Verlauf) – gleiche Lage, wenn nicht anders angegeben."""
    return {
        "oben": synth.foto(matrix, GROESSE, karte, **oben),
        "streif": synth.foto(matrix if streif_matrix is None else streif_matrix, GROESSE, karte,
                             helligkeit=0.7, verlauf=0.4, seed=2),
    }
