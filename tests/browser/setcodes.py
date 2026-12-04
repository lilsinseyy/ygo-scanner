"""Set-Codes lesen: normale Karten, Speed Duel (Buchstabe + 2 Ziffern, Skill-Karten S01),
typische OCR-Verwechslungen – und die Datenbank-Abfrage probiert beide Lesarten."""
import os, json
from urllib.parse import urlparse, parse_qs
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

H = {"Access-Control-Allow-Origin": "*"}
asked = []
SETS = {"SGX1-ENS01": {"id": 300302031, "name": "Here Goes Something!"}, "SGX1-ENA01": {"id": 21844576, "name": "Elemental HERO Avian"},
        "LOB-EN005": {"id": 89631139, "name": "Blue-Eyes White Dragon"}}
def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}
    if u.path.endswith("cardsetsinfo.php"):
        asked.append(q["setcode"])
        hit = SETS.get(q["setcode"])
        return route.fulfill(status=200 if hit else 400, headers=H, content_type="application/json", body=json.dumps(hit or {"error": "x"}))
    return route.fulfill(status=400, headers=H, body="{}")

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://db.ygoprodeck.com/**", api)
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(600)
    for t in ["LOB-DE005", "LOB-005", "MAMSEN122", "SGX1-DEA01", "SGX1-DES01", "SS01-DEB12", "SBCB-DE1O8", "LOB-DEO05"]:
        c = pg.evaluate(f"extractSetCode('{t}')")
        print("Code", t, "→", c["full"], c["alt"])
    print("Ordner-Nummer:", pg.evaluate("['SGX1-DEA01', 'LOB-DE005', 'SS01-DEB12'].map(c => splitCode(c).num)"))
    # Datenbank: S01 (Skill-Karte) zuerst, dann 501
    print("Skill-Karte:", pg.evaluate("nameFromSetCode(extractSetCode('SGX1-DES01'), 'EN')"), asked[:1])
    asked.clear()
    print("Verlesen:", pg.evaluate("nameFromSetCode(extractSetCode('LOB-DEO05'), 'EN')"), asked[:1])
    # passender Druck einer Karte mit Speed-Duel-Code
    card = {"card_sets": [{"set_code": "SGX1-ENA01", "set_rarity": "Common"}, {"set_code": "DUSA-EN001", "set_rarity": "Ultra Rare"}]}
    print("Druck:", pg.evaluate(f"findPrint({json.dumps(card)}, extractSetCode('SGX1-DEA01'))?.set_code"))
    b.close()
print("errors:", errs)
