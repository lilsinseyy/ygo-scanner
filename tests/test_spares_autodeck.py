"""Stempelkarte je Set, doppelte Karten (markieren mit Aufteilen) und Deck aus der Sammlung."""
import os, json
from urllib.parse import urlparse, parse_qs
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

H = {"Access-Control-Allow-Origin": "*"}
def card(cid, name, num, typ="Normal Monster", frame="normal", arch="Blue-Eyes", views=0, price="1.00"):
    return {"id": cid, "name": name, "type": typ, "frameType": frame, "archetype": arch,
            "card_sets": [{"set_name": "Legend of Blue Eyes White Dragon", "set_code": f"LOB-EN{num}", "set_rarity": "Common"}],
            "card_prices": [{"cardmarket_price": price}], "misc_info": [{"views": views}]}
LOB = [card(1, "Blue-Eyes White Dragon", "001", views=900, price="20.00"), card(2, "Mystical Elf", "002", arch=None),
       card(3, "Hitotsu-Me Giant", "003", arch=None), card(4, "Flame Swordsman", "004", arch=None), card(5, "Skull Servant", "005", arch=None)]
ARCH = [card(1, "Blue-Eyes White Dragon", "001", views=900),
        card(10, "Blue-Eyes Alternative White Dragon", "010", typ="Effect Monster", frame="effect", views=800),
        card(11, "The Melody of Awakening Dragon", "011", typ="Spell Card", frame="spell", views=700),
        card(12, "Sage with Eyes of Blue", "012", typ="Tuner Monster", frame="effect", views=600),
        card(13, "Blue-Eyes Twin Burst Dragon", "013", typ="Fusion Monster", frame="fusion", views=500),
        card(14, "Blue-Eyes Spirit Dragon", "014", typ="Synchro Monster", frame="synchro", views=400)]
STAPLE = [card(20, "Ash Blossom & Joyous Spring", "020", typ="Effect Monster", frame="effect", arch=None)]

def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}; ep = u.path.split("/")[-1]
    ok = lambda d: route.fulfill(status=200, headers=H, content_type="application/json", body=json.dumps(d))
    if ep == "cardsets.php": return ok([{"set_name": "Legend of Blue Eyes White Dragon", "set_code": "LOB", "num_of_cards": 5, "tcg_date": "2002-03-08"}])
    if q.get("cardset"): return ok({"data": LOB})
    if q.get("archetype") == "Blue-Eyes": return ok({"data": ARCH})
    if q.get("name"): return ok({"data": STAPLE})
    if q.get("banlist"): return ok({"data": []})
    return route.fulfill(status=400, headers=H, body="{}")

