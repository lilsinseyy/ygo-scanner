"""Turnier (jeder gegen jeden, K.-o., Duell-Anbindung), Karten-Quiz und Preis-Wochenbericht."""
import os, json, base64
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGNgYGD4z8DAwMAAAA4ABUv0qCEAAAAASUVORK5CYII=")
H = {"Access-Control-Allow-Origin": "*"}
day = lambda n: f"(new Date(Date.now() - {n} * 86400000)).toISOString().slice(0, 10)"

def entry(i, name, cid, price, **kw):
    return {"id": i, "name": name, "code": f"LOB-DE00{i}", "rarity": "Common", "quantity": 1, "cardId": cid, "price": price,
            "added": "2026-01-10T10:00:00.000Z", "priceUpdated": "2026-01-10T10:00:00.000Z", **kw}

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    pg = ctx.new_page(); errs = []; msgs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("dialog", lambda d: (msgs.append(d.message), d.accept()))
    pg.route("https://images.ygoprodeck.com/**", lambda r: r.fulfill(status=200, headers=H, content_type="image/png", body=PNG))
    pg.route("https://db.ygoprodeck.com/**", lambda r: r.fulfill(status=404, headers=H, body="{}"))
    pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [entry(1, "Kuriboh", 40640057, 1.0), entry(2, "Dunkler Magier", 46986414, 5.0), entry(3, "Feuerschwertkämpfer", 45231177, 2.0),
               entry(4, "Mystische Elfe", 15025844, 0.5), entry(5, "Hitotsu-Me-Riese", 76184692, 0.4),
               {"id": "w", "name": "Blauäugiger w. Drache", "collectionId": "wishlist", "quantity": 1, "cardId": 89631139, "price": 18, "target": 20, "added": "2026-01-10T10:00:00.000Z"}]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)}));
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()));
      localStorage.setItem('ygo.valueHistory', JSON.stringify([[{day(9)}, 6.5, 4], [{day(1)}, 8.9, 5]]));
      localStorage.setItem('ygo.sales', JSON.stringify([{{ id: 's', date: {day(2)}, name: 'Kuriboh', qty: 2, price: 1.5 }}]))""")
    pg.reload(); pg.wait_for_timeout(900)
    pg.evaluate(f"""Promise.all([PriceDB.set('id:46986414', [[{day(8)}, 4], [{day(0)}, 5]]), PriceDB.set('id:40640057', [[{day(8)}, 1.5], [{day(0)}, 1]]),
      PriceDB.set('id:89631139', [[{day(8)}, 25], [{day(0)}, 18]])])""")

    # ---------- Wochenbericht ----------
    pg.click("#tab-sammlung"); pg.wait_for_timeout(300)
    print("Banner:", pg.evaluate("!weeklyBanner.hidden"))
    pg.click("#weeklyBannerOpen"); pg.wait_for_timeout(800)
    text = pg.inner_text("#weeklyBody")
    print("Wert:", "8,90" in text, "▲ 2,40" in text)
    print("Gewinner:", "Dunkler Magier" in text.split("Verlierer")[0], "Verlierer:", "Kuriboh" in text.split("Verlierer")[1].split("Wunschliste")[0])
    print("Wunsch:", "Blauäugiger w. Drache" in text and pg.locator(".mover-list strong .ico").count() > 0, "Wunschpreis 20,00" in text)
    print("Verkauft:", "2 Karten für 3,00" in text, "Alte Preise:", pg.evaluate("!!document.getElementById('weeklyUpdate')"))
    pg.click("#weeklyClose"); pg.wait_for_timeout(200)
    print("Banner weg:", pg.evaluate("[weeklyBanner.hidden, load('ygo.weeklySeen') === weekKey()]"))

    # ---------- Quiz ----------
    pg.click("#tab-spielen"); pg.click("#viewGame"); pg.wait_for_timeout(300)
    print("Quiz-Info:", pg.inner_text("#quizInfo"))
    pg.click("#quizOpen"); pg.wait_for_selector("[data-quiz-answer]", timeout=5000)
    print("Frage:", pg.inner_text("#quizProgress"), "|", pg.inner_text("#quizPoints"), "|", pg.evaluate("document.querySelectorAll('[data-quiz-answer]').length"))
    print("Zoom:", pg.evaluate("quizStage.querySelector('img').style.transform"))
    pg.click(f"[data-quiz-answer=\"{pg.evaluate('quiz.card.id')}\"]"); pg.wait_for_timeout(200)
    print("Richtig:", pg.evaluate("[quiz.score, quiz.correct, document.querySelectorAll('.quiz-options .right').length]"))
    pg.click("[data-quiz-next]"); pg.wait_for_selector("[data-quiz-answer]:not([disabled])", timeout=5000)
    wrong = pg.evaluate("[...document.querySelectorAll('[data-quiz-answer]')].map(b => Number(b.dataset.quizAnswer)).find(id => id !== quiz.card.id)")
    pg.click(f"[data-quiz-answer=\"{wrong}\"]"); pg.wait_for_timeout(200)
    print("Falsch:", pg.evaluate("[quiz.score, quiz.correct, document.querySelectorAll('.quiz-options .wrong').length]"))
    xp0 = pg.evaluate("getProfile().xp")
    pg.evaluate("quiz.index = 10"); pg.click("[data-quiz-next]"); pg.wait_for_timeout(300)
    print("Ergebnis:", pg.inner_text(".quiz-result").replace("\n", " | "))
    print("Rangpunkte:", pg.evaluate("getProfile().xp") - xp0, pg.evaluate("load('ygo.quiz').best"))
    pg.click("[data-quiz-close]"); pg.wait_for_timeout(200)
    print("Quiz zu:", pg.evaluate("quizDialog.open"))

    # ---------- Turnier: jeder gegen jeden ----------
    pg.click("#viewDuel"); pg.wait_for_timeout(300)
    for name in ["Anna", "Ben", "Cem", "Dana"]:
        pg.fill("#tourneyName", name); pg.press("#tourneyName", "Enter"); pg.wait_for_timeout(50)
    print("Spieler:", pg.evaluate("tourney.players"))
    pg.click("[data-tourney-start]"); pg.wait_for_timeout(200)
    print("Liga:", pg.evaluate("[tourney.rounds.length, tourney.rounds.map(r => r.length)]"))
    print("Jeder gegen jeden:", pg.evaluate("new Set(tourney.rounds.flat().map(m => [m.a, m.b].sort().join('-'))).size"))
    # Duell aus dem ersten Spiel: Spieler a verliert alle LP
    names = pg.evaluate("[tourney.players[tourney.rounds[0][0].a], tourney.players[tourney.rounds[0][0].b]]")
    pg.click('[data-tourney-duel][data-round="0"][data-match="0"]'); pg.wait_for_timeout(200)
    print("Duell-Namen:", pg.evaluate("[lpName1.textContent, lpName2.textContent]") == names)
    pg.evaluate("changeLp(0, -8000)"); pg.wait_for_timeout(200)
    print("Aus Duell:", pg.evaluate("tourney.rounds[0][0].winner"), pg.inner_text("#toast") .startswith(names[1]))
    # Rest: immer Spieler a gewinnt, ein Unentschieden
    pg.evaluate("tourney.rounds.forEach((r, ri) => r.forEach((m, mi) => { if (!m.winner) setResult(ri, mi, ri === 2 && mi === 1 ? 'draw' : 'a'); }))")
    pg.wait_for_timeout(200)
    print("Tabelle:", pg.evaluate("leagueTable().map(r => r.points)"), pg.evaluate("leagueTable().reduce((s, r) => s + r.played, 0)"))
    print("Sieger:", pg.locator(".tourney-champion > .ico").count() == 1)

    # ---------- Turnier: K.-o. mit 5 Spielern ----------
    pg.click("[data-tourney-reset]"); pg.wait_for_timeout(200)
    pg.fill("#tourneyName", "Eli"); pg.press("#tourneyName", "Enter"); pg.wait_for_timeout(50)
    pg.click('[data-tourney-format="ko"]'); pg.click("[data-tourney-start]"); pg.wait_for_timeout(200)
    print("K.o.:", pg.evaluate("[tourney.rounds[0].length, tourney.rounds[0].filter(m => m.winner).length, tourney.rounds.length]"))
    pg.evaluate("for (let n = 0; n < 6 && tourneyChampion() == null; n++) tourney.rounds.forEach((r, ri) => r.forEach((m, mi) => { if (!m.winner) setResult(ri, mi, 'a'); }))")
    pg.wait_for_timeout(200)
    print("K.o.-Runden:", pg.evaluate("[tourney.rounds.map(r => r.length), tourneyChampion() != null]"))
    print("Titel:", pg.evaluate("[roundTitle(0), roundTitle(1), roundTitle(2)]"))
    b.close()
print("errors:", errs)
