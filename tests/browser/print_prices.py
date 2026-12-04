"""Preis je Ausgabe: Seltenheit wählen, „ab“- und „≈“-Preise in Abfrage, Sammlung und Kartenansicht."""
import os, json
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

MAMS = lambda rarity, usd="0": {"set_name": "Magnificent Maestros", "set_code": "MAMS-EN008", "set_rarity": rarity, "set_price": usd}
RED_NOVA = {"id": 65541655, "name": "Red Nova Dragon - Burning Soul", "type": "Synchro Monster",
            "card_prices": [{"cardmarket_price": "0.02", "tcgplayer_price": "0.34"}],
            "card_sets": [MAMS("Grand Master Rare"), MAMS("Starlight Rare"), MAMS("Ultra Rare")]}

def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}; ep = u.path.split('/')[-1]
    H = {"Access-Control-Allow-Origin": "*"}; ok = lambda d: route.fulfill(status=200, headers=H, content_type="application/json", body=json.dumps(d))
    if ep == "checkDBVer.php": return ok([{"last_update": "2026-11-28"}])
    if q.get("banlist"): return ok({"data": []})
    if ep == "cardsets.php": return ok([])
    if q.get("fname", "").lower().startswith("red nova"): return ok({"data": [RED_NOVA]})
    return route.fulfill(status=400, headers=H, body="{}")

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html")
    pg.evaluate("localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))")
    pg.reload(); pg.wait_for_timeout(500)

    # Abfrage mit Setnummer: es gibt sie in drei Seltenheiten
    pg.evaluate("lookupPrice('Red Nova Dragon - Burning Soul', 'EN', extractSetCode('MAMS-EN008'))")
    pg.click("#tab-scan"); pg.click("#sub-preis"); pg.wait_for_selector("#priceResult .rarity-pick")
    pick = lambda: pg.evaluate("[...document.querySelectorAll('#priceResult [data-print]')].map(b => b.textContent + (b.ariaPressed === 'true' ? '*' : ''))")
    info = lambda: pg.inner_text("#priceResult .print-info").replace("\n", " | ")
    print("Seltenheiten:", pick())
    print("Häufigste:", info(), "|", json.dumps(pg.evaluate("[session.lastLookup.rarity, session.lastLookup.price, session.lastLookup.priceKind]")))
    pg.click("#priceResult [data-print]:has-text('Grand Master Rare')")
    print("Gewählt:", pick())
    print("Teure Seltenheit:", info(), "|", json.dumps(pg.evaluate("[session.lastLookup.rarity, session.lastLookup.price, session.lastLookup.priceKind]")))

    # übernehmen → Sammlung zeigt „ab“, Kartenansicht auch
    pg.evaluate("addToCollection(session.lastLookup)")
    print("Eintrag:", json.dumps(pg.evaluate("(e => [e.rarity, e.price, e.priceKind])(getCollection()[0])")))
    pg.click("#tab-sammlung"); pg.wait_for_timeout(300)
    print("Liste:", pg.inner_text("#collectionList .card-value small"))
    pg.click("#viewBinder"); pg.wait_for_timeout(600)
    pg.click("#binderGrid .pocket"); pg.wait_for_timeout(500)
    print("Ansicht:", pg.text_content("#cardViewerMeta"))
    pg.click("#cardViewerClose")

    # manueller Preis ersetzt den unsicheren
    pg.evaluate("(() => { const c = getCollection(); Object.assign(c[0], sanitizeEntry({ ...c[0], price: 150, priceManual: true })); saveCollection(c) })()")
    print("Manuell:", json.dumps(pg.evaluate("(e => [e.price, e.priceKind, e.priceManual])(getCollection()[0])")))
    print("errors:", errs)
    b.close()