def entry(i, name, code, qty, cid, price, arch="", **kw):
    return {"id": i, "name": name, "code": code, "rarity": "Common", "quantity": qty, "cardId": cid, "price": price, "archetype": arch, "added": "2026-03-10T10:00:00.000Z", **kw}

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://db.ygoprodeck.com/**", api)
    pg.route("https://images.ygoprodeck.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [
        entry("a", "Blue-Eyes White Dragon", "LOB-DE001", 2, 1, 20, "Blue-Eyes"),
        entry("b", "Mystical Elf", "LOB-DE002", 4, 2, 0.5),
        entry("c", "Hitotsu-Me Giant", "LOB-DE003", 1, 3, 0.3),
        entry("d", "Ash Blossom & Joyous Spring", "MP19-DE016", 2, 20, 8),
        entry("e", "Sage with Eyes of Blue", "SDWD-DE006", 1, 12, 0.4, "Blue-Eyes"),
        entry("f", "Blue-Eyes Twin Burst Dragon", "LDS2-DE019", 1, 13, 1.5, "Blue-Eyes"),
    ]
    decks = [{"id": "d1", "name": "Weiß", "main": [{"id": 1, "name": "Blue-Eyes White Dragon", "qty": 2}], "extra": [], "side": []}]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)}));
      localStorage.setItem('ygo.decks', JSON.stringify({json.dumps(decks)}));
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(900)

    # ---------- Stempelkarte ----------
    pg.click("#tab-sammlung"); pg.click("#viewProgress"); pg.wait_for_timeout(800)
    pg.click('[data-set="LOB"]'); pg.wait_for_timeout(800)
    print("Stempel:", pg.evaluate("[document.querySelectorAll('.stamp').length, document.querySelectorAll('.stamp.owned').length, document.querySelectorAll('.stamp.missing').length]"))
    print("Kopf:", pg.inner_text(".missing-head small"))
    pg.click('.stamp.missing[data-stamp="004"]'); pg.wait_for_timeout(300)
    print("Gewünscht:", pg.evaluate("[document.querySelector('[data-stamp=\"004\"]').classList.contains('wished'), getCollection().filter(e => e.collectionId === WISHLIST).map(e => e.name)]"))
    pg.click('.stamp.owned[data-stamp="001"]'); pg.wait_for_timeout(500)
    print("Große Ansicht:", pg.evaluate("[cardViewer.open, cardViewerName.textContent]"))
    pg.click("#cardViewerClose"); pg.wait_for_timeout(200)
    pg.click('[data-set-mode="missing"]'); pg.wait_for_timeout(500)
    print("Nur fehlende:", pg.evaluate("[document.querySelectorAll('.stamp').length, document.querySelectorAll('.missing-list li').length, load('ygo.setBoxMode')]"))

    # ---------- Doppelte ----------
    pg.click("#tab-handel"); pg.wait_for_timeout(300)
    print("Doppelt:", pg.evaluate("spareGroups().map(g => [g.name, g.total, g.kept, g.spare])"))
    print("Summe:", pg.inner_text("#spareSummary"))
    pg.click("#spareMarkTrade"); pg.wait_for_timeout(300)
    print("Markiert:", pg.evaluate("getCollection().filter(e => e.name === 'Mystical Elf').map(e => [e.quantity, e.mark]).sort()"))
    print("Toast:", pg.inner_text("#toast") if pg.query_selector("#toast") else "")
    pg.select_option("#spareKeep", "3"); pg.wait_for_timeout(300)
    print("Playset:", pg.evaluate("spareGroups().map(g => [g.name, g.spare])"))
    pg.select_option("#spareKeep", "1"); pg.wait_for_timeout(200)
    pg.click('button[data-spare="id:20"][data-mark="sell"]'); pg.wait_for_timeout(300)
    print("Einzeln:", pg.evaluate("getCollection().filter(e => e.cardId === 20).map(e => [e.quantity, e.mark]).sort()"))
    print("Deckbedarf zählt verkaufte nicht:", pg.evaluate("ownedCount({ id: 20, name: 'Ash Blossom & Joyous Spring' }, getCollection())"))

    # ---------- Deck aus Sammlung ----------
    pg.click("#tab-decks"); pg.wait_for_timeout(300)
    pg.click("#autoDeckOpen"); pg.wait_for_timeout(1200)
    print("Archetypen:", pg.evaluate("[...document.querySelectorAll('#autoDeckList button[data-archetype]')].map(b => b.dataset.archetype)"))
    pg.click('#autoDeckList button[data-archetype="Blue-Eyes"]'); pg.wait_for_timeout(1500)
    deck = pg.evaluate("getDecks().find(d => d.name.includes('Blue-Eyes'))")
    print("Deck:", deck["name"], [(c["name"], c["qty"]) for c in deck["main"]], [(c["name"], c["qty"]) for c in deck["extra"]])
    print("Editor offen:", pg.evaluate("[!deckEditor.hidden, deckName.value]"))
    print("Fehlend:", pg.evaluate("missingCards(getDecks().find(d => d.name.includes('Blue-Eyes'))).map(c => [c.name, c.missing])"))
    b.close()
print("errors:", errs)
