"""Erkennung über den Kartentext: Name und Set-Code sind unlesbar (Gold Secret Rare in doppelter Hülle),
Angriff/Verteidigung und Kartentext aber gut – nachgestellt mit den Zeilen eines echten Scanberichts."""
import base64
import json

from playwright.sync_api import expect

from app import SMALL_PHONE, card_api

# so hat die Google-Texterkennung die Karte gelesen: [Text, x, y, Breite, Höhe]
LINES = [["LICHT", 1112, 184, 69, 21], ["344080DACHE E", 216, 198, 974, 86], ["896340MIERA", 130, 1806, 452, 52],
         ["VPIDEGV!", 986, 1367, 191, 36], ["|DRACHE", 161, 1440, 227, 43],
         ["Dieser legendäre ce isteine mächtige Zerstörungsmaschine.", 161, 1484, 1055, 42],
         ["Er ist bucistablich besiegbar, nur wenige haben diese Furcht", 161, 1519, 1055, 45],
         ["einflößende Kreatu gesehen und lange genug gelebt, um davon", 168, 1562, 1050, 44],
         ["zu berichten.", 161, 1604, 215, 37], ["ATK/3000 DEF/2500", 732, 1723, 486, 50], ["AZOKI TAKAHASHI", 880, 1803, 333, 38]]
OCR = {"width": 1372, "height": 2000, "text": "\n".join(l[0] for l in LINES),
       "lines": [{"text": t, "x": x, "y": y, "w": w, "h": h} for t, x, y, w, h in LINES]}
NATIVE = ("window.Capacitor = { isNativePlatform: () => true, Plugins: { CardOcr: { recognize: async () => (%s) },"
          "Share: { share: async () => {} }, Filesystem: { writeFile: async () => ({ uri: 'x' }) } } };") % json.dumps(OCR)


def card(cid, name, desc):
    return {"id": cid, "name": name, "desc": desc, "atk": 3000, "def": 2500, "card_prices": [{"cardmarket_price": "2.00"}], "card_sets": []}


BEWD = card(89631139, "Blauäugiger w. Drache", "Dieser legendäre Drache ist eine mächtige Zerstörungsmaschine. Er ist buchstäblich unbesiegbar, "
            "nur wenige haben diese Furcht einflößende Kreatur gesehen und lange genug gelebt, um davon zu berichten.")
# andere Karten mit 3000/2500
OTHERS = [card(38517737, "Blauäugiger alternativer weißer Drache", "Kann nicht als Normalbeschwörung beschworen/gesetzt werden. Muss erst als "
               "Spezialbeschwörung (von deiner Hand) beschworen werden, indem du „Blauäugiger w. Drache“ in deiner Hand offenbarst."),
          card(53183600, "Blauäugiger Toon-Drache", "Kann nicht als Normalbeschwörung beschworen/gesetzt werden. Muss erst als Spezialbeschwörung "
               "beschworen werden, indem du 2 Monster als Tribut anbietest, solange du „Toon-Welt“ kontrollierst.")]
IMAGE = """(() => { const c = document.createElement('canvas'); c.width = 686; c.height = 1000; const g = c.getContext('2d');
  g.fillStyle = '#c8a050'; g.fillRect(0, 0, 686, 1000); g.fillStyle = '#2b5aa0'; g.fillRect(60, 180, 566, 500);
  return c.toDataURL('image/png').split(',')[1] })()"""


def stats_search(ep, q):
    if q.get("atk") == "3000" and q.get("def") == "2500":
        return {"data": [OTHERS[0], BEWD, OTHERS[1]]}
    return None


def test_karte_ueber_kartentext_erkannt(new_app):
    app = new_app(init=NATIVE, api=card_api([BEWD, *OTHERS], extra=stats_search), viewport=SMALL_PHONE).open(
        {"ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    pg = app.page
    pg.set_input_files("#imageInput", files=[{"name": "scan.png", "mimeType": "image/png", "buffer": base64.b64decode(app.js(IMAGE))}])
    expect(pg.locator("#scanReport")).to_be_visible(timeout=15_000)
    expect(pg.locator("#cardName")).to_have_value("Blauäugiger w. Drache")
    pg.click("#scanReport")
    expect(pg.locator("#scanReportSummary")).to_have_text("Erkannt: Blauäugiger w. Drache (über Kartentext)")
