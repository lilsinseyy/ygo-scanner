"""Seiten-Scan: Foto einer Ordnerseite mit 9 Taschen (leicht schräg, eine leer), Ecken finden,
alle Karten erkennen und mit Foto in die Sammlung übernehmen."""
import base64

from playwright.sync_api import expect

from app import card_api

CARDS = [{"id": 100 + i, "name": f"Karte Nummer {i}", "card_prices": [{"cardmarket_price": "1.25"}],
          "card_sets": [{"set_name": "SD5", "set_code": f"SD5-EN00{i}", "set_rarity": "Common"}]} for i in range(1, 10)]
# Texterkennung nachgestellt: liefert der Reihe nach die Setnummern der 8 belegten Taschen
NATIVE = """window.__n = 0; window.Capacitor = { isNativePlatform: () => true, Plugins: { CardOcr: { recognize: async () => {
  window.__n++; const k = [1, 2, 3, 4, 6, 7, 8, 9][window.__n - 1];
  return { width: 590, height: 860, text: 'X\\nSD5-DE00' + k, lines: [{ text: 'SD5-DE00' + k, x: 400, y: 600, w: 120, h: 20 }] } } },
  Filesystem: {}, Share: {} } };"""
# Ordnerseite 3×3, um 2° gedreht, Mitte leer
PAGE = """(() => { const c = document.createElement('canvas'); c.width = 2000; c.height = 2400; const g = c.getContext('2d');
  g.fillStyle = '#202020'; g.fillRect(0, 0, 2000, 2400); g.translate(1000, 1200); g.rotate(2 * Math.PI / 180); g.translate(-850, -1180);
  g.fillStyle = '#3a3a3a'; g.fillRect(-20, -20, 1740, 2400);
  for (let r = 0; r < 3; r++) for (let col = 0; col < 3; col++) { const x = col * 580, y = r * 790; g.fillStyle = '#555'; g.fillRect(x, y, 560, 770);
    if (r === 1 && col === 1) continue; g.fillStyle = '#c8a050'; g.fillRect(x + 15, y + 15, 530, 740);
    g.fillStyle = ['#2b5aa0', '#a03030', '#30a050'][(r + col) % 3]; g.fillRect(x + 40, y + 120, 480, 400);
    g.fillStyle = '#111'; g.font = '40px sans-serif'; g.fillText('Karte ' + (r * 3 + col + 1), x + 60, y + 80); }
  return c.toDataURL('image/jpeg', 0.9).split(',')[1] })()"""


def set_codes(ep, q):
    if ep != "cardsetsinfo.php":
        return None
    hit = next((c for c in CARDS if c["card_sets"][0]["set_code"] == q["setcode"]), None)
    return {"id": hit["id"], "name": hit["name"]} if hit else {"error": "x"}


def test_ordnerseite_scannen(new_app):
    app = new_app(init=NATIVE, api=card_api(CARDS, extra=set_codes)).open()
    pg = app.page
    status = pg.locator("#psStatus")
    pg.set_input_files("#pageScanInput", files=[{"name": "page.jpg", "mimeType": "image/jpeg", "buffer": base64.b64decode(app.js(PAGE))}])
    expect(status).to_have_text("Ziehe die vier Punkte auf die äußeren Ecken der 9 Karten, dann „Karten erkennen“.")
    quad = app.js("pageScan.quad")
    expected = [[0.102, 0.002], [0.954, 0.027], [0.914, 0.993], [0.063, 0.968]]  # Ecken der gedrehten Seite
    assert all(abs(q - e) < 0.02 for point, want in zip(quad, expected) for q, e in zip(point, want)), quad

    pg.click("#psRecognize")
    expect(status).to_have_text("Fertig: 8 erkannt, 1 leer.", timeout=20_000)
    assert app.js("pageScan.results.map(r => r.empty ? 'leer' : [r.name, r.code?.full, r.selected])") == [
        ["Karte Nummer 1", "SD5-DE001", True], ["Karte Nummer 2", "SD5-DE002", True], ["Karte Nummer 3", "SD5-DE003", True],
        ["Karte Nummer 4", "SD5-DE004", True], "leer", ["Karte Nummer 6", "SD5-DE006", True],
        ["Karte Nummer 7", "SD5-DE007", True], ["Karte Nummer 8", "SD5-DE008", True], ["Karte Nummer 9", "SD5-DE009", True]]

    pg.click("#psAdd")
    expect(pg.locator("#toastText")).to_have_text("8 Karten zu „Meine Sammlung“ hinzugefügt – mit Foto im Ordner.")
    assert len(app.collection()) == 8
    assert app.js("PhotoDB.keys().then(k => k.length)") == 8
