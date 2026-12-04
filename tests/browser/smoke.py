"""Rundgang durch die ganze App: Struktur, alle Bereiche, kleine Bildschirme, hell/dunkel,
App- und Web-Version, Offline-Start. Gibt gefundene Probleme aus."""
import os, sys, re, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from playwright.sync_api import sync_playwright

problems = []

# --- 1. Struktur (ohne Browser) ---
html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
ids = re.findall(r'\sid="([^"]+)"', html)
dups = sorted({i for i in ids if ids.count(i) > 1})
if dups: problems.append(f"Doppelte IDs: {dups}")
for target in re.findall(r'<label[^>]*\sfor="([^"]+)"', html):
    if target not in ids: problems.append(f"label for={target} ohne Element")
# Module: alles muss von js/main.js aus per import erreichbar sein und offline bereitliegen
def module_order(js_dir, name="main.js", visited=None, order=None):
    """Module in Ladereihenfolge: Tiefensuche über die import-Zeilen ab main.js."""
    visited = visited if visited is not None else set()
    order = order if order is not None else []
    if name not in visited:
        visited.add(name)
        code = open(os.path.join(js_dir, name), encoding="utf-8").read()
        for dep in re.findall(r"^import (?:\{[^}]*\} from )?'\./([^']+)';$", code, re.M):
            module_order(js_dir, dep, visited, order)
        order.append(name)
    return order


if '<script type="module" src="js/main.js"></script>' not in html: problems.append("Einstiegs-Modul js/main.js fehlt im HTML")
scripts = [f"js/{m}" for m in module_order(os.path.join(ROOT, "js"))]
sw = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
for s_ in scripts:
    if f"'./{s_}'" not in sw: problems.append(f"{s_} fehlt in sw.js (Offline)")
for f in os.listdir(os.path.join(ROOT, "js")):
    if f.endswith(".js") and f"js/{f}" not in scripts: problems.append(f"js/{f} wird nirgends importiert")
core = open(os.path.join(ROOT, "js", "core.js"), encoding="utf-8").read()
ver_html = re.search(r"Version (\d+\.\d+)<", html).group(1)
ver_core = re.search(r"APP_VERSION = '(\d+\.\d+)", core).group(1)
ver_sw = re.search(r"VERSION = 'v(\d+\.\d+)", sw).group(1)
if len({ver_html, ver_core, ver_sw}) != 1: problems.append(f"Versionen uneinheitlich: {ver_html}/{ver_core}/{ver_sw}")
print("Struktur geprüft:", len(ids), "IDs,", len(scripts), "Module")

NATIVE = "window.Capacitor={isNativePlatform:()=>true,Plugins:{Filesystem:{writeFile:async()=>({uri:'x'}),readFile:async()=>{throw new Error('x')}},Share:{share:async()=>{}},CardOcr:{recognize:async()=>({text:'',lines:[]})},DriveAuth:{authorize:async()=>({accessToken:'t'})}}};"

