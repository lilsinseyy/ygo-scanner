import os, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
import json
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse, parse_qs
LOB=[{"id":1000+i,"name":f"Karte {i}","archetype":"Blue-Eyes" if i<3 else None,"card_prices":[{"cardmarket_price":"1.50"}],
      "card_sets":[{"set_name":"Legend of Blue Eyes White Dragon","set_code":f"LOB-EN{i:03d}","set_rarity":"Common"}]} for i in range(1,6)]
def api(route):
    u=urlparse(route.request.url); q={k:v[0] for k,v in parse_qs(u.query).items()}; ep=u.path.split('/')[-1]
    H={"Access-Control-Allow-Origin":"*"}; ok=lambda d: route.fulfill(status=200,headers=H,content_type="application/json",body=json.dumps(d))
    if ep=='checkDBVer.php': return ok([{"last_update":"2026-11-28"}])
    if ep=='cardsets.php': return ok([{"set_name":"Legend of Blue Eyes White Dragon","set_code":"LOB","num_of_cards":5,"tcg_date":"2002-03-08"}])
    if q.get('cardset'): return ok({"data":LOB})
    if q.get('archetype'): return ok({"data":[c for c in LOB if c['archetype']]+[{"id":9}]*7})
    if 'id' in q:
        ids=[int(x) for x in q['id'].split(',')]; return ok({"data":[c for c in LOB if c['id'] in ids]})
    return route.fulfill(status=400,headers=H,body='{}')
with sync_playwright() as p:
    b=p.chromium.launch(**LAUNCH)
    ctx=b.new_context(locale="de-DE", viewport={"width":390,"height":844},service_workers="block",accept_downloads=True)
    pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body='')); pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=''))
    pg.goto(BASE + "/index.html")
    pg.evaluate("""localStorage.setItem('ygo.collection', JSON.stringify([
      {id:'a',name:'Karte 1',code:'LOB-DE001',cardId:1001,quantity:2,price:1},
      {id:'b',name:'Karte 2',code:'LOB-DE002',cardId:1002,quantity:1,price:1},
      {id:'c',name:'Dunkler Magier',quantity:1}]))""")
    pg.reload(); pg.wait_for_timeout(500)
    # Synthetische Karte: dunkler Hintergrund, Karte 600x870 bei x=100, Bildrahmen links 30px, rechts 60px
    pg.evaluate("""(()=>{const c=document.createElement('canvas');c.width=800;c.height=1070;const g=c.getContext('2d');
      g.fillStyle='#111';g.fillRect(0,0,800,1070);g.fillStyle='#d9b45a';g.fillRect(100,100,600,870);
      g.fillStyle='#3060a0';g.fillRect(130,140,510,770);session.lastScanFull=c.toDataURL('image/jpeg',0.95);})()""")
    pg.click("#tab-scan"); pg.click("#sub-echtheit"); pg.click("#viewGrading"); pg.wait_for_timeout(800)
    print("Grading:", pg.inner_text("#gradingResult").replace("\n"," | "))
    print("Estimate:", pg.inner_text("#gradingEstimate").replace("\n"," | "))
    print("Lines:", pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(grading.sides.front.lines).map(([k,v])=>[k,Math.round(v*1000)/1000])))"))
    print("Ecken:", pg.locator("#cornerZoom canvas").count())
    # Linie ziehen
    box=pg.locator('[data-line="iR"]').bounding_box(); pg.mouse.move(box['x']+14, box['y']+100); pg.mouse.down(); pg.mouse.move(box['x']+14+20, box['y']+100, steps=4); pg.mouse.up()
    print("nach Ziehen:", pg.inner_text("#gradingResult").split("\n")[0])
    pg.select_option('select[data-cond="corners"]','light'); print("mit Ecken:", pg.inner_text("#gradingEstimate").split("\n")[0])
    pg.evaluate("session.lastLookup={name:'Karte 1',cardId:1001}"); pg.click("#gradingSave"); pg.wait_for_timeout(200)
    print("Toast:", pg.text_content("#toast"))
    print("gespeichert:", pg.evaluate("JSON.stringify(getCollection().find(e=>e.id==='a').grading)"))
    # Sammlung
    pg.click("#tab-sammlung"); print("Badge Liste:", pg.locator("#collectionList .auth-badge").all_inner_texts())
    pg.evaluate("PhotoDB.set('a','data:image/jpeg;base64,/9j/4AAQ')"); pg.wait_for_timeout(100)
    pg.click("#viewBinder"); pg.wait_for_timeout(400)
    print("Ordner:", pg.locator(".pocket").count(), "img", pg.locator(".pocket img").count(), "leer", pg.locator(".pocket.empty").count(), pg.text_content("#binderPageLabel"), "| filters hidden?", pg.is_hidden("#collectionFilters"))
    pg.click("#viewProgress"); pg.wait_for_timeout(1200)
    print("Badges done:", pg.locator(".badge.done").all_inner_texts())
    print("Sets:", pg.inner_text("#setProgress").replace("\n"," | "))
    print("Archetypen:", pg.inner_text("#archetypeProgress").replace("\n"," | "))
    pg.click('[data-set="LOB"]'); pg.wait_for_timeout(800)
    pg.click('[data-set-mode="missing"]'); pg.wait_for_timeout(500)
    print("Fehlend:", pg.inner_text("#missingBox").replace("\n"," | "))
    pg.click('[data-wish="003"]'); pg.wait_for_timeout(200); print("Toast:", pg.text_content("#toast"))
    pg.click('[data-wish-all]'); pg.wait_for_timeout(200); print("Toast:", pg.text_content("#toast"))
    print("Wunsch:", pg.evaluate("getCollection().filter(e=>e.collectionId==='wishlist').map(e=>e.code)"))
    # Backup mit Fotos
    with pg.expect_download() as d: pg.evaluate("backupNow()")
    data=json.load(open(d.value.path())); print("Backup photos:", list(data.get('photos',{}).keys()))
    # Löschen entfernt Foto
    pg.click("#viewList"); pg.click('#collectionList button[data-action="delete"][data-id="a"]'); pg.wait_for_timeout(200)
    print("Foto nach Löschen:", pg.evaluate("PhotoDB.get('a')"))
    print("errors:", errs)
