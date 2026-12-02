"""Starthand-Rechner, Widget-Daten, Abgleich zweier Handys über Google Drive."""
import os, json
from urllib.parse import urlparse, parse_qs
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

MOCK = """
window.__fs = {};
window.Capacitor = { isNativePlatform: () => true, Plugins: {
  Filesystem: {
    writeFile: async (o) => { window.__fs[o.path] = o.data; return { uri: 'file://' + o.path }; },
    readFile: async (o) => { throw new Error('missing'); },
  },
  Share: { share: async () => {} },
  DriveAuth: { authorize: async () => ({ accessToken: 'tok' }) },
  YgoWidget: { update: async (d) => { window.__widget = d; } },
}};
"""
drive = {"files": {}, "mod": {}, "n": 0}

def google(route):
    req = route.request; u = urlparse(req.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    H = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}
    def stamp(fid):
        drive["n"] += 1; drive["mod"][fid] = f"2026-12-01T10:00:{drive['n']:02d}Z"; return drive["mod"][fid]
    if req.method == "POST" and u.path == "/upload/drive/v3/files":
        content = (req.post_data or "").split("Content-Type: application/json\r\n\r\n")[-1].rsplit("\r\n--", 1)[0]
        drive["files"]["f1"] = content
        return route.fulfill(status=200, headers=H, body=json.dumps({"id": "f1", "modifiedTime": stamp("f1")}))
    if req.method == "PATCH" and u.path.startswith("/upload/drive/v3/files/"):
        fid = u.path.split("/")[-1]
        drive["files"][fid] = req.post_data
        return route.fulfill(status=200, headers=H, body=json.dumps({"id": fid, "modifiedTime": stamp(fid)}))
    if req.method == "GET" and u.path == "/drive/v3/files":
        files = [{"id": k, "modifiedTime": drive["mod"][k]} for k in drive["files"]]
        return route.fulfill(status=200, headers=H, body=json.dumps({"files": files[:1]}))
    if req.method == "GET" and q.get("alt") == "media":
        return route.fulfill(status=200, headers=H, body=drive["files"][u.path.split("/")[-1]])
    return route.fulfill(status=400, headers=H, body="{}")

def phone(b, errs, collection):
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    ctx.add_init_script(MOCK)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.route("https://www.googleapis.com/**", google)
    pg.route("https://db.ygoprodeck.com/**", lambda r: r.fulfill(status=400, body="{}"))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    pg.evaluate(f"localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(collection)})); localStorage.setItem('ygo.lastBackup', new Date().toISOString())")
    pg.reload(); pg.wait_for_timeout(800)
    return pg

def cards(pg):
    return sorted(pg.evaluate("getCollection().map(e=>[e.id,e.quantity])"))

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    errs = []

    # ---------- 1) Starthand-Rechner ----------
    a = phone(b, errs, [{"id": "a1", "name": "Dunkler Magier", "quantity": 2, "price": 5}, {"id": "a2", "name": "Kuriboh", "quantity": 1, "price": 1}])
    main = [{"id": i, "name": f"Starter {i}", "qty": 3} for i in (1, 2, 3, 4)] + [{"id": 100 + i, "name": f"Füller {i}", "qty": 2} for i in range(14)]
    a.evaluate(f"save('ygo.decks', [{{id:'d1',name:'Test',main:{json.dumps(main)},extra:[],side:[],starters:[1,2,3]}}])")
    a.click("#tab-decks"); a.evaluate("openDeck('d1')"); a.wait_for_timeout(300)
    rows = lambda: a.evaluate("[...document.querySelectorAll('#deckOdds .odds-row')].map(r=>r.textContent)")
    print("Erster:", rows()[:3])
    print("Einzeln:", [r for r in rows() if r.startswith("3× Starter 1")])
    a.click("#deckOdds button[data-going='second']"); a.wait_for_timeout(200)
    print("Zweiter:", rows()[:1], [r for r in rows() if r.startswith("3× Starter 1")])
    a.click("#deckMain button[data-act='starter'][data-id='4']"); a.wait_for_timeout(200)
    print("Mit 4. Starter:", rows()[0], "gespeichert:", a.evaluate("getDecks()[0].starters"))
    a.click("#tab-sammlung")

    # ---------- 2) Widget ----------
    a.evaluate("updateWidget(0)"); a.wait_for_timeout(300)
    print("Widget:", a.evaluate("[window.__widget.value, window.__widget.cards, window.__widget.mission.startsWith('🎯'), window.__widget.day===localDay()]"))

    # ---------- 3) Abgleich zweier Handys ----------
    a.evaluate("PhotoDB.set('a1','data:image/jpeg;base64,/9j/4AAQ')")
    a.evaluate("syncWithDrive(true)"); a.wait_for_timeout(600)
    print("A hochgeladen:", len(json.loads(drive["files"]["f1"])["collection"]))
    bb = phone(b, errs, [{"id": "b1", "name": "Topf der Gier", "quantity": 1, "price": 0.5}])
    bb.evaluate("syncWithDrive(true).then(r=>window.__r=syncSummary(r))"); bb.wait_for_timeout(800)
    print("B nach Abgleich:", cards(bb), "|", bb.evaluate("window.__r"), "| Foto:", bb.evaluate("PhotoDB.get('a1').then(Boolean)"))
    a.evaluate("syncWithDrive(false)"); a.wait_for_timeout(800)
    print("A nach Abgleich:", cards(a))

    # A löscht Kuriboh und ändert die Anzahl → kommt bei B an
    a.evaluate("(()=>{const c=getCollection().filter(e=>e.id!=='a2');c.find(e=>e.id==='a1').quantity=5;saveCollection(c)})()")
    a.evaluate("syncWithDrive(false)"); a.wait_for_timeout(600)
    bb.evaluate("syncWithDrive(false).then(r=>window.__r=syncSummary(r))"); bb.wait_for_timeout(800)
    print("B nach Löschen/Ändern:", cards(bb), "|", bb.evaluate("window.__r"))

    # Beide ändern dieselbe Karte → Konflikt, danach gleicher Stand
    a.evaluate("(()=>{const c=getCollection();c.find(e=>e.id==='b1').quantity=2;saveCollection(c)})()")
    bb.evaluate("(()=>{const c=getCollection();c.find(e=>e.id==='b1').quantity=3;saveCollection(c)})()")
    a.evaluate("syncWithDrive(false)"); a.wait_for_timeout(600)
    bb.evaluate("syncWithDrive(false).then(r=>window.__r=syncSummary(r))"); bb.wait_for_timeout(800)
    a.evaluate("syncWithDrive(false)"); a.wait_for_timeout(800)
    print("Konflikt:", bb.evaluate("window.__r"), "| A:", cards(a), "| B:", cards(bb))

    # Nichts geändert → kein erneutes Hochladen
    before = drive["n"]
    a.evaluate("syncWithDrive(false)"); a.wait_for_timeout(500)
    print("Ohne Änderung hochgeladen:", drive["n"] != before)
    a.click("#tab-mehr"); a.click("#viewData"); a.wait_for_timeout(200)
    print("Status:", a.text_content("#driveStatus")[:60])
    print("errors:", errs)
    b.close()
