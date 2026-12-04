"""„Karte in der Hand“ (Ansicht, Neigen, Glanz je Seltenheit, Foto-Knopf) und Jahresrückblick
(Hinweis, Folien, Kennzahlen, Teilen-Bild)."""
import os, json
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [
        {"id": "a", "name": "Blauäugiger w. Drache", "code": "LOB-DE001", "rarity": "Ultra Rare", "archetype": "Blauäugig", "quantity": 3, "price": 24.5, "added": "2026-03-10T10:00:00.000Z"},
        {"id": "b", "name": "Dunkler Magier", "code": "SDY-DE006", "rarity": "Secret Rare", "archetype": "Dunkler Magier", "quantity": 1, "price": 40, "added": "2026-11-10T10:00:00.000Z"},
        {"id": "c", "name": "Kuriboh", "code": "MRD-DE071", "rarity": "Common", "quantity": 2, "price": 0.5, "added": "2025-06-01T10:00:00.000Z"},
    ]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)}));
      localStorage.setItem('ygo.valueHistory', JSON.stringify([['2026-01-05', 50, 4], ['2026-12-01', 90, 6]]));
      localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(700)

    # ---------- Karte in der Hand ----------
    print("Glanz:", pg.evaluate("['Ultra Rare','Secret Rare','Common','Quarter Century Secret Rare','Super Rare'].map(foilOf)"))
    pg.click("#tab-sammlung"); pg.click("#viewBinder"); pg.wait_for_timeout(800)
    pg.click("#binderGrid .pocket[data-id='b']"); pg.wait_for_timeout(700)
    print("Ansicht:", pg.evaluate("[cardViewer.open, cardViewerName.textContent, cardViewerCard.dataset.foil, cardViewerMeta.textContent]"))
    # Lagesensor simulieren: erste Haltung = Mitte, dann kippen
    pg.evaluate("window.dispatchEvent(Object.assign(new Event('deviceorientation'), {beta: 40, gamma: 0}))")
    pg.evaluate("for (let i = 0; i < 15; i++) window.dispatchEvent(Object.assign(new Event('deviceorientation'), {beta: 30, gamma: 20}))")
    pg.wait_for_timeout(900)
    rx, ry = pg.evaluate("[1, 2].map(i => parseFloat(cardViewerCard.style.transform.split('(')[i + 1]))")
    print("Neigung:", 5 < rx < 7, 11 < ry <= 12, "| Folie sichtbar:", pg.evaluate("Number(cardViewerHolo.style.opacity) > 0.5"))
    # Finger ziehen
    pg.evaluate("window.dispatchEvent(Object.assign(new Event('deviceorientation'), {beta: null, gamma: null}))")
    box = pg.locator("#cardViewerStage").bounding_box()
    pg.mouse.move(box["x"] + box["width"] * 0.9, box["y"] + box["height"] * 0.5); pg.mouse.down(); pg.wait_for_timeout(500)
    print("Finger:", pg.evaluate("parseFloat(cardViewerCard.style.transform.split('rotateY(')[1]) > 8"))
    pg.mouse.up()
    print("Foto-Knopf:", pg.is_visible("#cardViewerPhoto"), "| Wechseln versteckt (kein Foto):", not pg.is_visible("#cardViewerSwitch"))
    # kleines Handy, große Schrift, beide Knöpfe: die Karte darf den Namen nicht verdecken
    pg.set_viewport_size({"width": 360, "height": 640})
    pg.evaluate("document.documentElement.style.fontSize = '130%'; cardViewerSwitch.hidden = false")
    pg.wait_for_timeout(300)
    print("Name frei:", pg.evaluate("cardViewerCard.getBoundingClientRect().bottom <= cardViewerName.getBoundingClientRect().top"))
    pg.evaluate("document.documentElement.style.fontSize = ''"); pg.set_viewport_size({"width": 390, "height": 844})
    pg.click("#cardViewerClose"); pg.wait_for_timeout(200)
    print("Geschlossen:", not pg.evaluate("cardViewer.open"))

    # ---------- Jahresrückblick ----------
    pg.evaluate("renderRecapBanner()")
    print("Hinweis im Dezember:", pg.evaluate("recapSeason(new Date('2026-12-02')) && recapYear(new Date('2026-12-02')) === 2026 && recapYear(new Date('2027-01-10')) === 2026 && !recapSeason(new Date('2026-07-01'))"))
    st = pg.evaluate("recapStats(2026)")
    print("Kennzahlen:", st["cards"], st["months"][2], st["months"][10], st["archetype"], round(st["valueStart"]), st["topNew"]["name"])
    pg.evaluate("Recap.open(2026)"); pg.wait_for_timeout(600)
    n = pg.evaluate("Recap.count")
    print("Folien:", n, "| erste:", pg.text_content(".rc-year"))
    for _ in range(n - 1):
        pg.mouse.click(330, 500); pg.wait_for_timeout(150)
    print("Letzte:", pg.evaluate("Recap.index === Recap.count - 1"), pg.is_visible(".rc-share"))
    pg.mouse.click(40, 500); pg.wait_for_timeout(150)
    print("Zurück:", pg.evaluate("Recap.index === Recap.count - 2"))
    size = pg.evaluate("recapImage(Recap.stats, Recap.stats.topNew).then(c => [c.width, c.height])")
    print("Teilen-Bild:", size)
    pg.click("#recapClose"); pg.wait_for_timeout(200)
    print("Gesehen gemerkt:", pg.evaluate("load('ygo.recapSeen')"), "| Hinweis weg:", pg.evaluate("els.recapBanner.hidden"))
    print("errors:", errs)
    b.close()
