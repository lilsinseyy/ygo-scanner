import os, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
import json, time
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse, parse_qs
def card(i,name,ftype='effect',typ='Effect Monster',price='0.50'):
    return {"id":i,"name":name,"type":typ,"frameType":ftype,"card_prices":[{"cardmarket_price":price}],"card_sets":[{"set_name":"SD5","set_code":"SD5-EN006","set_rarity":"Common","set_price":"1"}]}
GAIA=card(16589042,"Gaia, Ritter des Dunklen Windes",price="0.30"); FUS=card(66889139,"Gaia, der Drachenchampion","fusion","Fusion Monster","2.00")
DB={c["id"]:c for c in [GAIA,FUS]}
def api(route):
    u=urlparse(route.request.url); q={k:v[0] for k,v in parse_qs(u.query).items()}; ep=u.path.split('/')[-1]
    H={"Access-Control-Allow-Origin":"*"}; ok=lambda d: route.fulfill(status=200,headers=H,content_type="application/json",body=json.dumps(d)); no=lambda: route.fulfill(status=400,headers=H,body='{"error":"x"}')
    if ep=='checkDBVer.php': return ok([{"last_update":"2026-11-28 09:12:00"}])
    if q.get('banlist'): return ok({"data":[]})
    if ep=='cardsetsinfo.php': return ok({"id":16589042,"name":"Gaia"})
    if 'id' in q: c=DB.get(int(q['id'])); return ok({"data":[c]}) if c else no()
    f=q.get('fname','').lower(); r=[c for c in DB.values() if f in c['name'].lower()]
    return ok({"data":r}) if r else no()
