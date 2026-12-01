import os, tempfile, json
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

EN = {46986414: "Dark Magician", 55144522: "Pot of Greed", 89631139: "Blue-Eyes White Dragon"}
def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}; ep = u.path.split('/')[-1]
    H = {"Access-Control-Allow-Origin": "*"}; ok = lambda d: route.fulfill(status=200, headers=H, content_type="application/json", body=json.dumps(d))
    if ep == "checkDBVer.php": return ok([{"last_update": "2026-11-28"}])
    if q.get("banlist"): return ok({"data": []})
    if ep == "cardsets.php": return ok([{"set_name": "Legend of Blue Eyes White Dragon", "set_code": "LOB", "num_of_cards": 126}, {"set_name": "Starter Deck: Yugi", "set_code": "SDY", "num_of_cards": 50}])
    if "id" in q: return ok({"data": [{"id": int(i), "name": EN[int(i)]} for i in q["id"].split(",") if int(i) in EN]})
    return route.fulfill(status=400, headers=H, body="{}")

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
    ctx.add_init_script("window.__shared=[];window.Capacitor={isNativePlatform:()=>true,Plugins:{Share:{share:async(o)=>{window.__shared.push(o)}},Filesystem:{writeFile:async()=>({uri:'x'}),readFile:async()=>{throw new Error('x')}}}};")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body="")); pg.route("https://www.googleapis.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html")
    month = pg.evaluate("new Date().toISOString().slice(0,7)")
    pg.evaluate(f"""localStorage.setItem('ygo.lastBackup', new Date().toISOString());
      localStorage.setItem('ygo.collection', JSON.stringify([
        {{id:'dm',name:'Dunkler Magier',code:'SDY-DE006',cardId:46986414,quantity:2,price:5,purchase:3,purchased:'{month}-02',location:'Ordner 1, Seite 2',mark:'sell',language:'DE',condition:'NM'}},
        {{id:'w1',name:'Topf der Gier',cardId:55144522,quantity:2,collectionId:'wishlist'}},
        {{id:'w2',name:'Blauäugiger w. Drache',code:'LOB-DE001',cardId:89631139,quantity:1,collectionId:'wishlist'}}]))""")
    pg.reload(); pg.wait_for_timeout(500)
    pg.click("#tab-sammlung"); pg.wait_for_timeout(200)
    info = pg.inner_text("#collectionList li:first-child .card-info").replace("\n", " | ")
    print("Liste:", "📍 Ordner 1, Seite 2" in info, "Gekauft für 3,00" in info and "+4,00" in info)
    pg.fill("#collectionSearch", "ordner 1"); pg.wait_for_timeout(150); print("Suche Lagerort:", pg.locator("#collectionList .card-entry").count()); pg.fill("#collectionSearch", "")
    # Gleiche Karte nochmal kaufen → Einkaufspreis gemittelt
    pg.evaluate("""(()=>{const c=getCollection();mergeInto(c,sanitizeEntry({id:newId(),name:'Dunkler Magier',code:'SDY-DE006',cardId:46986414,quantity:2,price:5,purchase:5,language:'DE',condition:'NM',mark:'sell'}));saveCollection(c)})()""")
    print("Gemittelt:", pg.evaluate("getCollection().find(e=>e.id==='dm').purchase"), pg.evaluate("getCollection().find(e=>e.id==='dm').quantity"))
    # Dialog: Felder
    pg.click('#collectionList button[data-action="edit"]'); pg.wait_for_timeout(150)
    print("Dialog:", pg.input_value("#fPurchase"), pg.input_value("#fLocation"), pg.locator("#locationList option").count())
    pg.fill("#fLocation", "Box Rot"); pg.click("#saveCard"); pg.wait_for_timeout(150)
    print("Lagerort geändert:", pg.evaluate("getCollection().find(e=>e.id==='dm').location"))
    # Verkaufen über „Verschieben“
    pg.click('#collectionList button[data-action="move"]'); pg.wait_for_timeout(150)
    pg.click("#moveSell"); pg.fill("#sellQty", "3"); pg.fill("#sellPrice", "6"); pg.click("#sellForm button[type=submit]"); pg.wait_for_timeout(200)
    print("Verkauf:", pg.evaluate("JSON.stringify(getSales().map(s=>[s.qty,s.price,s.purchase]))"), "Rest:", pg.evaluate("getCollection().find(e=>e.id==='dm').quantity"))
    print("Toast:", pg.text_content("#toastText"))
    # Bilanz + Budget
    pg.click("#viewValue"); pg.wait_for_timeout(300)
    pg.fill("#budgetInput", "10"); pg.press("#budgetInput", "Enter"); pg.locator("#budgetInput").blur(); pg.wait_for_timeout(200)
    print("Bilanz:", pg.inner_text("#balanceBox").replace("\n", " | "))
    print("Verkäufe:", pg.locator("#salesList li").count())
    # Cardmarket-Export
    pg.click("#viewList"); pg.click("#cmWantlist"); pg.wait_for_timeout(600)
    print("Wantlist:", json.dumps(pg.evaluate("window.__shared.at(-1).text"), ensure_ascii=False))
    pg.click("#cmSell"); pg.wait_for_timeout(600)
    print("Verkaufsliste:", json.dumps(pg.evaluate("window.__shared.at(-1).text.split('\\n').slice(0,2)"), ensure_ascii=False))
    # Backup enthält Verkäufe und stellt sie wieder her
    sales_in_backup = pg.evaluate("buildBackup().sales.length")
    pg.evaluate("(()=>{const b=buildBackup();localStorage.removeItem('ygo.sales');importBackupData(b)})()")
    print("Backup Verkäufe:", sales_in_backup, pg.evaluate("getSales().length"))
    print("errors:", errs)
