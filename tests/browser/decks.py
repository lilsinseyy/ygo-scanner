import os, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
import json, time
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse, parse_qs
def card(i,name,ftype='normal',typ='Normal Monster',price='0.50',ban=None):
    c={"id":i,"name":name,"type":typ,"frameType":ftype,"card_prices":[{"cardmarket_price":price}],"card_sets":[]}
    if ban: c["banlist_info"]={"ban_tcg":ban}
    return c
POT=card(55144522,"Topf der Gier","spell","Spell Card","1.00","Forbidden")
REB=card(83764718,"Monster-Wiedergeburt","spell","Spell Card","0.40","Limited")
GAIA=card(16589042,"Gaia, Ritter des Dunklen Windes","effect","Effect Monster","0.30")
FUS=card(66889139,"Gaia, der Drachenchampion","fusion","Fusion Monster","2.00")
DB={c["id"]:c for c in [POT,REB,GAIA,FUS]}
def api(route):
    u=urlparse(route.request.url); q={k:v[0] for k,v in parse_qs(u.query).items()}; ep=u.path.split('/')[-1]
    H={"Access-Control-Allow-Origin":"*"}; ok=lambda d: route.fulfill(status=200,headers=H,content_type="application/json",body=json.dumps(d)); no=lambda: route.fulfill(status=400,headers=H,body='{"error":"x"}')
    if ep=='checkDBVer.php': return ok([{"database_version":"143.2","last_update":"2026-11-28 09:12:00"}])
    if q.get('banlist')=='tcg': return ok({"data":[POT,REB]})
    if 'id' in q: c=DB.get(int(q['id'])); return ok({"data":[c]}) if c else no()
    f=q.get('fname','').lower(); r=[c for c in DB.values() if f in c['name'].lower()]
    return ok({"data":r}) if r else no()
with sync_playwright() as p:
    b=p.chromium.launch(**LAUNCH)
    ctx=b.new_context(locale="de-DE", viewport={"width":390,"height":844},service_workers="block",accept_downloads=True)
    pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: d.accept())
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=''))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(600)
    # Sammlung: 1x Gaia mit cardId
    pg.evaluate("save('ygo.collection', [{id:'a',name:'Gaia, Ritter des Dunklen Windes',quantity:1,language:'DE',condition:'NM',cardId:16589042,added:new Date().toISOString()}])")
    pg.click("#tab-decks"); print("Liste:", pg.inner_text("#deckList")[:80])
    pg.click("#newDeck"); pg.fill("#deckName","Krieger"); pg.press("#deckName","Tab")
    def search(q):
        pg.fill("#deckSearch", q); pg.click("#deckSearchForm button"); pg.wait_for_timeout(400)
    search("gaia"); print("Suchtreffer:", pg.locator(".deck-result").count(), [pg.locator(".deck-result").nth(i).locator("button").first.text_content() for i in range(pg.locator('.deck-result').count())])
    for _ in range(4): pg.locator(".deck-result").filter(has_text="Ritter").locator("button").first.click(); pg.wait_for_timeout(100)
    print("nach 4x Gaia: Toast", pg.text_content("#toastText"), "| Main", pg.text_content("#countMain"))
    pg.locator(".deck-result").filter(has_text="Drachenchampion").locator("button").first.click(); pg.wait_for_timeout(100)
    print("Fusion → Extra:", pg.text_content("#countExtra"))
    search("topf"); pg.locator(".deck-result").first.locator("button").first.click(); pg.wait_for_timeout(200)
    print("Warnungen:", pg.inner_text("#deckWarnings").replace("\n"," | "))
    print("Status:", pg.inner_text("#deckStats").replace("\n"," | "))
    print("Fehlend:", pg.inner_text("#deckMissing").split("\n")[0])
    # Verschieben ins Side
    pg.locator("#deckMain .deck-card").filter(has_text="Ritter").locator("button[data-act=move]").click(); pg.wait_for_timeout(100)
    print("nach Verschieben: Main", pg.text_content("#countMain"), "Side", pg.text_content("#countSide"))
    pg.screenshot(path=OUT + "/deck1.png", full_page=True)
    with pg.expect_download() as d: pg.click("#exportYdk")
    ydk=open(d.value.path()).read(); print("YDK:", ydk.replace("\n"," "))
    pg.click("#deckBack"); print("Liste:", pg.inner_text("#deckList").replace("\n"," | "))
    pg.set_input_files("#importYdk", files=[{"name":"Krieger Kopie.ydk","mimeType":"text/plain","buffer":ydk.encode()}]); pg.wait_for_timeout(2500)
    print("Import:", pg.text_content("#deckListStatus"), "| Decks:", pg.locator(".deck-item").count())
    pg.click("#viewBanlist"); pg.wait_for_timeout(600); print("Bannliste:", pg.inner_text("#banlistView").replace("\n"," | ")[:200])
    pg.screenshot(path=OUT + "/deck2.png")
    # Aus Preissuche zu Deck
    pg.click("#tab-scan"); pg.click("#sub-preis"); pg.fill("#cardName","Monster-Wiedergeburt"); pg.click("#priceButton"); pg.wait_for_timeout(500)
    pg.click("#addToDeck"); pg.wait_for_timeout(200); print("Picker:", pg.inner_text("#deckPickList").replace("\n"," | "))
    pg.locator("#deckPickList button").first.click(); pg.wait_for_timeout(200); print("Toast:", pg.text_content("#toastText"), "| Punkt Decks:", pg.evaluate("document.getElementById('tab-decks').classList.contains('has-news')"))
    pg.click("#tab-decks"); pg.click("#viewDecks"); pg.locator(".deck-item").first.click(); pg.wait_for_timeout(200); pg.click("#deleteDeck"); pg.wait_for_timeout(200)
    print("nach Löschen:", pg.locator(".deck-item").count())
    print("errors:", errs); b.close()
