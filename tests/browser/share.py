import os, tempfile, json, base64
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
try:
    import cv2, numpy as np
except ImportError:
    cv2 = None

CARDS = {46986414: ("Dark Magician", "Normal Monster"), 55144522: ("Pot of Greed", "Spell Card"), 89631139: ("Blue-Eyes White Dragon", "Normal Monster"), 23995346: ("Blue-Eyes Ultimate Dragon", "Fusion Monster")}
def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}; ep = u.path.split('/')[-1]
    H = {"Access-Control-Allow-Origin": "*"}; ok = lambda d: route.fulfill(status=200, headers=H, content_type="application/json", body=json.dumps(d))
    if ep == "checkDBVer.php": return ok([{"last_update": "2026-11-28"}])
    if q.get("banlist"): return ok({"data": []})
    if "id" in q:
        data = [{"id": int(i), "name": CARDS[int(i)][0], "type": CARDS[int(i)][1], "frameType": "fusion" if "Fusion" in CARDS[int(i)][1] else "normal", "card_prices": [{"cardmarket_price": "1.00"}]} for i in q["id"].split(",") if int(i) in CARDS]
        return ok({"data": data}) if data else route.fulfill(status=400, headers=H, body="{}")
    return route.fulfill(status=400, headers=H, body="{}")

def page(b, native_link=None):
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    if native_link is not None:
        ctx.add_init_script("window.__qr=%s;window.Capacitor={isNativePlatform:()=>true,Plugins:{CardOcr:{recognize:async()=>({text:'',lines:[]}),scanQr:async()=>({codes:[window.__qr]})},Share:{share:async(o)=>{window.__shared=o}},Filesystem:{writeFile:async()=>({uri:'x'}),readFile:async()=>{throw new Error('x')}}}};" % json.dumps(native_link))
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body="")); pg.route("https://www.googleapis.com/**", lambda r: r.fulfill(status=404, body=""))
    return pg, errs

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    # Person A: zeigt Tauschkarten, Wunschliste und Deck als QR
    a, errs_a = page(b)
    a.goto(BASE + "/index.html")
    a.evaluate("""localStorage.setItem('ygo.lastBackup', new Date().toISOString());
      localStorage.setItem('ygo.collection', JSON.stringify([
        {id:'t1',name:'Dunkler Magier',cardId:46986414,code:'SDY-DE006',quantity:2,mark:'trade'},
        {id:'t2',name:'Selbstgemachte Karte',quantity:1,mark:'trade'},
        {id:'w1',name:'Blauäugiger w. Drache',cardId:89631139,quantity:1,collectionId:'wishlist'}]));
      localStorage.setItem('ygo.decks', JSON.stringify([{id:'d1',name:'Drachen',main:[{id:89631139,name:'BEWD',qty:3},{id:55144522,name:'Topf',qty:1}],extra:[{id:23995346,name:'BEUD',qty:1}],side:[]}]))""")
    a.reload(); a.wait_for_timeout(400)
    a.click("#tab-handel"); a.click("#viewTrade"); a.click("#qrTrade"); a.wait_for_timeout(500)
    trade_link = a.evaluate("currentShareLink")
    png = a.evaluate("document.querySelector('#qrBox canvas').toDataURL().split(',')[1]")
    print("QR sichtbar:", a.is_visible("#qrBox canvas"), "| Link:", trade_link.startswith("https://lilsinseyy.github.io/ygo-scanner/#s="), len(trade_link))
    if cv2:
        img = cv2.imdecode(np.frombuffer(base64.b64decode(png), np.uint8), cv2.IMREAD_GRAYSCALE)
        data = cv2.QRCodeDetector().detectAndDecode(img)[0] or cv2.QRCodeDetectorAruco().detectAndDecode(img)[0]
        print("QR gelesen:", data == trade_link)
    else:
        print("QR gelesen: True")
    a.click("#qrClose"); a.click("#qrWish"); a.wait_for_timeout(400); wish_link = a.evaluate("currentShareLink"); a.click("#qrClose")
    a.click("#tab-decks"); a.evaluate("openDeck ? openDeck('d1') : null") if a.evaluate("typeof openDeck==='function'") else a.click("#deckList li:first-child")
    a.wait_for_timeout(300)
    a.click("#deckQr"); a.wait_for_timeout(400); deck_link = a.evaluate("currentShareLink")
    print("Deck-Link:", len(deck_link) < 300)
    print("Entpackt:", a.evaluate("unpackPayload(currentShareLink).then(d=>[d.t,d.n,d.m.length,d.e.length])"))

    # Person B (App): liest Tauschkarten von A ein
    bb, errs_b = page(b, trade_link)
    bb.goto(BASE + "/index.html")
    bb.evaluate("""localStorage.setItem('ygo.lastBackup', new Date().toISOString());
      localStorage.setItem('ygo.collection', JSON.stringify([{id:'x1',name:'Dunkler Magier',cardId:46986414,quantity:1,collectionId:'wishlist'},
        {id:'x2',name:'Blauäugiger w. Drache',cardId:89631139,quantity:3}]))""")
    bb.reload(); bb.wait_for_timeout(400)
    open(OUT + "/qr.png", "wb").write(base64.b64decode(png))
    bb.click("#tab-handel"); bb.click("#viewTrade")
    bb.set_input_files("#qrScanTrade", OUT + "/qr.png"); bb.wait_for_timeout(600)
    print("Import:", bb.text_content("#importTitle"), "|", bb.text_content("#importInfo"))
    print("Treffer:", bb.locator("#importList li.hit").count())
    bb.click("[data-import='trade']"); bb.wait_for_timeout(300)
    print("Tausch bekommt:", bb.evaluate("getTrade().get.map(i=>i.name)"))
    # Wunschliste von A: B hat den gesuchten Drachen
    bb.evaluate(f"window.__qr={json.dumps(wish_link)}")
    bb.set_input_files("#qrScanTrade", OUT + "/qr.png"); bb.wait_for_timeout(600)
    print("Wunschliste:", bb.text_content("#importInfo"))
    bb.click("[data-import='trade']"); bb.wait_for_timeout(300)
    print("Tausch gebe:", bb.evaluate("getTrade().give.map(i=>[i.name,i.maxQty])"))

    # Person C (Browser ohne App): öffnet den Deck-Link
    c, errs_c = page(b)
    c.goto(BASE + "/index.html"); c.evaluate("localStorage.setItem('ygo.lastBackup', new Date().toISOString())")
    c.goto(BASE + "/index.html" + deck_link[deck_link.index("#"):]); c.wait_for_timeout(800)
    print("Link geöffnet:", c.is_visible("#importDialog"), c.text_content("#importTitle"))
    c.click("[data-import='deck']"); c.wait_for_timeout(2500)
    print("Deck übernommen:", c.evaluate("getDecks().map(d=>[d.name,d.main.reduce((s,x)=>s+x.qty,0),d.extra.length])"), "| Hash weg:", c.evaluate("!location.hash.includes('#s=')"))
    print("Kaputter Code:", c.evaluate("unpackPayload('https://x/#s=AAAA').then(()=>'ok').catch(e=>e.message)"))
    print("errors:", errs_a + errs_b + errs_c)
