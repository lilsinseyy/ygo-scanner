import os, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
import json, datetime
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse, parse_qs
def card(i,name,price,desc="Effekt-Text DE",desc_en="Effect text EN"):
    return {"id":i,"name":name,"desc":desc,"_en":desc_en,"type":"Effect Monster","frameType":"effect","card_prices":[{"cardmarket_price":price}],"card_sets":[]}
DB=[card(1,"Dunkler Magier","5.00"),card(2,"Blauäugiger w. Drache","12.00"),card(3,"Topf der Gier","0.80")]
def api(route):
    u=urlparse(route.request.url); q={k:v[0] for k,v in parse_qs(u.query).items()}; ep=u.path.split('/')[-1]
    H={"Access-Control-Allow-Origin":"*"}; ok=lambda d: route.fulfill(status=200,headers=H,content_type="application/json",body=json.dumps(d))
    if ep=='checkDBVer.php': return ok([{"last_update":"2026-11-28"}])
    if q.get('banlist'): return ok({"data":[]})
    if 'id' in q:
        c=[dict(x) for x in DB if str(x['id'])==q['id']]
        if c and 'language' not in q: c[0]['desc']=c[0]['_en']; c[0]['name']=c[0]['name']+' (EN)'
        return ok({"data":c})
    f=q.get('fname','').lower(); r=[x for x in DB if f in x['name'].lower()]
    return ok({"data":r}) if r else route.fulfill(status=400,headers=H,body='{}')
d=lambda n:(datetime.date.today()-datetime.timedelta(days=n)).isoformat()
with sync_playwright() as p:
    b=p.chromium.launch(**LAUNCH)
    pg=b.new_context(viewport={"width":390,"height":844},service_workers="block").new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda dd: dd.accept())
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body='')); pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=''))
    pg.goto(BASE + "/index.html")
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify([
      {{id:'a',name:'Dunkler Magier',cardId:1,quantity:2,price:5,language:'DE'}},
      {{id:'b',name:'Blauäugiger w. Drache',cardId:2,quantity:1,price:12,language:'DE'}},
      {{id:'w',name:'Topf der Gier',cardId:3,quantity:1,price:1.2,language:'DE',collectionId:'wishlist',target:1.0}}]));
      localStorage.setItem('ygo.priceHistory', JSON.stringify({{'id:1':[['{d(10)}',4.0]],'id:2':[['{d(9)}',15.0]]}}));
      localStorage.setItem('ygo.valueHistory', JSON.stringify([['{d(40)}',20,3],['{d(8)}',23,3]]));""")
    pg.reload(); pg.wait_for_timeout(5500)  # Alarmprüfung nach 4s
    print("Toast Alarm:", pg.text_content("#toastText"))
    pg.click("#tab-sammlung"); pg.click("#collectionSelect") if False else None
    pg.click("#viewValue"); pg.wait_for_timeout(300)
    print("Summary:", pg.inner_text("#valueSummary").replace("\n"," | "))
    print("Chart svg:", pg.locator("#valueChart svg").count())
    # Preise aktualisieren -> Historie
    pg.click("#viewList"); pg.click("#updatePrices"); pg.wait_for_timeout(1500); pg.click("#viewValue"); pg.wait_for_timeout(300)
    print("Gewinner:", pg.inner_text("#winners").replace("\n"," | "))
    print("Verlierer:", pg.inner_text("#losers").replace("\n"," | "))
    print("Alarme:", pg.inner_text("#alarmList").replace("\n"," | "))
    # Dialog Preisalarm-Feld
    pg.select_option("#collectionSelect","wishlist"); pg.click("#viewList"); pg.wait_for_timeout(200)
    pg.click('#collectionList button[data-action="edit"]'); print("Target-Feld sichtbar:", pg.is_visible("#fTarget"), pg.input_value("#fTarget"))
    pg.fill("#fTarget","0.5"); pg.click("#cardForm button[type=submit]") if pg.locator("#cardForm").count() else pg.click("#cardDialog button[type=submit]")
    pg.wait_for_timeout(200); print("Target gespeichert:", pg.evaluate("getCollection().find(e=>e.id==='w').target"))
    # Preis-Tab: Kartentext + Verlauf
    pg.click("#tab-preis"); pg.fill("#cardName","Dunkler Magier"); pg.press("#cardName","Enter"); pg.wait_for_timeout(800)
    print("Verlauf im Preis-Tab:", pg.locator("#priceResult .price-history").count(), pg.inner_text("#priceResult .price-history small") if pg.locator("#priceResult .price-history").count() else "")
    pg.click(".card-text summary"); print("Text:", pg.inner_text(".card-desc"))
    pg.click("[data-text-lang]"); pg.wait_for_timeout(500); print("Text EN:", pg.inner_text(".card-desc"), "|", pg.inner_text(".card-text summary"))
    # Tausch
    pg.click("#tab-mehr"); pg.wait_for_timeout(200); print("Daten zuerst (Backup fällig):", pg.is_visible("#dataSection")); pg.click("#viewTrade")
    pg.select_option("#tradeFromCollection","a"); pg.select_option("#tradeFromCollection","a")
    pg.fill("#tradeGetSearch","Topf"); pg.click("#tradeGetSearchBtn"); pg.wait_for_timeout(500); pg.click("#tradeGetResults [data-pick]")
    pg.click("#tradeGetScan")
    print("Verdict:", pg.inner_text("#tradeVerdict").replace("\n"," | "), "| gebe", pg.text_content("#tradeGiveTotal"), "bekomme", pg.text_content("#tradeGetTotal"))
    pg.click('[data-trade="inc"][data-side="give"]'); print("max qty:", pg.evaluate("getTrade().give[0].qty"))
    pg.click("#tradeDone"); pg.wait_for_timeout(300)
    print("nach Tausch:", pg.evaluate("getCollection().map(e=>[e.name,e.collectionId,e.quantity])"))
    # Duell
    pg.click("#viewDuel"); pg.click('[data-lp="-1000"][data-player="0"]'); pg.fill("#lpAmount","2400"); pg.click('[data-lp="custom"][data-sign="-1"][data-player="1"]'); pg.click('[data-lp="half"][data-player="0"]')
    print("LP:", pg.text_content("#lp1"), pg.text_content("#lp2"), "|", pg.text_content("#duelLog"))
    pg.click("#duelDie"); print("Würfel:", pg.text_content("#duelRandom")); pg.click("#duelCoin"); print("Münze:", pg.text_content("#duelRandom"))
    pg.evaluate("localStorage.setItem('ygo.decks', JSON.stringify([{id:'d1',name:'Test',main:[{id:1,name:'Dunkler Magier',qty:3},{id:3,name:'Topf der Gier',qty:2},{id:2,name:'Drache',qty:3}],extra:[],side:[]}]))")
    pg.click("#viewTrade"); pg.click("#viewDuel"); pg.select_option("#handDeck","d1"); pg.click("#handNew"); pg.click("#handMore")
    print("Hand:", pg.locator("#handCards li").count(), pg.text_content("#handInfo"))
    pg.screenshot(path=OUT + "/duel.png", full_page=True)
    print("errors:", errs)
