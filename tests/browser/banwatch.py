"""Banlist-Wächter: neue Liste erkennen, betroffene Decks melden, Änderungen unter „Bannliste“."""
import os, json
from urllib.parse import urlparse, parse_qs
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

H = {"Access-Control-Allow-Origin": "*"}
def bl(cid, name, status): return {"id": cid, "name": name, "banlist_info": {"ban_tcg": status}}
NEW = [bl(1, "Ash Blossom & Joyous Spring", "Forbidden"), bl(2, "Pot of Greed", "Forbidden"), bl(4, "Maxx \"C\"", "Limited")]
def api(route):
    u = urlparse(route.request.url); q = parse_qs(u.query)
    ok = lambda d: route.fulfill(status=200, headers=H, content_type="application/json", body=json.dumps(d))
    if u.path.endswith("checkDBVer.php"): return ok([{"database_version": "1", "last_update": "2026-12-01 10:00:00"}])
    if q.get("banlist"): return ok({"data": NEW})
    return route.fulfill(status=404, headers=H, body="{}")

old = {"updated": "2026-01-01T00:00:00.000Z", "dbDate": None, "cards": {
    "1": {"name": "Ash Blossom & Joyous Spring", "status": "Limited"},
    "2": {"name": "Pot of Greed", "status": "Forbidden"},
    "3": {"name": "Raigeki", "status": "Limited"},
    "4": {"name": "Maxx \"C\"", "status": "Forbidden"}}}
decks = [
    {"id": "d1", "name": "Snake-Eye", "main": [{"id": 1, "name": "Ash Blossom & Joyous Spring", "qty": 1}, {"id": 3, "name": "Raigeki", "qty": 1}], "extra": [], "side": []},
    {"id": "d2", "name": "Blauäugig", "main": [{"id": 4, "name": "Maxx \"C\"", "qty": 1}], "extra": [], "side": []},
    {"id": "d3", "name": "Unberührt", "main": [{"id": 9, "name": "Kuriboh", "qty": 3}], "extra": [], "side": []},
]
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://db.ygoprodeck.com/**", api)
    pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    pg.evaluate(f"""localStorage.setItem('ygo.banlist', JSON.stringify({json.dumps(old)})); localStorage.setItem('ygo.decks', JSON.stringify({json.dumps(decks)}));
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(1500)
    print("Änderungen:", pg.evaluate("getBanReport().changes.map(c => [c.name, c.from, c.to])"))
    print("Neuigkeit:", pg.evaluate("document.querySelector('#tab-decks').classList.contains('has-news')"))
    pg.click("#tab-decks"); pg.wait_for_timeout(300)
    print("Banner:", pg.evaluate("[!banWatchBanner.hidden, banWatchBannerTitle.textContent, banWatchBannerText.textContent]"))
    pg.click("#banWatchBannerOpen"); pg.wait_for_timeout(300)
    print("Bericht:", pg.inner_text("#banWatchBody").replace("\n", " | "))
    pg.click('#banWatchBody [data-deck="d1"]'); pg.wait_for_timeout(300)
    print("Deck offen:", pg.evaluate("[banWatchDialog.open, currentDeckId]"))
    print("Banner weg:", pg.evaluate("banWatchBanner.hidden"))
    pg.click("#viewBanlist"); pg.wait_for_timeout(300)
    print("Bannliste:", pg.inner_text("#banChanges summary"))
    # gleiche Liste nochmal laden → kein neuer Bericht
    pg.evaluate("save(BAN_REPORT_KEY, { ...getBanReport(), date: 'x' })")
    pg.evaluate("loadBanlist(true)"); pg.wait_for_timeout(600)
    print("Kein neuer Bericht:", pg.evaluate("getBanReport().date"))
    b.close()
print("errors:", errs)
