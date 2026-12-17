"""Karten erkennen in der Web-Version: Bilderkennung gegen die Bild-Datenbank (Fingerabdruck aus
tools/fingerprint.py muss zu js/artwork.js passen) und die Reihenfolge der Texterkennung mit Tesseract
(Set-Code → Kartennummer → Kartentext → Name)."""
import base64
import io
import json
import os
import random
import sys

import pytest
from PIL import Image, ImageDraw

from app import ROOT, card_api

sys.path.insert(0, os.path.join(ROOT, "tools"))
from fingerprint import FP_VERSION, fingerprint  # noqa: E402  (gleicher Code wie beim Bau der Bild-Datenbank)

ART = 523  # Kantenlänge des Bildfelds auf der 686×1000-Testkarte (ART_ZONE in artwork.js)


def artwork(seed):
    """Zufälliges, aber festes Kartenbild aus bunten Formen."""
    rnd = random.Random(seed)
    im = Image.new("RGB", (ART, ART), tuple(rnd.randrange(256) for _ in range(3)))
    g = ImageDraw.Draw(im)
    for _ in range(25):
        x, y = rnd.randrange(ART), rnd.randrange(ART)
        r = rnd.randrange(30, 160)
        box = (x - r, y - r, x + r, y + r)
        (g.ellipse if rnd.random() < 0.5 else g.rectangle)(box, fill=tuple(rnd.randrange(256) for _ in range(3)))
    return im


def png(im):
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def card_index(cards):
    """Bild-Datenbank im Format von tools/build_index.py. cards = [(Karten-ID, Bild)] – die Bild-ID ist dann die
    Karten-ID wie beim Standard-Artwork – oder [(Karten-ID, Bild, Bild-ID)] für alternative Artworks."""
    phash, color = bytearray(), bytearray()
    for card in cards:
        p, c = fingerprint(card[1])
        phash += p
        color += c
    return {"fpVersion": FP_VERSION, "count": len(cards), "imgs": [card[2] if len(card) > 2 else card[0] for card in cards],
            "ids": [card[0] for card in cards], "names": {str(card[0]): f"Karte {card[0]}" for card in cards},
            "phash": base64.b64encode(bytes(phash)).decode(), "color": base64.b64encode(bytes(color)).decode()}


# Testkarte 686×1000 (Kartenformat), Bild im Bildfeld
CARD = """async (art) => { const c = document.createElement('canvas'); c.width = 686; c.height = 1000; const g = c.getContext('2d');
  g.fillStyle = '#c8a050'; g.fillRect(0, 0, 686, 1000);
  if (art) { const img = new Image(); img.src = 'data:image/png;base64,' + art; await img.decode(); g.drawImage(img, 82, 181); }
  window.__card = c; return true }"""

# Tesseract nachgestellt: liefert je Bereich (code, passcode, name; ganzes Foto = full) die Texte aus window.__ocr
FAKE_TESSERACT = """window.Tesseract = { createWorker: async () => {
  const zones = ['code', 'passcode', 'name']; let stage = -1;
  return {
    setParameters: async (p) => {
      if (p.tessedit_char_whitelist) stage = 0;            // Set-Code wird immer zuerst gelesen
      else if (p.tessedit_pageseg_mode !== '3') stage++;   // '3' = Zurücksetzen nach einem Bereich
    },
    recognize: async () => {
      const zone = window.__ocrFull ? 'full' : zones[stage];
      window.__ocrCalls.push(zone);
      const list = window.__ocr[zone] ?? [];
      return { data: list.shift() ?? { text: '', confidence: 0 } };
    },
  };
} };"""

CARDS = [{"id": 89631139, "name": "Blue-Eyes White Dragon", "desc": "This legendary dragon is a powerful engine of destruction. Virtually invincible, "
          "very few have faced this awesome creature and lived to tell the tale.", "atk": 3000, "def": 2500, "card_prices": [{"cardmarket_price": "2.00"}]},
         {"id": 46986414, "name": "Dark Magician", "desc": "The ultimate wizard in terms of attack and defense.", "atk": 2500, "def": 2100,
          "card_prices": [{"cardmarket_price": "1.00"}]},
         {"id": 40640057, "name": "Kuriboh", "desc": "During damage calculation, discard this card.", "atk": 300, "def": 200,
          "card_prices": [{"cardmarket_price": "0.20"}]}]


