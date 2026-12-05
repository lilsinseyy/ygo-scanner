"""Stil-Fingerabdruck der App: berechnete Stile ALLER Elemente (inkl. ::before/::after)
in vielen Ansichten, hell und dunkel. Damit lässt sich prüfen, dass ein Umbau des CSS
optisch nichts verändert.

  python3 -m http.server 8770          (im Projektordner)
  CHROME_PATH=/usr/bin/google-chrome python3 tools/style_fingerprint.py 8770 vorher.json
  ... umbauen ...
  CHROME_PATH=/usr/bin/google-chrome python3 tools/style_fingerprint.py 8770 nachher.json
  python3 tools/style_fingerprint.py --diff vorher.json nachher.json
"""
import json, os, sys

if sys.argv[1] == "--diff":
    a, b = (json.load(open(f)) for f in sys.argv[2:4])
    bad = 0
    for state in a:
        if state not in b:
            print("fehlt:", state); bad += 1; continue
        for path, val in a[state].items():
            other = b[state].get(path)
            if other != val:
                bad += 1
                if bad <= 40:
                    if isinstance(val, dict) and isinstance(other, dict):
                        diff = {k: (val.get(k), other.get(k)) for k in set(val) | set(other) if val.get(k) != other.get(k)}
                        print(state, path, diff)
                    else:
                        print(state, path, "->", "anders" if other else "fehlt")
    print("Unterschiede:", bad)
    if bad and len(sys.argv) > 4:
        miss = {}
        for state in a:
            for path, val in a[state].items():
                if b.get(state, {}).get(path) != val:
                    miss.setdefault(state, []).append(path)
        json.dump({k: v[:30] for k, v in miss.items()}, open(sys.argv[4], "w"))
    sys.exit(1 if bad else 0)

from playwright.sync_api import sync_playwright
PORT, OUT = sys.argv[1], sys.argv[2]
DETAIL = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else {}  # {zustand: [pfade]} → volle Werte
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
# macht die Modul-Funktionen der App für page.evaluate erreichbar (wie in den Browser-Tests)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tests", "browser"))
from app import EXPOSE  # noqa: E402

GRAB = r"""() => {
  document.getAnimations().forEach(a => { try { a.pause(); a.currentTime = 0; } catch {} });
  const out = {};
  const path = (el) => { const p = []; while (el && el !== document.documentElement) { const i = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0; p.unshift(el.tagName.toLowerCase() + i); el = el.parentElement; } return p.join('/'); };
  const DETAIL = window.__detail || null; // Pfade, für die alle Werte gebraucht werden (Fehlersuche)
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); };
  let curPath = '';
  const props = (cs) => { let s = ''; const o = {}; const names = []; for (let i = 0; i < cs.length; i++) names.push(cs[i]); names.sort(); for (const n of names) { const v = cs.getPropertyValue(n); s += n + ':' + v + ';'; if (DETAIL) o[n] = v; } return DETAIL && DETAIL.includes(curPath) ? o : hash(s); };
  for (const el of document.body.querySelectorAll('*')) {
    const p = path(el);
    curPath = p;
    out[p] = props(getComputedStyle(el));
    for (const pseudo of ['::before', '::after', '::placeholder']) {
      const cs = getComputedStyle(el, pseudo);
      if (pseudo === '::placeholder' && !/^(INPUT|TEXTAREA)$/.test(el.tagName)) continue;
      if (pseudo !== '::placeholder' && (cs.content === 'none' || cs.content === 'normal')) continue;
      curPath = p + pseudo;
      out[p + pseudo] = props(cs);
    }
  }
  return out;
}"""

