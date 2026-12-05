"""Set-Codes lesen: normale Karten, Speed Duel (Buchstabe + 2 Ziffern, Skill-Karten S01),
typische OCR-Verwechslungen – und die Datenbank-Abfrage probiert beide Lesarten."""
import json

import pytest

from app import card_api

SETS = {"SGX1-ENS01": {"id": 300302031, "name": "Here Goes Something!"}, "SGX1-ENA01": {"id": 21844576, "name": "Elemental HERO Avian"},
        "LOB-EN005": {"id": 89631139, "name": "Blue-Eyes White Dragon"}}


@pytest.mark.parametrize("text, full, alt", [
    ("LOB-DE005", "LOB-DE005", None),
    ("LOB-005", "LOB-005", None),
    ("MAMSEN122", "MAMS-EN122", None),       # Strich verschluckt
    ("SGX1-DEA01", "SGX1-DEA01", None),      # Speed Duel
    ("SGX1-DES01", "SGX1-DES01", "501"),     # Skill-Karte – oder doch 501?
    ("SS01-DEB12", "SS01-DEB12", "812"),
    ("SBCB-DE1O8", "SBCB-DE108", None),      # O in der Mitte ist sicher eine 0
    ("LOB-DEO05", "LOB-DE005", "O05"),
])
def test_set_code_lesen(app, text, full, alt):
    code = app.js(f"extractSetCode('{text}')")
    assert (code["full"], code["alt"]) == (full, alt)


def test_datenbank_probiert_beide_lesarten(new_app):
    asked = []

    def sets(ep, q):
        if ep != "cardsetsinfo.php":
            return None
        asked.append(q["setcode"])
        return SETS.get(q["setcode"], {"error": "x"})

    app = new_app(api=card_api(extra=sets)).open()
    assert app.js("['SGX1-DEA01', 'LOB-DE005', 'SS01-DEB12'].map(c => splitCode(c).num)") == ["A01", "005", "B12"]
    # S01 (Skill-Karte) zuerst, dann 501
    assert app.js("nameFromSetCode(extractSetCode('SGX1-DES01'), 'EN')") == "Here Goes Something!"
    assert asked[0] == "SGX1-ENS01"
    asked.clear()
    assert app.js("nameFromSetCode(extractSetCode('LOB-DEO05'), 'EN')") == "Blue-Eyes White Dragon"
    assert asked[0] == "LOB-EN005"
    # passender Druck einer Karte mit Speed-Duel-Code
    card = {"card_sets": [{"set_code": "SGX1-ENA01", "set_rarity": "Common"}, {"set_code": "DUSA-EN001", "set_rarity": "Ultra Rare"}]}
    assert app.js(f"findPrint({json.dumps(card)}, extractSetCode('SGX1-DEA01'))?.set_code") == "SGX1-ENA01"
