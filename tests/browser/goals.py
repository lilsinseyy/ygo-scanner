"""Sammelziele: Vorschläge, Ziele anlegen (Set, Archetyp, Deck, Wert), Fortschritt, fehlende und
günstige Karten, Wunschliste, Ziel erreicht (Meldung, Trophäe, Abzeichen), Ziel löschen."""
import os, json
from urllib.parse import urlparse, parse_qs
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

H = {"Access-Control-Allow-Origin": "*"}
def card(cid, name, num, price, arch=None):
    return {"id": cid, "name": name, "archetype": arch, "card_sets": [{"set_name": "Legend of Blue Eyes White Dragon", "set_code": f"LOB-EN{num:03d}", "set_rarity": "Common"}],
            "card_prices": [{"cardmarket_price": str(price)}]}
LOB = [card(1, "Blue-Eyes White Dragon", 1, 30, "Blue-Eyes"), card(2, "Hitotsu-Me Giant", 2, 0.2), card(3, "Flame Swordsman", 3, 0.5), card(4, "Skull Servant", 4, 4)]
BLUE = [LOB[0], {"id": 5, "name": "Blue-Eyes Alternative White Dragon", "card_prices": [{"cardmarket_price": "0.8"}]}, {"id": 6, "name": "Blue-Eyes Spirit Dragon", "card_prices": [{"cardmarket_price": "3"}]}]
def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    ok = lambda d: route.fulfill(status=200, headers=H, content_type="application/json", body=json.dumps(d))
    if u.path.endswith("cardsets.php"): return ok([{"set_name": "Legend of Blue Eyes White Dragon", "set_code": "LOB", "num_of_cards": 4, "tcg_date": "2002-03-08"}])
    if q.get("cardset"): return ok({"data": LOB})
    if q.get("archetype") == "Blue-Eyes": return ok({"data": BLUE})
    return route.fulfill(status=400, headers=H, body="{}")

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 360, "height": 780}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: d.accept())
    pg.route("https://db.ygoprodeck.com/**", api)
    pg.route("https://images.ygoprodeck.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [
        {"id": "a", "name": "Blauäugiger w. Drache", "cardId": 1, "code": "LOB-DE001", "archetype": "Blue-Eyes", "quantity": 1, "price": 30, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "b", "name": "Hitotsu-Me Giant", "cardId": 2, "code": "LOB-DE002", "quantity": 3, "price": 0.2, "added": "2026-11-01T10:00:00.000Z"},
    ]
    decks = [{"id": "d1", "name": "Flammen", "main": [{"id": 3, "name": "Flame Swordsman", "qty": 2, "price": 0.5}, {"id": 2, "name": "Hitotsu-Me Giant", "qty": 1}], "extra": [], "side": []}]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)})); localStorage.setItem('ygo.decks', JSON.stringify({json.dumps(decks)}));
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(700)
    pg.click("#tab-sammlung"); pg.click("#viewProgress"); pg.wait_for_timeout(1200)
    print("Leer-Hinweis:", pg.evaluate("!goalEmpty.hidden"))
    print("Vorschläge:", pg.evaluate("[...goalSuggest.children].map(b => b.textContent)"))

    # Vorschlag: Set
    pg.click("[data-goal-suggest='0']"); pg.wait_for_timeout(1000)
    row = lambda: pg.evaluate("[...goalList.querySelectorAll('.goal-row')].map(r => [r.querySelector('strong').textContent, r.querySelector('.progress-head small').textContent, [...r.querySelectorAll('.goal-hint')].map(h => h.textContent)])")
    print("Set-Ziel:", row())

    # Formular: Archetyp, Fehler, Deck, Wert
    pg.click("#goalNew"); pg.wait_for_timeout(300)
    print("Formular:", pg.evaluate("[goalForm.hidden, [...goalType.options].map(o => o.value), goalOptions.children.length > 0]"))
    pg.select_option("#goalType", "archetype"); pg.fill("#goalRef", "Quatsch"); pg.click("#goalAdd"); pg.wait_for_timeout(500)
    print("Fehler:", pg.inner_text("#goalError"))
    pg.fill("#goalRef", "Blue-Eyes"); pg.click("#goalAdd"); pg.wait_for_timeout(800)
    print("Formular zu:", pg.evaluate("goalForm.hidden"))
    pg.click("#goalNew"); pg.select_option("#goalType", "deck"); pg.wait_for_timeout(100)
    print("Deck-Auswahl:", pg.evaluate("[goalRef.hidden, goalDeck.hidden, [...goalDeck.options].map(o => o.textContent)]"))
    pg.click("#goalAdd"); pg.wait_for_timeout(600)
    pg.click("#goalNew"); pg.select_option("#goalType", "value"); pg.fill("#goalRef", "50"); pg.click("#goalAdd"); pg.wait_for_timeout(600)
    pg.click("#goalNew"); pg.select_option("#goalType", "value"); pg.fill("#goalRef", "50"); pg.click("#goalAdd"); pg.wait_for_timeout(300)
    print("Doppelt:", pg.inner_text("#toastText"))
    pg.click("#goalNew")  # schließen
    pg.wait_for_timeout(800)
    print("Ziele:", row())

    # Fehlende anzeigen, Wunschliste
    set_id = pg.evaluate("getGoals().find(g => g.type === 'set').id")
    pg.click(f"[data-goal-open='{set_id}']"); pg.wait_for_timeout(600)
    print("Fehlende:", pg.evaluate("[...goalList.querySelectorAll('.goal-missing li strong')].map(s => s.textContent)"))
    pg.click(".goal-missing [data-goal-wish='3']"); pg.wait_for_timeout(200)
    arch_id = pg.evaluate("getGoals().find(g => g.type === 'archetype').id")
    pg.click(f"[data-goal-wish-all='{arch_id}']"); pg.wait_for_timeout(200)
    print("Wunschliste:", pg.evaluate("getCollection().filter(e => e.collectionId === 'wishlist').map(e => e.name).sort()"))

    # Ziel erreicht: fehlende LOB-Karten kommen dazu
    pg.evaluate("""saveCollection([...getCollection(),
      sanitizeEntry({ name: 'Flame Swordsman', cardId: 3, code: 'LOB-DE003', quantity: 2, price: 0.5 }),
      sanitizeEntry({ name: 'Skull Servant', cardId: 4, code: 'LOB-DE004', quantity: 1, price: 4 })])""")
    pg.wait_for_timeout(1800)
    print("Meldung:", pg.inner_text("#toastText"))
    print("Erreicht:", pg.evaluate("getGoals().filter(g => g.done).map(g => [g.type, g.done === localDay()])"))
    pg.wait_for_timeout(800)
    print("Trophäe:", pg.evaluate("[...goalList.querySelectorAll('.goal-row.done strong')].map(s => s.textContent)"))
    print("Abzeichen:", pg.evaluate("[...badges.querySelectorAll('.badge.done')].some(b => b.textContent.includes('Erstes Sammelziel'))"))
    # Löschen
    pg.click(f"[data-goal-remove='{arch_id}']"); pg.wait_for_timeout(800)
    print("Gelöscht:", pg.evaluate("getGoals().map(g => g.type)"))
    print("Passt:", pg.evaluate("goalSection.scrollWidth <= goalSection.clientWidth + 1"))
    b.close()
print("errors:", errs)
