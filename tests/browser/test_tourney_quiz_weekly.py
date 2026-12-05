"""Preis-Wochenbericht, Karten-Quiz und Turnier (jeder gegen jeden, K.-o., Duell-Anbindung)."""
import base64
import datetime

import pytest
from playwright.sync_api import expect

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGNgYGD4z8DAwMAAAA4ABUv0qCEAAAAASUVORK5CYII=")


def day(n):
    return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=n)).date().isoformat()


def entry(i, name, cid, price):
    return {"id": i, "name": name, "code": f"LOB-DE00{i}", "rarity": "Common", "quantity": 1, "cardId": cid, "price": price,
            "added": "2026-01-10T10:00:00.000Z", "priceUpdated": "2026-01-10T10:00:00.000Z"}


STORAGE = {
    "ygo.collection": [entry(1, "Kuriboh", 40640057, 1.0), entry(2, "Dunkler Magier", 46986414, 5.0), entry(3, "Feuerschwertkämpfer", 45231177, 2.0),
                       entry(4, "Mystische Elfe", 15025844, 0.5), entry(5, "Hitotsu-Me-Riese", 76184692, 0.4),
                       {"id": "w", "name": "Blauäugiger w. Drache", "collectionId": "wishlist", "quantity": 1, "cardId": 89631139, "price": 18,
                        "target": 20, "added": "2026-01-10T10:00:00.000Z"}],
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
}


@pytest.fixture
def app(new_app):
    app = new_app()
    # Kartenbilder fürs Quiz: ein winziges PNG
    app.context.route("https://images.ygoprodeck.com/**", lambda r: r.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*"},
                                                                           content_type="image/png", body=PNG))
    return app.open(STORAGE)


def test_wochenbericht(new_app):
    app = new_app().open({**STORAGE, "ygo.valueHistory": [[day(9), 6.5, 4], [day(1), 8.9, 5]],
                          "ygo.sales": [{"id": "s", "date": day(2), "name": "Kuriboh", "qty": 2, "price": 1.5}]})
    pg = app.page
    app.js(f"""Promise.all([PriceDB.set('id:46986414', [['{day(8)}', 4], ['{day(0)}', 5]]), PriceDB.set('id:40640057', [['{day(8)}', 1.5], ['{day(0)}', 1]]),
      PriceDB.set('id:89631139', [['{day(8)}', 25], ['{day(0)}', 18]])])""")
    app.tab("sammlung")
    expect(pg.locator("#weeklyBanner")).to_be_visible()
    pg.click("#weeklyBannerOpen")
    body = pg.locator("#weeklyBody")
    expect(body).to_contain_text("Verlierer")
    text = body.inner_text()
    assert "8,90" in text and "▲ 2,40" in text, "Sammlungswert mit Veränderung zur Vorwoche"
    winners, rest = text.split("Verlierer", 1)
    assert "Dunkler Magier" in winners
    assert "Kuriboh" in rest.split("Wunschliste")[0]
    assert "Blauäugiger w. Drache" in text and "Wunschpreis 20,00" in text
    expect(pg.locator(".mover-list strong .ico")).not_to_have_count(0)
    assert "2 Karten für 3,00" in text
    expect(pg.locator("#weeklyUpdate")).to_have_count(1)  # alte Preise → Aktualisieren anbieten
    pg.click("#weeklyClose")
    expect(pg.locator("#weeklyBanner")).to_be_hidden()
    assert app.js("load('ygo.weeklySeen') === weekKey()")


