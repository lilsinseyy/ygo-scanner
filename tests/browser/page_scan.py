import os, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
import json, base64
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse, parse_qs
NAMES={f"SD5-EN00{i}":(100+i,f"Karte Nummer {i}") for i in range(1,10)}
def api(route):
    u=urlparse(route.request.url); q={k:v[0] for k,v in parse_qs(u.query).items()}; ep=u.path.split('/')[-1]
    H={"Access-Control-Allow-Origin":"*"}; ok=lambda d: route.fulfill(status=200,headers=H,content_type="application/json",body=json.dumps(d))
    if ep=='checkDBVer.php': return ok([{"last_update":"2026-11-28"}])
    if q.get('banlist'): return ok({"data":[]})
    if ep=='cardsetsinfo.php':
        v=NAMES.get(q['setcode']); return ok({"id":v[0],"name":v[1]}) if v else route.fulfill(status=400,headers=H,body='{}')
    if 'id' in q:
        r=[{"id":v[0],"name":v[1],"card_prices":[{"cardmarket_price":"1.25"}],"card_sets":[]} for k,v in NAMES.items() if str(v[0])==q['id']]
        return ok({"data":r}) if r else route.fulfill(status=400,headers=H,body='{}')
    f=q.get('fname','').lower(); r=[{"id":v[0],"name":v[1],"card_prices":[{"cardmarket_price":"1.25"}],"card_sets":[{"set_name":"SD5","set_code":k,"set_rarity":"Common"}]} for k,v in NAMES.items() if v[1].lower()==f or f in v[1].lower()]
    return ok({"data":r}) if r else route.fulfill(status=400,headers=H,body='{}')
with sync_playwright() as p:
    b=p.chromium.launch(**LAUNCH)
    ctx=b.new_context(locale="de-DE", viewport={"width":390,"height":844},service_workers="block")
    ctx.add_init_script("""window.__n=0; window.Capacitor={isNativePlatform:()=>true, Plugins:{CardOcr:{recognize: async()=>{window.__n++; const k=[1,2,3,4,6,7,8,9][window.__n-1];
      return {width:590,height:860,text:'X\\nSD5-DE00'+k, lines:[{text:'SD5-DE00'+k,x:400,y:600,w:120,h:20}]}}}, Filesystem:{}, Share:{}}};""")
    pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type=="error" and print("console:", m.text[:100]))
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body='')); pg.route("https://**", lambda r: r.fulfill(status=404, body=''))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(500)
    data=pg.evaluate("""(()=>{const c=document.createElement('canvas');c.width=2000;c.height=2400;const g=c.getContext('2d');
      g.fillStyle='#202020';g.fillRect(0,0,2000,2400);g.translate(1000,1200);g.rotate(2*Math.PI/180);g.translate(-850,-1180);
      g.fillStyle='#3a3a3a';g.fillRect(-20,-20,1740,2400);
      for(let r=0;r<3;r++)for(let col=0;col<3;col++){const x=col*580,y=r*790;g.fillStyle='#555';g.fillRect(x,y,560,770);
        if(r===1&&col===1)continue; g.fillStyle='#c8a050';g.fillRect(x+15,y+15,530,740);g.fillStyle=['#2b5aa0','#a03030','#30a050'][(r+col)%3];g.fillRect(x+40,y+120,480,400);
        g.fillStyle='#111';g.font='40px sans-serif';g.fillText('Karte '+(r*3+col+1),x+60,y+80);}
      return c.toDataURL('image/jpeg',0.9).split(',')[1]})()""")
    open(OUT + '/page.jpg','wb').write(base64.b64decode(data))
    pg.set_input_files("#pageScanInput",OUT + "/page.jpg"); pg.wait_for_timeout(1000)
    print("Status:", pg.text_content("#psStatus")); print("Quad:", pg.evaluate("JSON.stringify(pageScan.quad.map(q=>q.map(v=>+v.toFixed(3))))"))
    pg.locator("#pageScanSection").screenshot(path=OUT + "/ps_setup.png")
    pg.click("#psRecognize"); pg.wait_for_timeout(6000)
    print("Status:", pg.text_content("#psStatus"))
    print("Results:", pg.evaluate("pageScan.results.map(r=>r.empty?'leer':(r.name+' '+(r.code?.full||'')+' '+r.selected))"))
    pg.locator("#pageScanSection").screenshot(path=OUT + "/ps_results.png")
    # Unsicher korrigieren: ein Feld manuell
    pg.click("#psAdd"); pg.wait_for_timeout(400)
    print("Toast:", pg.text_content("#toastText"))
    print("Sammlung:", pg.evaluate("getCollection().length"), "Fotos:", pg.evaluate("PhotoDB.keys().then(k=>k.length)"))
    print("errors:", errs)