def walk(pg, label, width):
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and not re.search(r"Failed to load resource|ERR_|net::|fetch|CORS|Access to fetch", m.text) and errs.append(m.text[:150]))
    pg.on("dialog", lambda d: d.accept())
    pg.goto(BASE + "/index.html")
    pg.evaluate("""localStorage.setItem('ygo.lastBackup', new Date().toISOString());
      localStorage.setItem('ygo.collection', JSON.stringify([{id:'a',name:'Dunkler Magier mit einem extrem langen Kartennamen der nicht umbrechen will',code:'LOB-DE005',quantity:2,price:5,cardId:46986414,archetype:'Dark Magician',grading:{ceiling:8,lr:58,tb:52}},{id:'w',name:'Topf der Gier',quantity:1,collectionId:'wishlist',target:1}]));
      localStorage.setItem('ygo.decks', JSON.stringify([{id:'d',name:'Testdeck',main:[{id:1,name:'X',qty:3}],extra:[],side:[]}]));""")
    pg.reload(); pg.wait_for_timeout(500)
    views = [
        ("scan", ["#sub-scan", "#sub-preis", "#sub-echtheit", "#viewGrading", "#viewAuth"]),
        ("sammlung", ["#viewList", "#viewBinder", "#viewProgress", "#viewValue"]),
        ("decks", ["#viewDecks", "#viewBanlist"]), 
        ("handel", ["#viewTrade", "#viewShop", "#viewBooster"]), ("spielen", ["#viewGame", "#viewDuel"]), ("einstellungen", []),
    ]
    for tab, subs in views:
        pg.click(f"#tab-{tab}"); pg.wait_for_timeout(150)
        for sub in subs or [None]:
            if sub: pg.click(sub); pg.wait_for_timeout(250)
            # aufklappbare Bereiche (z. B. „Alle Belohnungen“) mitprüfen
            pg.evaluate("document.querySelectorAll('main details:not([open])').forEach(d => { if (d.offsetParent) d.open = true })"); pg.wait_for_timeout(250)
            over = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            if over > 1:
                wide = pg.evaluate("""(()=>{const w=innerWidth;return [...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>w+1&&getComputedStyle(e).position!=='fixed'}).slice(0,3).map(e=>e.tagName+(e.id?'#'+e.id:'')+'.'+[...e.classList].join('.'))})()""")
                problems.append(f"[{label} {width}px] {tab}{' ' + sub if sub else ''}: {over}px zu breit – {wide}")
            unnamed = pg.evaluate("""[...document.querySelectorAll('button,select,input:not([type=hidden])')].filter(e=>e.offsetParent&&!(e.textContent.trim()||e.getAttribute('aria-label')||e.labels?.length||e.title||e.placeholder)).map(e=>e.id||e.className).slice(0,5)""")
            if unnamed: problems.append(f"[{label}] {tab}{' ' + sub if sub else ''}: Bedienelemente ohne Namen {unnamed}")
            broken = pg.evaluate("[...new Set([...document.querySelectorAll('use')].map(u => u.getAttribute('href')))].filter(h => !document.querySelector(h))")
            if broken: problems.append(f"[{label}] {tab}{' ' + sub if sub else ''}: Symbole fehlen {broken}")
            small = pg.evaluate("""[...document.querySelectorAll('button')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height>0&&e.getBoundingClientRect().height<24&&!e.closest('.toast')).map(e=>(e.id||e.textContent.trim()).slice(0,20)).slice(0,5)""")
            if small: problems.append(f"[{label}] {tab}{' ' + sub if sub else ''}: sehr kleine Knöpfe {small}")
    if errs: problems.append(f"[{label} {width}px] Fehler: {errs[:5]}")

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    for label, scheme, native, width in [("App dunkel", "dark", True, 360), ("App hell", "light", True, 412), ("Web hell", "light", False, 390)]:
        ctx = b.new_context(locale="de-DE", viewport={"width": width, "height": 800}, color_scheme=scheme, service_workers="block")
        if native: ctx.add_init_script(NATIVE)
        pg = ctx.new_page()
        pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
        walk(pg, label, width)
        ctx.close()
        print("Rundgang:", label, width)

    # Offline: erster Besuch lädt alles in den Zwischenspeicher, danach ohne Netz starten
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 800})
    pg = ctx.new_page()
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html")
    pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller !== null || new Promise(r=>navigator.serviceWorker.ready.then(()=>setTimeout(()=>r(true),1500)))", timeout=20000)
    pg.reload(); pg.wait_for_timeout(1500)
    ctx.set_offline(True)
    try:
        pg.reload(); pg.wait_for_timeout(1000)
        ok = pg.evaluate("typeof initGame === 'function' && typeof initCloud === 'function' && !!document.querySelector('#tab-scan')")
    except Exception as e:
        ok = False
    print("Offline-Start:", ok)
    if not ok: problems.append("App startet offline nicht")
    ctx.close()

print("Probleme:", len(problems))
for pr in problems: print("  -", pr)
print("errors: []" if not problems else "errors: siehe Probleme")
