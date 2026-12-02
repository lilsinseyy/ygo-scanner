import os, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
import json
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

# Nachgestellte Android-Plugins: Dateispeicher und Google-Anmeldung
MOCK = """
window.__fs = JSON.parse(sessionStorage.getItem('__fs') || '{}');
const persist = () => sessionStorage.setItem('__fs', JSON.stringify(window.__fs));
window.__driveMode = sessionStorage.getItem('__driveMode') || 'ok';
window.Capacitor = { isNativePlatform: () => true, Plugins: {
  Filesystem: {
    writeFile: async (o) => { window.__fs[o.directory + '/' + o.path] = o.data; persist(); return { uri: 'file://' + o.path }; },
    readFile: async (o) => { const d = window.__fs[o.directory + '/' + o.path]; if (d == null) throw new Error('missing'); return { data: d }; },
  },
  Share: { share: async () => {} },
  DriveAuth: { authorize: async (o) => {
    if (window.__driveMode === 'setup') { const e = new Error('dev'); e.code = 'SETUP'; throw e; }
    if (!o.interactive && window.__driveMode === 'consent') { const e = new Error('c'); e.code = 'NEEDS_CONSENT'; throw e; }
    return { accessToken: 'tok123' };
  } },
}};
"""
drive = {"files": {}, "calls": []}

def google(route):
    req = route.request; u = urlparse(req.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    H = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}
    auth = req.headers.get("authorization")
    drive["calls"].append(f"{req.method} {u.path}")
    if auth != "Bearer tok123": return route.fulfill(status=401, headers=H, body="{}")
    if req.method == "POST" and u.path == "/upload/drive/v3/files":
        body = req.post_data or ""
        content = body.split("Content-Type: application/json\r\n\r\n")[-1].rsplit("\r\n--", 1)[0]
        drive["files"]["f1"] = content
        return route.fulfill(status=200, headers=H, body=json.dumps({"id": "f1"}))
    if req.method == "PATCH" and u.path.startswith("/upload/drive/v3/files/"):
        fid = u.path.split("/")[-1]
        if fid not in drive["files"]: return route.fulfill(status=404, headers=H, body="{}")
        drive["files"][fid] = req.post_data
        return route.fulfill(status=200, headers=H, body=json.dumps({"id": fid}))
    if req.method == "GET" and u.path == "/drive/v3/files":
        files = [{"id": k, "modifiedTime": "2026-12-01T09:00:00Z", "size": str(len(v))} for k, v in drive["files"].items()]
        return route.fulfill(status=200, headers=H, body=json.dumps({"files": files[:1]}))
    if req.method == "GET" and u.path.startswith("/drive/v3/files/") and q.get("alt") == "media":
        return route.fulfill(status=200, headers=H, body=drive["files"][u.path.split("/")[-1]])
    return route.fulfill(status=400, headers=H, body="{}")

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    ctx.add_init_script(MOCK)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.route("https://www.googleapis.com/**", google)
    pg.route("https://db.ygoprodeck.com/**", lambda r: r.fulfill(status=400, body="{}"))
    pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html")
    pg.evaluate("""localStorage.setItem('ygo.collection', JSON.stringify([{id:'a',name:'Dunkler Magier',quantity:3,price:5},{id:'b',name:'Kuriboh',quantity:1}]));
      localStorage.setItem('ygo.lastBackup', new Date().toISOString())""")
    pg.evaluate("PhotoDB.set('a','data:image/jpeg;base64,/9j/4AAQ')")
    pg.reload(); pg.wait_for_timeout(1500)

    # A) interne Android-Sicherung
    internal = pg.evaluate("window.__fs['DATA/backup/ygo-backup.json'] ? JSON.parse(window.__fs['DATA/backup/ygo-backup.json']) : null")
    print("Android-Sicherung:", len(internal["collection"]) if internal else None, "Fotos:", len((internal or {}).get("photos", {})))
    pg.click("#tab-mehr"); pg.click("#viewData")
    print("Bereich sichtbar:", pg.is_visible("#cloudSection"), "|", pg.text_content("#internalStatus")[:40])

    # B) Google Drive verbinden → Datei anlegen, danach aktualisieren
    pg.click("#driveConnect"); pg.wait_for_timeout(600)
    print("Drive angelegt:", "f1" in drive["files"], "| Status:", pg.text_content("#driveStatus")[:9], "| Knöpfe:", pg.is_visible("#driveBackup"), pg.is_visible("#driveConnect"))
    print("Drive-Inhalt:", len(json.loads(drive["files"]["f1"])["collection"]), "Karten,", len(json.loads(drive["files"]["f1"])["photos"]), "Foto")
    pg.evaluate("(()=>{const c=getCollection();c[0].quantity=4;saveCollection(c)})()")
    pg.click("#driveBackup"); pg.wait_for_timeout(600)
    print("Aktualisiert per PATCH:", any(c.startswith("PATCH") for c in drive["calls"]), json.loads(drive["files"]["f1"])["collection"][0]["quantity"])

    # Wiederherstellen aus Drive in eine leere Sammlung
    pg.evaluate("saveCollection([])")
    pg.click("#driveRestore"); pg.wait_for_timeout(800)
    print("Aus Drive geladen:", pg.evaluate("getCollection().map(e=>[e.name,e.quantity]).sort()"))

    # Fehlende Google-Einrichtung → verständlicher Hinweis
    pg.evaluate("save('ygo.drive',{connected:false}); sessionStorage.setItem('__driveMode','setup'); window.__driveMode='setup'; renderCloudStatus()")
    pg.click("#driveConnect"); pg.wait_for_timeout(400)
    print("Hinweis:", pg.text_content("#driveError"))

    # Neuinstallation: App-Daten weg, Android-Sicherung zurückgespielt → Angebot zum Wiederherstellen
    pg.evaluate("Store.clear().then(()=>{localStorage.clear(); sessionStorage.setItem('__driveMode','ok')})")
    pg.reload(); pg.wait_for_timeout(1500)
    print("Nach Neuinstallation:", pg.evaluate("getCollection().map(e=>[e.name,e.quantity]).sort()"), "Foto:", pg.evaluate("PhotoDB.get('a').then(Boolean)"))
    print("errors:", errs)
