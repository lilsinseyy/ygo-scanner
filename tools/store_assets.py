"""Erzeugt Play-Store-Bilder (Screenshots + Vorschaubild) aus der laufenden App.

Aufruf:  python3 -m http.server 8770  (im Projektordner, zweites Terminal)
         CHROME_PATH=/usr/bin/google-chrome python3 tools/store_assets.py [port]
"""
import json, os, sys, datetime
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "8770"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "store")
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}

def d(days):
    return (datetime.date.today() - datetime.timedelta(days=days)).isoformat()

CARDS = [
    ("Blauäugiger w. Drache", "LOB-DE001", "Ultra Rare", 2, 24.5, "Dragon"),
    ("Dunkler Magier", "SDY-DE006", "Ultra Rare", 3, 6.8, "Spellcaster"),
    ("Exodia, der Verbotene", "LOB-DE124", "Ultra Rare", 1, 38.0, ""),
    ("Rotäugiger S. Drache", "LOB-DE070", "Ultra Rare", 1, 12.9, "Dragon"),
    ("Topf der Gier", "LOB-DE119", "Rare", 3, 1.9, ""),
    ("Monster-Wiedergeburt", "SDY-DE036", "Super Rare", 2, 3.4, ""),
    ("Kuriboh", "MRD-DE071", "Common", 4, 0.6, ""),
    ("Schwarzer Luster-Soldat", "SYE-DE025", "Super Rare", 1, 4.2, ""),
]

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 412, "height": 915}, device_scale_factor=2.625, service_workers="block", color_scheme="dark")
    pg = ctx.new_page()
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(f"http://localhost:{PORT}/index.html"); pg.wait_for_timeout(400)
    coll = [{"id": f"c{i}", "name": n, "code": c, "rarity": r, "quantity": q, "price": pr, "language": "DE", "condition": "NM",
             "archetype": a, "added": d(30 - i), "purchase": round(pr * 0.8, 2) if i % 2 == 0 else None} for i, (n, c, r, q, pr, a) in enumerate(CARDS)]
    hist = [[d(60 - k * 6), round(150 + k * 9.5 + (k % 3) * 4, 2), 17] for k in range(10)]
    main = [{"id": 89631139, "name": "Blauäugiger w. Drache", "qty": 3}, {"id": 38517737, "name": "Blauäugiger Alternativer w. Drache", "qty": 3},
            {"id": 71039903, "name": "Der weiße Stein der Alten", "qty": 3}, {"id": 55144522, "name": "Topf der Gier", "qty": 1},
            {"id": 83764718, "name": "Monster-Wiedergeburt", "qty": 1}] + [{"id": 1000 + k, "name": f"Drache {k + 1}", "qty": 2} for k in range(14)] + [{"id": 2000, "name": "Kuriboh", "qty": 1}]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(coll)}));
      localStorage.setItem('ygo.valueHistory', JSON.stringify({json.dumps(hist)}));
      localStorage.setItem('ygo.decks', JSON.stringify([{{id:'d1',name:'Blauäugige Drachen',main:{json.dumps(main)},extra:[],side:[],starters:[89631139,38517737,71039903]}}]));
      localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString())); localStorage.setItem('ygo.theme', '"dark"');
      localStorage.setItem('ygo.tourDone', 'true')""")
    pg.reload(); pg.wait_for_timeout(900)
    shot = lambda name: pg.screenshot(path=os.path.join(OUT, name))
    pg.evaluate("window.scrollTo(0,0)"); shot("screen-1-scan.png")
    pg.click("#tab-sammlung"); pg.wait_for_timeout(400); shot("screen-2-sammlung.png")
    pg.click("#tab-decks"); pg.evaluate("openDeck('d1')"); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('.deck-odds-box').scrollIntoView({block:'start'}); window.scrollBy(0,-90)"); pg.wait_for_timeout(300)
    shot("screen-3-deck.png")
    pg.click("#tab-echtheit"); pg.wait_for_timeout(300); shot("screen-4-pruefen.png")
    pg.click("#tab-mehr"); pg.click("#viewGame"); pg.wait_for_timeout(400); shot("screen-5-spiel.png")

    # Vorschaubild 1024×500
    fg = b.new_page(viewport={"width": 1024, "height": 500})
    icon = os.path.join(ROOT, "icon-512.png")
    fg.set_content(f"""<html><body style="margin:0;width:1024px;height:500px;display:flex;align-items:center;gap:48px;padding:0 70px;box-sizing:border-box;
      background:radial-gradient(circle at 25% 40%,#3a2a12,#0c0a08 70%);font-family:Georgia,serif;color:#f3ead7">
      <img src="file://{icon}" style="width:240px;height:240px;border-radius:48px;box-shadow:0 20px 60px rgb(0 0 0/.6)">
      <div><div style="font-size:64px;font-weight:700;letter-spacing:4px;background:linear-gradient(135deg,#8a6420,#f3d27a 40%,#c9952f 65%,#fbe7a8);-webkit-background-clip:text;color:transparent">YGO SCANNER</div>
      <div style="font-size:30px;margin-top:14px;color:#e8dcc0">Scannen · Preise · Sammlung · Decks</div>
      <div style="font-size:22px;margin-top:22px;color:#b6a789">Offline · ohne Konto · ohne Werbung</div></div></body></html>""")
    fg.wait_for_timeout(300)
    fg.screenshot(path=os.path.join(OUT, "feature-graphic.png"))
    b.close()
print("Bilder in", OUT)
