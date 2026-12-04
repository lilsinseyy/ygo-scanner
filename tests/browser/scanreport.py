"""„Falsch erkannt?“-Bericht: erscheint nach dem Scan, enthält Foto, gelesene Texte,
Set-Code, Bilderkennung und die richtige Karte; wird als Datei geteilt (nichts automatisch)."""
import os, tempfile, json, time, base64
from urllib.parse import urlparse, parse_qs
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

H = {"Access-Control-Allow-Origin": "*"}
def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    if u.path.endswith("cardsetsinfo.php"):
        return route.fulfill(status=400, headers=H, body='{"error":"x"}')  # Code unbekannt → „unsicher“
    return route.fulfill(status=400, headers=H, body='{"error":"x"}')

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 360, "height": 780}, service_workers="block")
    ctx.add_init_script("""window.Capacitor={isNativePlatform:()=>true, Plugins:{CardOcr:{recognize: async()=>({width:815,height:1157,text:'BLAUÄUGIGER\\nSGX1-DE5O1',
        lines:[{text:'BLAUÄUGIGER W. DRACHE',x:60,y:80,w:560,h:40},{text:'SGX1-DE5O1',x:600,y:1000,w:130,h:20}]})},
        Share:{share: async(o)=>{window.__shared=o}}, Filesystem:{writeFile: async(o)=>{window.__file=o; return {uri:'file://x'}}}}};""")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://db.ygoprodeck.com/**", api)
    pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    pg.evaluate("localStorage.setItem('ygo.intro','1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))")
    pg.reload(); pg.wait_for_timeout(600)
    print("Vor dem Scan versteckt:", pg.evaluate("scanReport.hidden"))
    img = pg.evaluate("""(()=>{const c=document.createElement('canvas');c.width=815;c.height=1157;const g=c.getContext('2d');
      g.fillStyle='#c8a050';g.fillRect(0,0,815,1157);g.fillStyle='#2b5aa0';g.fillRect(60,200,695,620);return c.toDataURL('image/png').split(',')[1]})()""")
    open(OUT + "/report.png", "wb").write(base64.b64decode(img))
    pg.set_input_files("#imageInput", OUT + "/report.png")
    for _ in range(50):
        if not pg.is_disabled("#priceButton"): break
        time.sleep(0.2)
    pg.wait_for_timeout(500)
    print("Nach dem Scan sichtbar:", pg.evaluate("!scanReport.hidden"))
    pg.click("#scanReport"); pg.wait_for_timeout(300)
    print("Dialog:", pg.evaluate("scanReportDialog.open"), pg.inner_text("#scanReportSummary"))
    pg.fill("#scanReportName", "SGX1-DES01"); pg.fill("#scanReportNote", "Skill-Karte, Holo")
    pg.click("#scanReportSend"); pg.wait_for_timeout(800)
    f = pg.evaluate("window.__file")
    rep = json.loads(f["data"])
    print("Datei:", f["path"].startswith("ygo-scanbericht-"), f["path"].endswith(".json"))
    print("Inhalt:", rep["app"], rep["native"], rep["recognized"]["setCode"]["full"], rep["recognized"]["setCode"]["alt"], rep["correct"], rep["comment"])
    print("OCR:", rep["ocr"]["engine"], [l["text"] for l in rep["ocr"]["lines"]])
    print("Foto:", (rep["photo"] or "")[:23], len(rep["photo"] or "") > 1000)
    print("Teilen:", pg.evaluate("Boolean(window.__shared)"), pg.evaluate("scanReportDialog.open"))
    # ohne Foto
    pg.click("#scanReport"); pg.uncheck("#scanReportPhoto"); pg.click("#scanReportSend"); pg.wait_for_timeout(500)
    print("Ohne Foto:", json.loads(pg.evaluate("window.__file.data"))["photo"])
    b.close()
print("errors:", errs)