def test_karten_quiz(app):
    pg = app.page
    app.tab("spielen")
    pg.click("#viewGame")
    expect(pg.locator("#quizInfo")).to_have_text("Erkennst du deine Karten am Bildausschnitt?")
    pg.click("#quizOpen")
    answers = pg.locator("[data-quiz-answer]")
    expect(answers).to_have_count(4)
    expect(pg.locator("#quizProgress")).to_have_text("Frage 1 von 10 · 0 Punkte")
    expect(pg.locator("#quizPoints")).to_have_text("Welche Karte ist das? · +40 Punkte")
    assert app.js("quizStage.querySelector('img').style.transform") == "scale(3)"  # stark vergrößerter Ausschnitt

    pg.click(f"[data-quiz-answer=\"{app.js('quiz.card.id')}\"]")
    expect(pg.locator(".quiz-options .right")).to_have_count(1)
    assert app.js("[quiz.score, quiz.correct]") == [40, 1]
    pg.click("[data-quiz-next]")
    expect(pg.locator("[data-quiz-answer]:not([disabled])")).to_have_count(4)
    wrong = app.js("[...document.querySelectorAll('[data-quiz-answer]')].map(b => Number(b.dataset.quizAnswer)).find(id => id !== quiz.card.id)")
    pg.click(f"[data-quiz-answer=\"{wrong}\"]")
    expect(pg.locator(".quiz-options .wrong")).to_have_count(1)
    assert app.js("[quiz.score, quiz.correct]") == [40, 1]

    xp = app.js("getProfile().xp")
    app.js("quiz.index = 10")  # zum Ende springen
    pg.click("[data-quiz-next]")
    result = pg.locator(".quiz-result")
    for text in ["1 von 10 richtig", "40 Punkte", "Neue Bestleistung!", "+10 Rangpunkte für das Kartenspiel"]:
        expect(result).to_contain_text(text)
    assert app.js("getProfile().xp") - xp == 10
    assert app.js("load('ygo.quiz').best") == 40
    pg.click("[data-quiz-close]")
    expect(pg.locator("#quizDialog")).to_be_hidden()


def test_turnier(app):
    pg = app.page
    app.tab("spielen")
    pg.click("#viewDuel")
    for name in ["Anna", "Ben", "Cem", "Dana"]:
        pg.fill("#tourneyName", name)
        pg.press("#tourneyName", "Enter")
    app.wait("tourney.players.length === 4")
    assert app.js("tourney.players") == ["Anna", "Ben", "Cem", "Dana"]

    # jeder gegen jeden: 3 Runden à 2 Spiele, alle 6 Paarungen
    pg.click("[data-tourney-start]")
    assert app.js("tourney.rounds.map(r => r.length)") == [2, 2, 2]
    assert app.js("new Set(tourney.rounds.flat().map(m => [m.a, m.b].sort().join('-'))).size") == 6
    # erstes Spiel als Duell: Spieler a verliert alle Lebenspunkte → Ergebnis wird eingetragen
    names = app.js("[tourney.players[tourney.rounds[0][0].a], tourney.players[tourney.rounds[0][0].b]]")
    pg.click('[data-tourney-duel][data-round="0"][data-match="0"]')
    assert app.js("[lpName1.textContent, lpName2.textContent]") == names
    app.js("changeLp(0, -8000)")
    app.wait("tourney.rounds[0][0].winner === 'b'")
    expect(pg.locator("#toastText")).to_contain_text(names[1])
    # Rest: immer Spieler a gewinnt, ein Unentschieden
    app.js("tourney.rounds.forEach((r, ri) => r.forEach((m, mi) => { if (!m.winner) setResult(ri, mi, ri === 2 && mi === 1 ? 'draw' : 'a') }))")
    assert app.js("leagueTable().map(r => r.points)") == [6, 4, 4, 3]  # Sieg 3, Unentschieden 1
    assert app.js("leagueTable().reduce((s, r) => s + r.played, 0)") == 12
    expect(pg.locator(".tourney-champion > .ico")).to_have_count(1)

    # K.-o. mit 5 Spielern: ein Freilos-Gewinner pro fehlendem Gegner
    pg.click("[data-tourney-reset]")
    pg.fill("#tourneyName", "Eli")
    pg.press("#tourneyName", "Enter")
    pg.click('[data-tourney-format="ko"]')
    pg.click("[data-tourney-start]")
    assert app.js("[tourney.rounds[0].length, tourney.rounds[0].filter(m => m.winner).length, tourney.rounds.length]") == [4, 3, 1]
    app.js("for (let n = 0; n < 6 && tourneyChampion() == null; n++) tourney.rounds.forEach((r, ri) => r.forEach((m, mi) => { if (!m.winner) setResult(ri, mi, 'a') }))")
    assert app.js("tourney.rounds.map(r => r.length)") == [4, 2, 1]
    assert app.js("tourneyChampion() != null")
    assert app.js("[roundTitle(0), roundTitle(1), roundTitle(2)]") == ["Viertelfinale", "Halbfinale", "Finale"]