def database(ep, q):
    if ep == "cardsetsinfo.php":
        return {"LOB-EN001": {"id": 89631139, "name": "Blue-Eyes White Dragon"}, "LOB-EN005": {"id": 40640057, "name": "Kuriboh"}}.get(q["setcode"], {"error": "x"})
    if q.get("atk"):
        return {"data": [c for c in CARDS if str(c["atk"]) == q["atk"] and str(c["def"]) == q["def"]]}
    return None


@pytest.fixture
def scanner(new_app):
    app = new_app(api=card_api(CARDS, extra=database))
    app.context.route("https://cdn.jsdelivr.net/**", lambda r: r.fulfill(
        status=200, content_type="application/javascript", headers={"Access-Control-Allow-Origin": "*"}, body=FAKE_TESSERACT))
    app.open()
    app.js("document.getElementById('language').value = 'EN'")
    return app


def scan(app, ocr, cropped=True):
    """Erkennung wie nach einem Foto; liefert (Name, Quelle, gelesene Bereiche)."""
    app.js(CARD, None)
    app.js("(o) => { window.__ocr = o.ocr; window.__ocrCalls = []; window.__ocrFull = !o.cropped }", {"ocr": ocr, "cropped": cropped})
    found = app.js("(cropped) => identifyCard(window.__card, cropped, { status: 'none', candidates: [] }, () => {})"
                   ".then(c => [c.name, c.nameSource])", cropped)
    return found[0], found[1], app.js("window.__ocrCalls")


def test_set_code_reicht(scanner):
    name, source, calls = scan(scanner, {"code": [{"text": "LOB-EN001", "confidence": 90}]})
    assert (name, source) == ("Blue-Eyes White Dragon", "Set-Code")
    assert calls == ["code"], "danach wird nichts mehr gelesen"


def test_set_code_unlesbar_dann_kartennummer(scanner):
    unreadable = [{"text": "L0B~E", "confidence": 30}] * 3
    name, source, calls = scan(scanner, {"code": unreadable, "passcode": [{"text": "89631139", "confidence": 80}]})
    assert (name, source) == ("Blue-Eyes White Dragon", "Kartennummer")
    assert calls == ["code", "code", "code", "passcode"], "alle Aufbereitungen des Set-Codes, dann die Kartennummer"


def test_nur_der_name_ist_lesbar(scanner):
    name, source, calls = scan(scanner, {"name": [{"text": "Dark Magician", "confidence": 91}]})
    assert (name, source) == ("Dark Magician", "Texterkennung, unsicher")
    assert calls[-1] == "name"


def test_name_mit_zu_wenig_sicherheit_wird_verworfen(scanner):
    name, _, calls = scan(scanner, {"name": [{"text": "Dark Magician", "confidence": 30}] * 4})
    assert name == ""
    assert calls.count("name") == 4


def test_ganzes_foto_set_code(scanner):
    name, source, _ = scan(scanner, {"full": [{"text": "KURIBOH\nLOB-DE005\nATK/300 DEF/200", "confidence": 70}]}, cropped=False)
    assert (name, source) == ("Kuriboh", "Set-Code")


def test_ganzes_foto_kartentext(scanner):
    text = "BLUE-EYES\nThis legendary dragon is a powerful engine of destruction. Virtually invincible, very few have\nATK/3000 DEF/2500"
    name, source, _ = scan(scanner, {"full": [{"text": text, "confidence": 70}]}, cropped=False)
    assert (name, source) == ("Blue-Eyes White Dragon", "Kartentext")


