"""„Karte in der Hand“ (Ansicht, Neigen, Glanz je Seltenheit, Foto-Knopf) und Jahresrückblick
(Hinweis, Folien, Kennzahlen, Teilen-Bild)."""
from playwright.sync_api import expect

ENTRIES = [
    {"id": "a", "name": "Blauäugiger w. Drache", "code": "LOB-DE001", "rarity": "Ultra Rare", "archetype": "Blauäugig", "quantity": 3, "price": 24.5, "added": "2026-03-10T10:00:00.000Z"},
    {"id": "b", "name": "Dunkler Magier", "code": "SDY-DE006", "rarity": "Secret Rare", "archetype": "Dunkler Magier", "quantity": 1, "price": 40, "added": "2026-11-10T10:00:00.000Z"},
    {"id": "c", "name": "Kuriboh", "code": "MRD-DE071", "rarity": "Common", "quantity": 2, "price": 0.5, "added": "2025-06-01T10:00:00.000Z"},
]
STORAGE = {"ygo.collection": ENTRIES, "ygo.valueHistory": [["2026-01-05", 50, 4], ["2026-12-01", 90, 6]],
           "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}


def tilt(app, beta, gamma):
    app.js(f"window.dispatchEvent(Object.assign(new Event('deviceorientation'), {{ beta: {beta}, gamma: {gamma} }}))")


def rotation(app, axis):
    return app.js(f"parseFloat(cardViewerCard.style.transform.split('{axis}(')[1])")


def test_karte_in_der_hand(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    assert app.js("['Ultra Rare','Secret Rare','Common','Quarter Century Secret Rare','Super Rare'].map(foilOf)") == ["holo", "secret", "plain", "secret", "holo"]

    app.tab("sammlung")
    pg.click("#viewBinder")
    pg.click("#binderGrid .pocket[data-id='b']")
    expect(pg.locator("#cardViewer")).to_be_visible()
    expect(pg.locator("#cardViewerName")).to_have_text("Dunkler Magier")
    expect(pg.locator("#cardViewerMeta")).to_have_text("SDY-DE006 · Secret Rare · 40,00\xa0€")
    assert app.js("cardViewerCard.dataset.foil") == "secret"

    # Lagesensor: erste Haltung = Mitte, dann kippen – die Karte folgt weich bis zur Grenze
    tilt(app, 40, 0)
    for _ in range(15):
        tilt(app, 30, 20)
    app.wait("parseFloat(cardViewerCard.style.transform.split('rotateY(')[1]) > 11")
    assert 5 < rotation(app, "rotateX") < 7
    assert rotation(app, "rotateY") <= 12
    assert app.js("Number(cardViewerHolo.style.opacity)") > 0.5  # Folie leuchtet beim Kippen

    # mit dem Finger ziehen
    tilt(app, "null", "null")
    box = pg.locator("#cardViewerStage").bounding_box()
    pg.mouse.move(box["x"] + box["width"] * 0.9, box["y"] + box["height"] * 0.5)
    pg.mouse.down()
    app.wait("parseFloat(cardViewerCard.style.transform.split('rotateY(')[1]) > 8")
    pg.mouse.up()

    expect(pg.locator("#cardViewerPhoto")).to_be_visible()
    expect(pg.locator("#cardViewerSwitch")).to_be_hidden()  # kein eigenes Foto → nichts zu wechseln

    # kleines Handy, große Schrift, beide Knöpfe: die Karte darf den Namen nicht verdecken
    pg.set_viewport_size({"width": 360, "height": 640})
    app.js("document.documentElement.style.fontSize = '130%'; cardViewerSwitch.hidden = false")
    app.wait("cardViewerCard.getBoundingClientRect().bottom <= cardViewerName.getBoundingClientRect().top")

    pg.click("#cardViewerClose")
    expect(pg.locator("#cardViewer")).to_be_hidden()


def test_jahresrueckblick(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    assert app.js("recapSeason(new Date('2026-12-02')) && !recapSeason(new Date('2026-07-01'))"), "Hinweis nur im Dezember/Januar"
    assert app.js("[recapYear(new Date('2026-12-02')), recapYear(new Date('2027-01-10'))]") == [2026, 2026]

    st = app.js("recapStats(2026)")
    assert st["cards"] == 4  # Kuriboh ist von 2025
    assert (st["months"][2], st["months"][10]) == (3, 1)
    assert st["archetype"] == ["Blauäugig", 3]
    assert round(st["valueStart"]) == 50
    assert st["topNew"]["name"] == "Dunkler Magier"

    app.js("renderRecapBanner()")
    app.js("Recap.open(2026)")
    expect(pg.locator(".rc-year")).to_have_text("2026")
    count = app.js("Recap.count")
    assert 5 <= count <= 8
    for i in range(1, count):
        pg.mouse.click(330, 500)  # rechts tippen = weiter
        app.wait(f"Recap.index === {i}")
    expect(pg.locator(".rc-share")).to_be_visible()
    pg.mouse.click(40, 500)  # links tippen = zurück
    app.wait(f"Recap.index === {count - 2}")
    assert app.js("recapImage(Recap.stats, Recap.stats.topNew).then(c => [c.width, c.height])") == [1080, 1920]

    pg.click("#recapClose")
    assert app.js("load('ygo.recapSeen')") == 2026
    expect(pg.locator("#recapBanner")).to_be_hidden()