with sync_playwright() as p:
    b=p.chromium.launch(**LAUNCH)
    ctx=b.new_context(locale="de-DE", viewport={"width":390,"height":844},service_workers="block",accept_downloads=True)
    ctx.add_init_script("""window.Capacitor={isNativePlatform:()=>true, Plugins:{CardOcr:{recognize: async()=>({width:815,height:1157,text:'GAIA\\nSD5-DE006',
        lines:[{text:'GAIA, RITTER DES DUNKLEN WINDES',x:60,y:80,w:560,h:40},{text:'SD5-DE006',x:600,y:1000,w:130,h:20}]})},
        Share:{share: async(o)=>{window.__shared=o}}, Filesystem:{}}};""")
    pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); msgs=[]; pg.on("dialog", lambda d: (msgs.append(d.message), d.accept()))
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body='')); pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=''))
    # Alte Daten ohne Sammlung (Migration)
    pg.goto(BASE + "/index.html"); pg.evaluate("localStorage.setItem('ygo.collection', JSON.stringify([{id:'old1',name:'Dunkler Magier',quantity:2,language:'DE',condition:'NM',price:4,added:'2026-11-01T00:00:00Z'}]))"); pg.reload(); pg.wait_for_timeout(600)
    pg.click("#tab-sammlung"); print("Migration:", pg.input_value("#collectionSelect"), pg.inner_text("#collectionList").split("\n")[0], "| Wert", pg.text_content("#statValue"))
    # Neue Sammlung
    pg.click("#collectionMenu"); pg.click("#collNew"); pg.fill("#collName","Ordner 1"); pg.click("#collForm button[type=submit]"); pg.wait_for_timeout(100)
    print("Neue Sammlung aktiv:", pg.evaluate("collectionSelect.selectedOptions[0].text"), "| Optionen:", pg.evaluate("[...collectionSelect.options].map(o=>o.text)"))
    pg.click("#collectionMenu"); pg.click("#collNew"); pg.fill("#collName","ordner 1"); pg.click("#collForm button[type=submit]"); print("Doppelter Name:", pg.text_content("#collError")); pg.click("#collCancel")
    # Wunschliste: Gaia 3x via manuell
    pg.select_option("#collectionSelect","wishlist"); pg.click("#addManual"); pg.fill("#fName","Gaia, Ritter des Dunklen Windes"); pg.fill("#fQuantity","3"); pg.click("#saveCard"); pg.wait_for_timeout(100)
    print("Wunschliste:", pg.inner_text("#collectionList").split("\n")[0], "| Label", pg.text_content("#statValueLabel"))
    # Serien-Scan nach Ordner 1 → streicht 1 von Wunschliste
    pg.click("#tab-scan"); pg.check("#seriesMode"); pg.select_option("#seriesTarget", label="Ordner 1")
    # Testbild erzeugen (Karteninhalt egal – die Texterkennung ist oben nachgestellt)
    import base64
    img = pg.evaluate("""(()=>{const c=document.createElement('canvas');c.width=815;c.height=1157;const g=c.getContext('2d');
      g.fillStyle='#c8a050';g.fillRect(0,0,815,1157);g.fillStyle='#2b5aa0';g.fillRect(60,200,695,620);g.fillStyle='#111';g.font='48px sans-serif';g.fillText('GAIA',70,110);
      return c.toDataURL('image/png').split(',')[1]})()""")
    open(OUT + "/gaia.png", "wb").write(base64.b64decode(img))
    pg.set_input_files("#imageInput", OUT + "/gaia.png")
    for _ in range(50):
        if not pg.is_disabled("#priceButton"): break
        time.sleep(0.2)
    pg.wait_for_timeout(300); print("Serie:", pg.text_content("#toastText"))
    data=pg.evaluate("load('ygo.collection',[]).map(e=>[e.name,e.collectionId===\"main\"?'main':(e.collectionId==='wishlist'?'wish':'ordner'),e.quantity,e.cardId])"); print("Daten:", data)
    # Alle Sammlungen + Markierung + Verschieben
    pg.click("#tab-sammlung"); pg.select_option("#collectionSelect","all"); print("Alle:", pg.text_content("#statCards"), "Karten | Wert", pg.text_content("#statValue"), "| Tags", pg.evaluate("[...document.querySelectorAll('.tag')].map(t=>t.textContent)"))
    pg.locator(".card-entry").filter(has_text="Magier").locator("button[data-action=move]").click(); pg.select_option("#moveTarget", label="Ordner 1"); pg.fill("#moveQty","1"); pg.click("#moveForm button[type=submit]"); pg.wait_for_timeout(100)
    print("nach Verschieben:", pg.evaluate("load('ygo.collection',[]).filter(e=>e.name==='Dunkler Magier').map(e=>[e.collectionId==='main'?'main':'ordner',e.quantity])"))
    pg.locator(".card-entry").filter(has_text="Magier").first.locator("button[data-action=edit]").click(); pg.select_option("#fMark","trade"); pg.click("#saveCard"); pg.wait_for_timeout(100)
    pg.select_option("#filterMark","trade"); print("Filter Tausch:", pg.locator(".card-entry").count(), pg.evaluate("[...document.querySelectorAll('.tag-trade')].length"))
    pg.click("#shareList"); pg.wait_for_timeout(200); print("Geteilt:", pg.evaluate("window.__shared && window.__shared.text"))
    pg.select_option("#filterMark","")
    # Deck: fehlende auf Wunschliste
    pg.click("#tab-decks"); pg.click("#newDeck"); pg.fill("#deckSearch","gaia"); pg.click("#deckSearchForm button"); pg.wait_for_timeout(400)
    for _ in range(3): pg.locator(".deck-result").filter(has_text="Ritter").locator("button").first.click()
    pg.locator(".deck-result").filter(has_text="Drachen").locator("button").first.click(); pg.wait_for_timeout(100)
    print("Deck fehlend:", pg.inner_text("#deckMissing").split("\n")[0])
    pg.click("#missingToWishlist"); pg.wait_for_timeout(100); print("→ Wunschliste:", pg.text_content("#toastText"))
    pg.click("#missingToWishlist"); pg.wait_for_timeout(100); print("nochmal:", pg.text_content("#toastText"))
    print("Wunschliste jetzt:", pg.evaluate("load('ygo.collection',[]).filter(e=>e.collectionId==='wishlist').map(e=>[e.name,e.quantity])"))
    # CSV
    pg.click("#tab-sammlung")
    pg.evaluate("window.__csv=null; window.Capacitor.Plugins.Filesystem={writeFile: async(o)=>{window.__csv=o.data; return {uri:'x'}}}")
    pg.click("#exportCsv"); pg.wait_for_timeout(200); print("CSV:", pg.evaluate("window.__csv && window.__csv.split('\\r\\n').slice(0,2)"))
    # Sammlung löschen
    pg.select_option("#collectionSelect", label="Ordner 1"); pg.click("#collectionMenu"); pg.click("#collDelete"); pg.wait_for_timeout(100)
    print("nach Löschen:", pg.input_value("#collectionSelect"), pg.evaluate("[...collectionSelect.options].map(o=>o.text)"), pg.evaluate("load('ygo.collection',[]).filter(e=>e.collectionId!=='wishlist').map(e=>[e.name,e.collectionId,e.quantity])"))
    # Hauptsammlung lässt sich nicht löschen – aber mit Erklärung
    pg.click("#collectionMenu"); pg.click("#collDelete"); pg.wait_for_timeout(100)
    print("Hauptsammlung:", msgs[-1][:40], pg.evaluate("getCollections().length"))
    pg.screenshot(path=OUT + "/coll.png")
    print("errors:", errs); b.close()