def test_bilderkennung(new_app):
    arts = [(1000 + i, artwork(i)) for i in range(5)]
    index = card_index(arts)
    app = new_app()
    app.context.route("**/data/card-index.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(index)))
    app.open()

    # Bild Nr. 3 auf der Karte → sicher erkannt, Abstand fast 0 (Python und JavaScript rechnen gleich)
    app.js(CARD, png(arts[3][1]))
    result = app.js("recognizeArtwork(window.__card)")
    assert result["status"] == "strong"
    assert (result["best"]["id"], result["best"]["name"]) == (1003, "Karte 1003")
    assert result["best"]["distance"] < 0.05

    # leicht verschoben fotografiert → wird über die Versatz-Suche trotzdem gefunden
    app.js(CARD.replace("g.drawImage(img, 82, 181)", "g.drawImage(img, 92, 196)"), png(arts[3][1]))
    assert app.js("recognizeArtwork(window.__card).then(r => r.best?.id)") == 1003

    # unbekanntes Bild → keine Karte (lieber nichts als Zufall)
    app.js(CARD, png(artwork(99)))
    assert app.js("recognizeArtwork(window.__card).then(r => r.status)") == "none"

    # Karte zu klein für einen Fingerabdruck
    app.js("(() => { const c = document.createElement('canvas'); c.width = 20; c.height = 29; window.__card = c })()")
    assert app.js("recognizeArtwork(window.__card).then(r => r.status)") == "too-small"


def test_bilderkennung_alternatives_artwork(new_app):
    # Karte 2000 gibt es mit zwei Artworks (Bild-IDs 2000 und 2001), dazu eine andere Karte
    index = card_index([(2000, artwork(10)), (2000, artwork(11), 2001), (3000, artwork(12))])
    app = new_app()
    app.context.route("**/data/card-index.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(index)))
    app.open()
    found = "recognizeArtwork(window.__card).then(r => [r.status, r.best?.id, r.best?.imageId])"
    app.js(CARD, png(artwork(11)))
    assert app.js(found) == ["strong", 2000, 2001]  # richtige Karte und das getroffene Artwork
    app.js(CARD, png(artwork(10)))
    assert app.js(found) == ["strong", 2000, 2000]


def test_bilddatenbank_fehlt_oder_ist_veraltet(new_app):
    app = new_app()
    app.context.route("**/data/card-index.json", lambda r: r.fulfill(status=200, content_type="application/json",
                                                                       body=json.dumps({"fpVersion": 1, "count": 0})))
    app.open()
    app.js(CARD, None)
    assert app.js("recognizeArtwork(window.__card).then(r => r.status)") == "unavailable"


# Android: Google-Texterkennung nachgestellt, Ergebnis aus window.__mlkit
NATIVE_OCR = """window.__mlkit = { text: '', lines: [] };
window.Capacitor = { isNativePlatform: () => true, Plugins: { CardOcr: {
  recognize: async () => ({ width: 686, height: 1000, ...window.__mlkit }) } } };"""


def native_scanner(new_app, tesseract=True):
    app = new_app(init=NATIVE_OCR, api=card_api(CARDS, extra=database))
    app.context.route("https://cdn.jsdelivr.net/**", (lambda r: r.fulfill(
        status=200, content_type="application/javascript", headers={"Access-Control-Allow-Origin": "*"}, body=FAKE_TESSERACT))
        if tesseract else (lambda r: r.abort()))
    app.open()
    app.js("document.getElementById('language').value = 'EN'")
    return app


def native_scan(app, mlkit, ocr=None):
    app.js(CARD, None)
    app.js("(o) => { window.__mlkit = o.mlkit; window.__ocr = o.ocr; window.__ocrCalls = []; window.__ocrFull = false }",
           {"mlkit": mlkit, "ocr": ocr or {}})
    return app.js("identifyCard(window.__card, true, { status: 'none', candidates: [] }, () => {})"
                  ".then(c => ({ name: c.name, source: c.nameSource, edition: c.edition ?? null, engine: c.raw?.engine ?? null }))")


def test_android_auflage_nur_mit_schriftzug(new_app):
    app = native_scanner(new_app)
    found = native_scan(app, {"text": "LOB-EN001", "lines": [{"text": "LOB-EN001", "x": 500, "y": 700, "w": 120, "h": 20}]})
    assert found == {"name": "Blue-Eyes White Dragon", "source": "Set-Code", "edition": "unknown", "engine": "mlkit"}
    found = native_scan(app, {"text": "LOB-EN001\n1st Edition", "lines": [{"text": "LOB-EN001 1st Edition", "x": 400, "y": 700, "w": 300, "h": 20}]})
    assert found["edition"] == "first"


def test_android_liest_nichts_dann_tesseract(new_app):
    app = native_scanner(new_app)
    found = native_scan(app, {"text": "", "lines": []}, {"code": [{"text": "LOB-EN005", "confidence": 90}]})
    assert found["name"] == "Kuriboh" and found["source"] == "Set-Code"
    assert app.js("window.__ocrCalls")[0] == "code"  # Tesseract hat übernommen


def test_android_liest_nichts_und_tesseract_fehlt(new_app):
    # offline: kein Fehler, sondern „nichts erkannt“ – wie vorher
    app = native_scanner(new_app, tesseract=False)
    found = native_scan(app, {"text": "", "lines": []})
    assert found == {"name": "", "source": "", "edition": "unknown", "engine": "mlkit"}
