"""Rundgang durch die ganze App: Struktur, alle Bereiche, kleine Bildschirme, hell/dunkel,
App- und Web-Version, Offline-Start."""
import os
import re

import glob
import sys

import pytest

from app import ROOT

sys.path.insert(0, os.path.join(ROOT, "tools"))
from css_check import declarations, parse, strip_comments  # noqa: E402

HTML = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
SW = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
NATIVE = ("window.Capacitor={isNativePlatform:()=>true,Plugins:{Filesystem:{writeFile:async()=>({uri:'x'}),readFile:async()=>{throw new Error('x')}},"
          "Share:{share:async()=>{}},CardOcr:{recognize:async()=>({text:'',lines:[]})},DriveAuth:{authorize:async()=>({accessToken:'t'})}}};")
STORAGE = {
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
    "ygo.collection": [{"id": "a", "name": "Dunkler Magier mit einem extrem langen Kartennamen der nicht umbrechen will", "code": "LOB-DE005",
                        "quantity": 2, "price": 5, "cardId": 46986414, "archetype": "Dark Magician", "grading": {"ceiling": 8, "lr": 58, "tb": 52}},
                       {"id": "w", "name": "Topf der Gier", "quantity": 1, "collectionId": "wishlist", "target": 1}],
    "ygo.decks": [{"id": "d", "name": "Testdeck", "main": [{"id": 1, "name": "X", "qty": 3}], "extra": [], "side": []}],
}
VIEWS = [
    ("scan", ["#sub-scan", "#sub-preis", "#sub-echtheit", "#viewGrading", "#viewAuth"]),
    ("sammlung", ["#viewList", "#viewBinder", "#viewProgress", "#viewValue"]),
    ("decks", ["#viewDecks", "#viewBanlist"]),
    ("handel", ["#viewTrade", "#viewShop", "#viewBooster"]),
    ("spielen", ["#viewGame", "#viewDuel"]),
    ("einstellungen", [None]),
]
# Prüfungen je Ansicht: liefern jeweils eine Liste von Funden
TOO_WIDE = """(() => { const w = innerWidth; if (document.documentElement.scrollWidth - w <= 1) return [];
  return [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && getComputedStyle(e).position !== 'fixed' })
    .slice(0, 3).map((e) => e.tagName + (e.id ? '#' + e.id : '') + '.' + [...e.classList].join('.')) })()"""
UNNAMED = """[...document.querySelectorAll('button,select,input:not([type=hidden])')].filter((e) => e.offsetParent
  && !(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length || e.title || e.placeholder)).map((e) => e.id || e.className).slice(0, 5)"""
MISSING_ICONS = "[...new Set([...document.querySelectorAll('use')].map((u) => u.getAttribute('href')))].filter((h) => !document.querySelector(h))"
TINY_BUTTONS = """[...document.querySelectorAll('button')].filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0
  && e.getBoundingClientRect().height < 24 && !e.closest('.toast')).map((e) => (e.id || e.textContent.trim()).slice(0, 20)).slice(0, 5)"""


def module_order(name="main.js", visited=None, order=None):
    """Module in Ladereihenfolge: Tiefensuche über die import-Zeilen ab main.js.
    Nachgeladene Module (import(`./lang-${…}.js`)) zählen mit allen Dateien, die zum Muster passen."""
    visited = visited if visited is not None else set()
    order = order if order is not None else []
    if name not in visited:
        visited.add(name)
        code = open(os.path.join(ROOT, "js", name), encoding="utf-8").read()
        deps = re.findall(r"^import (?:\{[^}]*\} from )?'\./([^']+)';$", code, re.M)
        for prefix, suffix in re.findall(r"import\(`\./([\w-]*)\$\{[^}]+\}([\w.-]*)`\)", code):
            deps += sorted(f for f in os.listdir(os.path.join(ROOT, "js")) if f.startswith(prefix) and f.endswith(suffix))
        for dep in deps:
            module_order(dep, visited, order)
        order.append(name)
    return order


def test_struktur():
    ids = re.findall(r'\sid="([^"]+)"', HTML)
    assert sorted({i for i in ids if ids.count(i) > 1}) == [], "doppelte IDs"
    assert [t for t in re.findall(r'<label[^>]*\sfor="([^"]+)"', HTML) if t not in ids] == [], "label for= ohne Element"
    assert '<script type="module" src="js/main.js"></script>' in HTML
    modules = [f"js/{m}" for m in module_order()]
    assert [m for m in modules if f"'./{m}'" not in SW] == [], "fehlt in sw.js (offline nicht verfügbar)"
    files = [f"js/{f}" for f in os.listdir(os.path.join(ROOT, "js")) if f.endswith(".js")]
    assert [f for f in files if f not in modules] == [], "wird nirgends importiert"
    core = open(os.path.join(ROOT, "js", "core.js"), encoding="utf-8").read()
    versions = {re.search(r"Version (\d+\.\d+)<", HTML).group(1), re.search(r"APP_VERSION = '(\d+\.\d+)", core).group(1),
                re.search(r"VERSION = 'v(\d+\.\d+)", SW).group(1)}
    assert len(versions) == 1, f"Versionen uneinheitlich: {versions}"


@pytest.mark.parametrize("scheme, native, width", [("dark", True, 360), ("light", True, 412), ("light", False, 390)],
                         ids=["App dunkel 360", "App hell 412", "Web hell 390"])
