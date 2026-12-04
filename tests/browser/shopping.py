"""Einkaufs-Rechner: Karten per Serien-Scan, letztem Scan und Suche erfassen, Preise pro Karte
oder für alles, Bewertung gegen Cardmarket, Wunschliste/Deck-Bedarf, Kauf in die Sammlung."""
import os, json
from urllib.parse import urlparse, parse_qs
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

H = {"Access-Control-Allow-Origin": "*"}
def api(route):
    q = parse_qs(urlparse(route.request.url).query)
    if "Seltsam" in json.dumps(q):
        return route.fulfill(status=200, headers=H, content_type="application/json",
                             body=json.dumps({"data": [{"id": 777, "name": "Seltsame Karte", "card_prices": [{"cardmarket_price": "0"}]}]}))
    return route.fulfill(status=404, headers=H, body="{}")

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 360, "height": 780}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: d.accept())
    pg.route("https://db.ygoprodeck.com/**", api)
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [
        {"id": "w1", "name": "Dunkler Magier", "cardId": 46986414, "collectionId": "wishlist", "quantity": 1, "target": 15, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "k", "name": "Kuriboh", "cardId": 40640057, "quantity": 2, "price": 0.5, "added": "2026-11-01T10:00:00.000Z"},
    ]
    decks = [{"id": "d1", "name": "Blitz", "main": [{"id": 12580477, "name": "Raigeki", "qty": 3}], "extra": [], "side": []}]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)})); localStorage.setItem('ygo.decks', JSON.stringify({json.dumps(decks)}));
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(700)

    # Serien-Scan mit Ziel Einkaufsliste
    print("Ziel angeboten:", pg.evaluate("[...seriesTarget.options].some(o => o.value === SHOP_TARGET)"))
    pg.click("#tab-handel"); pg.click("#viewShop"); pg.wait_for_timeout(200)
    pg.click("#shopSeries"); pg.wait_for_timeout(300)
    print("Serie an:", pg.evaluate("[seriesMode.checked, seriesTarget.value, location.hash]"))
    look = lambda name, cid, price: f"session.lastLookup = {{ name: '{name}', cardId: {cid}, code: '', rarity: 'Common', language: 'DE', price: {price}, edition: 'unlimited' }}"
    pg.evaluate(f"{look('Raigeki', 12580477, 2)}; session.seriesArmed = true; seriesAdd(); session.seriesArmed = true; seriesAdd()")
    pg.evaluate(f"{look('Dunkler Magier', 46986414, 20)}; session.seriesArmed = true; seriesAdd()")
    print("Toast:", pg.inner_text("#toastText"))
    print("Sammlung unberührt:", pg.evaluate("getCollection().length"))
    # letzter Scan + Suche
    pg.click("#tab-handel"); pg.click("#viewShop"); pg.wait_for_timeout(200)
    pg.evaluate(look('Kuriboh', 40640057, 0.5)); pg.click("#shopScan")
    pg.fill("#shopSearch", "Seltsam"); pg.click("#shopSearchBtn"); pg.wait_for_timeout(600)
    pg.click("#shopResults [data-pick='0']"); pg.wait_for_timeout(200)
    print("Liste:", pg.evaluate("[...shopList.querySelectorAll('li strong')].map(s => s.textContent)"))
    print("Menge:", pg.evaluate("getShopping().items.map(i => i.qty)"))
    print("Marktwert:", pg.inner_text("#shopMarket"))
    print("Wunsch:", pg.inner_text("#shopWishInfo"))
    print("Ohne Preis:", pg.inner_text("#shopVerdict").replace("\n", " | "))

    # Einzelpreise
    def ask(name, value):
        uid = pg.evaluate(f"getShopping().items.find(i => i.name === '{name}').uid")
        pg.fill(f'[data-shop-ask="{uid}"]', value); pg.dispatch_event(f'[data-shop-ask="{uid}"]', "change"); pg.wait_for_timeout(150)
    ask("Dunkler Magier", "14"); ask("Raigeki", "3")
    print("Einzeln:", pg.inner_text("#shopVerdict").replace("\n", " | "))
    print("Badges:", pg.evaluate("[...shopList.querySelectorAll('.shop-badges')].map(s => s.textContent)"))
    print("Stufen:", pg.evaluate("[...shopList.querySelectorAll('li')].map(li => li.dataset.level ?? '-')"))
    ask("Raigeki", "8")
    print("Teuer:", pg.inner_text("#shopVerdict").replace("\n", " | "))

    # Gesamtpreis
    pg.fill("#shopBundle", "18,50"); pg.dispatch_event("#shopBundle", "change"); pg.wait_for_timeout(150)
    print("Gesamt:", pg.inner_text("#shopVerdict").split("\n")[0], pg.evaluate("[...shopPaid(getShopping()).values()].reduce((s, v, i) => s + v * getShopping().items[i].qty, 0).toFixed(2)"))
    print("Felder gesperrt:", pg.evaluate("[...document.querySelectorAll('[data-shop-ask]')].every(i => i.disabled)"))
    # Minus: eine Raigeki weniger
    uid = pg.evaluate("getShopping().items.find(i => i.name === 'Raigeki').uid")
    pg.click(f'[data-shop="dec"][data-uid="{uid}"]'); pg.wait_for_timeout(150)
    print("Weniger:", pg.evaluate("getShopping().items.find(i => i.name === 'Raigeki').qty"))

    pg.click("#shopBuy"); pg.wait_for_timeout(400)
    col = pg.evaluate("getCollection().map(e => [e.name, e.collectionId, e.quantity, e.purchase, e.purchased === localDay(), e.note])")
    print("Gekauft:", sorted(col))
    print("Leer:", pg.evaluate("[getShopping().items.length, getShopping().bundle, shopBuy.disabled]"))
    print("Passt:", pg.evaluate("shopSection.scrollWidth <= shopSection.clientWidth + 1"))
    b.close()
print("errors:", errs)
