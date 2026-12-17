"""Teilen per QR-Code/Link: Tauschkarten, Wunschliste und Deck von Person A, eingelesen von
Person B (App, Kamera) und Person C (Browser, Link). Beschädigte Codes werden erkannt."""
import base64
import json

from playwright.sync_api import expect

from app import card_api

try:
    import cv2
    import numpy as np
except ImportError:
    cv2 = None

CARDS = [{"id": cid, "name": name, "type": typ, "frameType": "fusion" if "Fusion" in typ else "normal", "card_prices": [{"cardmarket_price": "1.00"}]}
         for cid, name, typ in [(46986414, "Dark Magician", "Normal Monster"), (55144522, "Pot of Greed", "Spell Card"),
                                (89631139, "Blue-Eyes White Dragon", "Normal Monster"), (23995346, "Blue-Eyes Ultimate Dragon", "Fusion Monster")]]
A_STORAGE = {
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
    "ygo.collection": [{"id": "t1", "name": "Dunkler Magier", "cardId": 46986414, "code": "SDY-DE006", "quantity": 2, "mark": "trade"},
                       {"id": "t2", "name": "Selbstgemachte Karte", "quantity": 1, "mark": "trade"},
                       {"id": "w1", "name": "Blauäugiger w. Drache", "cardId": 89631139, "quantity": 1, "collectionId": "wishlist"}],
    "ygo.decks": [{"id": "d1", "name": "Drachen", "main": [{"id": 89631139, "name": "BEWD", "qty": 3}, {"id": 55144522, "name": "Topf", "qty": 1}],
                   "extra": [{"id": 23995346, "name": "BEUD", "qty": 1}], "side": []}],
}
B_STORAGE = {
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
    "ygo.collection": [{"id": "x1", "name": "Dunkler Magier", "cardId": 46986414, "quantity": 1, "collectionId": "wishlist"},
                       {"id": "x2", "name": "Blauäugiger w. Drache", "cardId": 89631139, "quantity": 3}],
}
# Android-Kamera liest den QR-Code: liefert window.__qr (Startwert wird eingesetzt)
NATIVE = ("window.__qr = %s; window.Capacitor = { isNativePlatform: () => true, Plugins: {"
          "CardOcr: { recognize: async () => ({ text: '', lines: [] }), scanQr: async () => ({ codes: [window.__qr] }) },"
          "Share: { share: async (o) => { window.__shared = o } },"
          "Filesystem: { writeFile: async () => ({ uri: 'x' }), readFile: async () => { throw new Error('x') } } } };")


def read_qr(png):
    if cv2 is None:
        return None
    img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_GRAYSCALE)
    return cv2.QRCodeDetector().detectAndDecode(img)[0] or cv2.QRCodeDetectorAruco().detectAndDecode(img)[0]


def test_teilen_per_qr_und_link(new_app):
    api = card_api(CARDS)
    # Person A zeigt Tauschkarten, Wunschliste und Deck
    a = new_app(api=api).open(A_STORAGE)
    a.tab("handel")
    a.page.click("#viewTrade")
    a.page.click("#qrTrade")
    expect(a.page.locator("#qrBox canvas")).to_be_visible()
    trade_link = a.js("currentShareLink")
    assert trade_link.startswith("https://lilsinseyy.github.io/ygo-scanner/#s=")
    png = base64.b64decode(a.js("document.querySelector('#qrBox canvas').toDataURL().split(',')[1]"))
    if cv2 is not None:
        assert read_qr(png) == trade_link, "der gezeigte QR-Code enthält den Link"
    a.page.click("#qrClose")
    a.page.click("#qrWish")
    a.wait(f"currentShareLink !== {json.dumps(trade_link)}")
    wish_link = a.js("currentShareLink")
    a.page.click("#qrClose")
    a.tab("decks")
    a.js("openDeck('d1')")
    a.menu("#deckMenu", "#deckQr")
    a.wait(f"currentShareLink !== {json.dumps(wish_link)}")
    deck_link = a.js("currentShareLink")
    assert len(deck_link) < 300, "kurz genug für einen gut lesbaren QR-Code"
    assert a.js("unpackPayload(currentShareLink).then(d => [d.t, d.n, d.m.length, d.e.length])") == ["d", "Drachen", 4, 1]

    # Person B (App) liest die Tauschkarten von A ein
    b = new_app(api=api, init=NATIVE % json.dumps(trade_link)).open(B_STORAGE)
    b.tab("handel")
    b.page.click("#viewTrade")
    b.page.set_input_files("#qrScanTrade", files=[{"name": "qr.png", "mimeType": "image/png", "buffer": png}])
    expect(b.page.locator("#importTitle")).to_have_text("Geteilte Tauschkarten")
    expect(b.page.locator("#importInfo")).to_have_text("2 Karten werden angeboten – 1 davon steht auf deiner Wunschliste.")
    expect(b.page.locator("#importList li.hit")).to_have_count(1)
    b.page.click("[data-import='trade']")
    assert b.wait("getTrade().get.length && getTrade().get.map(i => i.name)") == ["Dunkler Magier"]
    # Wunschliste von A: B hat den gesuchten Drachen
    b.js(f"window.__qr = {json.dumps(wish_link)}")
    b.page.set_input_files("#qrScanTrade", files=[{"name": "qr.png", "mimeType": "image/png", "buffer": png}])
    expect(b.page.locator("#importInfo")).to_have_text("1 Karte wird gesucht – davon hast du eine.")
    b.page.click("[data-import='trade']")
    assert b.wait("getTrade().give.length && getTrade().give.map(i => [i.name, i.maxQty])") == [["Blauäugiger w. Drache", 3]]

    # Person C (Browser ohne App) öffnet den Deck-Link
    c = new_app(api=api).open({"ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    c.page.goto(c.base_url + "/index.html" + deck_link[deck_link.index("#"):])
    expect(c.page.locator("#importDialog")).to_be_visible()
    expect(c.page.locator("#importTitle")).to_have_text("Deck „Drachen“")
    c.page.click("[data-import='deck']")
    assert c.wait("getDecks().length && getDecks().map(d => [d.name, d.main.reduce((s, x) => s + x.qty, 0), d.extra.length])") == [["Drachen", 4, 1]]
    assert c.js("!location.hash.includes('#s=')"), "Link-Teil wird nach dem Übernehmen entfernt"
    assert c.js("unpackPayload('https://x/#s=AAAA').then(() => 'ok').catch(e => e.message)") == "Der Code ist beschädigt oder unvollständig."