def run():
    data = {}
    with sync_playwright() as p:
        b = p.chromium.launch(**LAUNCH)
        for theme in ["dark", "light"]:
            ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block", color_scheme=theme)
            ctx.add_init_script(EXPOSE)
            pg = ctx.new_page()
            pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
            pg.goto(f"http://localhost:{PORT}/index.html"); pg.wait_for_timeout(300)
            coll = [{"id": f"c{i}", "name": f"Karte {i}", "code": f"LOB-DE{i:03d}", "quantity": 1 + i % 3, "price": i * 1.5,
                     "rarity": "Ultra Rare", "added": "2026-11-01T10:00:00.000Z", "language": "DE",
                     **({"gradeCompany": "PSA", "grade": "9", "cert": "123"} if i == 3 else {}),
                     **({"kind": "sealed", "product": "Booster"} if i == 4 else {})} for i in range(14)]
            deck = {"id": "d1", "name": "Test", "main": [{"id": k, "name": f"K{k}", "qty": 3} for k in range(1, 15)], "extra": [{"id": 99, "name": "X", "qty": 1}], "side": [], "starters": [1, 2], "updated": "2026-11-01T10:00:00.000Z"}
            pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(coll)}));
              localStorage.setItem('ygo.decks', JSON.stringify([{json.dumps(deck)}]));
              localStorage.setItem('ygo.lastBackup', JSON.stringify('2026-12-01T10:00:00.000Z'));
              localStorage.setItem('ygo.unlockAll', 'true'); localStorage.setItem('ygo.tourDone', 'true');
              localStorage.setItem('ygo.theme', JSON.stringify('{theme}'))""")
            pg.reload(); pg.wait_for_timeout(800)

            def snap(name):
                pg.wait_for_timeout(150)
                key = f"{theme}:{name}"
                pg.evaluate(f"window.__detail = {json.dumps(DETAIL.get(key))}")
                data[key] = pg.evaluate(GRAB)

            snap("scan")
            for sub in ["preis", "echtheit"]:
                pg.click("#tab-scan"); pg.click(f"#sub-{sub}"); snap(sub)
            pg.click("#tab-sammlung"); snap("sammlung-liste")
            pg.click("#viewBinder"); pg.wait_for_timeout(300)
            pg.evaluate("document.querySelector('#binderStyleBox').open = true")
            for sl, cv in [("standard", "standard"), ("matte", "black"), ("gold", "ice"), ("pearl", "fire"), ("holo", "purple"),
                           ("crystal", "wood"), ("dragon", "chest"), ("stars", "millennium"), ("millennium", "standard")]:
                pg.evaluate(f"save('ygo.binderStyles', {{'*': {{sleeve: '{sl}', cover: '{cv}'}}}}); renderBinder()"); pg.wait_for_timeout(250)
                snap(f"ordner-{sl}-{cv}")
            pg.click("#viewProgress"); snap("fortschritt")
            pg.click("#viewValue"); snap("wert")
            pg.click("#viewList")
            pg.click("#tab-decks"); snap("decks")
            pg.evaluate("openDeck('d1')"); snap("deck-offen")
            pg.click("#tab-handel")
            for v in ["Trade", "Shop", "Booster"]:
                pg.click(f"#view{v}"); pg.wait_for_timeout(900 if v == "Booster" else 0); snap(f"handel-{v}")
            pg.click("#tab-spielen")
            pg.click("#viewDuel"); snap("spielen-Duel")
            pg.click("#viewGame"); pg.wait_for_timeout(300)
            pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
            snap("spielen-Game-galerie")
            pg.click("#tab-einstellungen"); snap("einstellungen")
            pg.click("#tourButton"); snap("tour")
            pg.click("#tourSkip"); pg.evaluate("els.saveWarning.hidden = false"); snap("warnung")
            ctx.close()

            # Startanimation (Ruhezustand und laufend)
            ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block", color_scheme=theme)
            ctx.add_init_script("Object.defineProperty(navigator, 'webdriver', {get: () => false})")
            pg = ctx.new_page(); pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
            pg.goto(f"http://localhost:{PORT}/index.html", wait_until="domcontentloaded")
            pg.evaluate("document.getElementById('intro').classList.remove('play')")
            pg.evaluate(f"window.__detail = {json.dumps(DETAIL.get(theme + ':intro'))}")
            data[f"{theme}:intro"] = pg.evaluate(GRAB)
            ctx.close()
        b.close()
    json.dump(data, open(OUT, "w"))
    print("Zustände:", len(data), "Elemente gesamt:", sum(len(v) for v in data.values()))

run()
