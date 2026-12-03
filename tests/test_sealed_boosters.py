import os, tempfile, json, datetime
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

day = lambda n: (datetime.date.today() + datetime.timedelta(days=n)).isoformat()
SETS = [{"set_name": "Zukunfts-Set", "set_code": "ZUK", "num_of_cards": 100, "tcg_date": day(10)},
        {"set_name": "Heute-Set", "set_code": "HEU", "num_of_cards": 60, "tcg_date": day(0)},
        {"set_name": "Legend of Blue Eyes White Dragon", "set_code": "LOB", "num_of_cards": 126, "tcg_date": "2002-03-08"}]
def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}; ep = u.path.split('/')[-1]
    H = {"Access-Control-Allow-Origin": "*"}; ok = lambda d: route.fulfill(status=200, headers=H, content_type="application/json", body=json.dumps(d))
    if ep == "checkDBVer.php": return ok([{"last_update": "2026-11-28"}])
    if q.get("banlist"): return ok({"data": []})
    if ep == "cardsets.php": return ok(SETS)
    return route.fulfill(status=400, headers=H, body="{}")

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html")
    pg.evaluate("localStorage.setItem('ygo.lastBackup', new Date().toISOString())"); pg.reload(); pg.wait_for_timeout(400)
    pg.click("#tab-sammlung")
    # Versiegeltes Produkt
    pg.click("#addSealed"); pg.wait_for_timeout(150)
    print("Dialog versiegelt:", pg.text_content("#fNameLabel"), pg.is_visible("#fProduct"), pg.is_visible("#fCode"), pg.is_visible("#fGradeCompany"))
    pg.fill("#fName", "Legend of Blue Eyes Display"); pg.select_option("#fProduct", "display"); pg.fill("#fPrice", "2500"); pg.click("#saveCard"); pg.wait_for_timeout(150)
    print("Versiegelt:", pg.evaluate("JSON.stringify(getCollection().map(e=>[e.kind,e.product,e.price]))"), pg.locator(".tag-sealed").all_inner_texts())
    # Gegradete Karte (zweimal, verschiedene Zertifikate → getrennte Einträge)
    for cert in ["12345678", "87654321"]:
        pg.click("#addManual"); pg.wait_for_timeout(150)
        print("Dialog Karte:", pg.is_visible("#fCode"), pg.is_visible("#fProduct"), "Note sichtbar vorher:", pg.is_visible("#fGrade"))
        pg.fill("#fName", "Dunkler Magier"); pg.select_option("#fGradeCompany", "PSA"); pg.fill("#fGrade", "10"); pg.fill("#fCert", cert); pg.fill("#fPrice", "300")
        pg.click("#saveCard"); pg.wait_for_timeout(150)
    print("Gegradet:", pg.evaluate("JSON.stringify(getCollection().filter(e=>e.gradeCompany).map(e=>[e.gradeCompany,e.grade,e.cert,e.quantity]))"))
    print("PSA-Link:", pg.locator("a.tag-graded").first.get_attribute("href"))
    print("Preis-Update überspringt:", pg.evaluate("getCollection().filter(e=>!e.priceManual && !e.gradeCompany && e.kind!=='sealed').length"))
    # Booster
    pg.click("#tab-handel"); pg.click("#viewBooster"); pg.wait_for_timeout(600)
    print("Kalender:", pg.inner_text("#releaseList").replace("\n", " | ")[:200])
    print("Set-Vorschläge:", pg.locator("#openingSets option").count())
    pg.fill("#openingSet", "Legend of Blue Eyes White Dragon"); pg.fill("#openingPacks", "3"); pg.fill("#openingCost", "12"); pg.click("#openingForm button[type=submit]"); pg.wait_for_timeout(200)
    print("Läuft:", pg.is_visible("#openingLive .opening.live"), "Formular weg:", pg.is_hidden("#openingForm"))
    pg.evaluate("addToCollection({name:'Blauäugiger w. Drache',code:'LOB-DE001',rarity:'Ultra Rare',price:20,language:'DE',edition:'unlimited',collectionId:'main'})")
    pg.evaluate("addToCollection({name:'Kuriboh',code:'LOB-DE010',rarity:'Common',price:0.2,language:'DE',edition:'unlimited',collectionId:'main'})")
    pg.evaluate("addToCollection({name:'Topf',code:'LOB-DE011',rarity:'Common',price:0.1,language:'DE',edition:'unlimited',collectionId:'wishlist'})")
    pg.wait_for_timeout(200)
    print("Öffnung:", pg.inner_text("#openingLive .opening-nums").replace("\n", " "), "|", pg.inner_text("#openingLive .rarity-list"))
    pg.click("[data-opening='end']"); pg.wait_for_timeout(200)
    print("Toast:", pg.text_content("#toastText"))
    print("Verlauf:", pg.text_content(".opening-total"))
    print("Backup:", pg.evaluate("buildBackup().openings.length"))
    print("errors:", errs)