def test_rundgang(new_app, scheme, native, width):
    app = new_app(init=NATIVE if native else None, viewport={"width": width, "height": 800}, color_scheme=scheme)
    console = []
    app.page.on("console", lambda m: m.type == "error" and not re.search(r"Failed to load resource|ERR_|net::|fetch|CORS", m.text)
                and console.append(m.text[:150]))
    app.open(STORAGE)
    pg = app.page
    problems = []
    for tab, subs in VIEWS:
        app.tab(tab)
        for sub in subs:
            if sub:
                pg.click(sub)
            # aufklappbare Bereiche (z. B. „Alle Belohnungen“) mitprüfen
            app.js("document.querySelectorAll('main details:not([open])').forEach((d) => { if (d.offsetParent) d.open = true })")
            pg.wait_for_timeout(250)  # Inhalte, die beim Aufklappen nachgeladen werden
            where = f"{tab} {sub or ''}".strip()
            for label, check in [("zu breit", TOO_WIDE), ("Bedienelemente ohne Namen", UNNAMED),
                                 ("Symbole fehlen", MISSING_ICONS), ("sehr kleine Knöpfe", TINY_BUTTONS)]:
                found = app.js(check)
                if found:
                    problems.append(f"{where}: {label} {found}")
    assert problems == []
    assert console == [], "Fehler in der Konsole"


# Cinzel ist geladen (nicht nur angefragt) – document.fonts.check() hilft nicht: es meldet auch für unbekannte Schriften „ja“
CINZEL_LOADED = "document.fonts.ready.then(() => [...document.fonts].some((f) => f.family.replaceAll('\"', '') === 'Cinzel' && f.status === 'loaded'))"


def test_start_ohne_fremde_server_mit_eigener_schrift(new_app, base_url):
    # Beim Start verbindet sich die App nur mit Diensten aus der Datenschutzerklärung (privacy.html) –
    # früher zusätzlich mit Google Fonts, das dabei die IP-Adresse an Google weitergab
    app = new_app()
    requests = []
    app.page.on("request", lambda r: requests.append(r.url))
    app.open()
    documented = (base_url, "https://db.ygoprodeck.com/")  # Kartendatenbank: Bannliste beim Start
    assert [u for u in requests if not u.startswith(documented)] == []
    # die Schrift für Namen und Überschriften kommt aus der App und wird benutzt
    assert app.js(CINZEL_LOADED)
    assert f"{base_url}/fonts/cinzel-latin.woff2" in requests
    assert "Cinzel" in app.js("getComputedStyle(document.querySelector('.app-header h1')).fontFamily")


def test_offline_start(new_app):
    # erster Besuch lädt alles in den Zwischenspeicher, danach ohne Netz starten
    app = new_app(service_workers="allow").open()
    app.wait("navigator.serviceWorker.ready.then(() => true)")
    # schon bei der Installation gespeichert, nicht erst beim nächsten Laden – sonst fehlt die Schrift,
    # wenn man nach dem allerersten Besuch offline geht
    precached = "caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('ygo-app-'))" \
                ".map((k) => caches.open(k).then((c) => c.match('fonts/cinzel-latin.woff2'))))).then((r) => r.some(Boolean))"
    assert app.js(precached)
    app.reload()  # jetzt vom Service Worker gesteuert
    app.wait("navigator.serviceWorker.controller !== null")
    app.context.set_offline(True)
    app.reload()
    assert app.js("typeof initGame === 'function' && typeof initCloud === 'function' && !!document.querySelector('#tab-scan')")
    assert app.js(CINZEL_LOADED)  # auch die Schrift kommt offline aus dem Zwischenspeicher


def test_tests_erreichen_kein_internet(new_app, base_url):
    """Die Tests hängen von keinem fremden Server ab (conftest: OFFLINE_HOSTS – nur „localhost“ lässt sich auflösen).
    Probe ohne Internet: Chromium löst *.localhost sonst selbst zur eigenen Maschine auf, mit der Regel nicht.
    Gestartet von einer App-Datei ohne Content-Security-Policy (die App selbst würde den Abruf verbieten;
    eine leere Seite darf das eigene Gerät gar nicht erreichen) und über http, das context.route nicht abfängt –
    so stoppt den Abruf allein die gesperrte Namensauflösung."""
    page = new_app().context.new_page()
    page.goto(f"{base_url}/manifest.json")
    probe = base_url.replace("//localhost", "//probe.localhost") + "/manifest.json"
    assert page.evaluate(f"fetch('{probe}', {{ mode: 'no-cors' }}).then(() => 'erreicht', () => 'blockiert')") == "blockiert"
    assert page.evaluate(f"fetch('{base_url}/manifest.json').then((r) => r.ok)")  # localhost selbst geht

def test_css_ist_gueltig(app):
    """Jede Eigenschaft mit ihrem Wert und jeder Selektor, wie der Browser sie versteht – findet Tippfehler,
    die sonst still ignoriert werden (z. B. „colour: red“ oder „display: flx“)."""
    declared, selectors = set(), set()
    for path in sorted(glob.glob(os.path.join(ROOT, "css", "*.css"))):
        for context, selector, body in parse(strip_comments(open(path, encoding="utf-8").read())):
            if context in ("@keyframes", "@font-face"):  # Bildfolgen bzw. Deskriptoren, keine Regeln
                continue
            # selector() prüft je einen Selektor – Listen an den Kommas außerhalb von Klammern teilen
            selectors.update(part.strip() for part in re.split(r",(?![^(]*\))", selector))
            for prop, value in declarations(body):
                # eigene Variablen und var(…) kann der Browser erst beim Anwenden prüfen
                if not prop.startswith("--") and "var(" not in value:
                    declared.add((prop, value.replace("!important", "").strip()))
    invalid = app.js("""([decls, sels]) => [
      ...decls.filter(([p, v]) => !CSS.supports(p, v)).map(([p, v]) => `${p}: ${v}`),
      ...sels.filter((s) => !CSS.supports(`selector(${s})`)).map((s) => `Selektor ${s}`)]""",
                     [sorted(declared), sorted(selectors)])
    assert invalid == []
