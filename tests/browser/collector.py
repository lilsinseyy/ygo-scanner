"""Sammler-Level: Sammelpunkte aus der Sammlung, Level-Kurve, Sammler-Rang mit Orden,
Aufschlüsselung, Rang-Aufstieg mit Meldung, Sammler-Orden in Stufen, neue Ränge und Titel."""
import os, json
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 360, "height": 780}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [
        {"id": "a", "name": "Blauäugiger w. Drache", "cardId": 89631139, "code": "LOB-DE001", "edition": "first", "quantity": 100, "price": 10, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "b", "name": "Ghost-Karte", "cardId": 1, "code": "MAMS-EN001", "rarity": "Ghost Rare", "language": "EN", "quantity": 20, "price": 1, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "s", "name": "Display", "kind": "sealed", "quantity": 1, "price": 50, "added": "2026-11-01T10:00:00.000Z"},
    ]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)}));
      localStorage.setItem('ygo.collectorLevel', '4');
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(800)
    st = pg.evaluate("collectorStats()")
    print("Kennzahlen:", [st[k] for k in ["cards", "distinct", "value", "setsStarted", "firstEd", "prestige", "sealed"]])
    pr = pg.evaluate("(({ total, level, from, to }) => [total, level, from, to])(collectorProgress())")
    print("Punkte/Level:", pr)
    print("Kurve:", pg.evaluate("[xpForLevel(1), xpForLevel(10), xpForLevel(50), xpForLevel(100), levelForXp(3999), levelForXp(4000)]"))
    pg.click("#tab-sammlung"); pg.click("#viewProgress"); pg.wait_for_timeout(800)
    print("Anzeige:", pg.inner_text("#collectorLevel"), "|", pg.inner_text("#collectorRank"), "|", pg.inner_text("#collectorXp"))
    print("Nächster:", pg.inner_text("#collectorNext"))
    print("Orden-Symbol:", pg.evaluate("Boolean(document.querySelector('#collectorMedal svg'))"))
    print("Aufschlüsselung:", pg.evaluate("[...collectorParts.querySelectorAll('li')].map(li => li.textContent)"))
    print("Ränge:", pg.evaluate("[...collectorRanks.querySelectorAll('.badge.done .medal-name')].map(e => e.textContent)"))
    # Rang-Aufstieg (vorher Level 4 = Kartenneuling) – gemeldet nach anderen Meldungen
    pg.evaluate("saveCollection(getCollection())"); pg.wait_for_timeout(4200)
    print("Meldung:", pg.inner_text("#toastText"))
    print("Gespeichert:", pg.evaluate("load('ygo.collectorLevel')"))
    # Sammler-Orden in Stufen: erreichte + nächste offene
    cards = pg.evaluate("collectorMedals().filter(m => m.key.startsWith('col:cards')).map(m => [m.label, m.done, m.need])")
    print("Karten-Orden:", cards)
    print("Gruppen:", pg.evaluate("[...document.querySelectorAll('#badges .medal-group-title')].map(h => h.textContent.split(' · ')[0])"))
    print("Stufen-Metall:", pg.evaluate("[0, 4, 9].map(t => tierDesign('round', 'blue', 'royal', t, 10).metal + '/' + tierDesign('round', 'blue', 'royal', t, 10).shape)"))
    # neue Spielränge und Titel
    print("Spielränge:", pg.evaluate("RANKS.slice(-4).map(r => r.name + ' ' + r.xp)"))
    print("Sammler-Titel:", pg.evaluate("TITLES.filter(t => ['archivist','ghost','cardgod'].includes(t.id)).map(t => [t.id, t.ok(getProfile())])"))
    print("Titel-Orden:", pg.evaluate("Boolean(MEDAL_DESIGNS['t:archivist'] && MEDAL_DESIGNS['t:cardgod'] && RANK_DESIGNS.length >= RANKS.length)"))
    print("Passt:", pg.evaluate("collectorBox.scrollWidth <= collectorBox.clientWidth + 1"))
    b.close()
print("errors:", errs)
