"""tools/build_index.py: Kartenart und Stufe/Rang/Link-Wert je Karte (für das Sortieren der Sammlung)."""
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
pytest.importorskip("requests")
pytest.importorskip("PIL")
from build_index import card_meta  # noqa: E402


def test_kartenart_und_wert():
    frames = []
    assert card_meta({"frameType": "normal", "level": 7}, frames) == [0, 7]
    assert card_meta({"frameType": "xyz", "level": 4}, frames) == [1, 4]  # Rang steht bei der API unter „level“
    assert card_meta({"frameType": "link", "linkval": 3}, frames) == [2, 3]  # Link-Wert, nicht „level“
    assert card_meta({"frameType": "spell"}, frames) == [3, -1]
    assert card_meta({"frameType": "effect", "level": 4}, frames) == [4, 4]
    assert card_meta({"frameType": "normal", "level": 4}, frames) == [0, 4]  # bekannte Kartenart: dieselbe Nummer
    assert frames == ["normal", "xyz", "link", "spell", "effect"]


def test_unvollstaendige_angaben():
    frames = []
    assert card_meta({}, frames) == [0, -1]
    assert card_meta({"frameType": "link", "level": 2}, frames) == [1, -1]  # Link ohne linkval: kein falscher Wert
    assert card_meta({"frameType": "trap", "level": "3"}, frames) == [2, -1]  # keine Zahl → -1
    assert frames == ["", "link", "trap"]
