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


MANY = {"ygo.collection": [{"id": f"k{i:02d}", "name": f"Karte {i:02d}", "rarity": "Secret Rare", "quantity": 1} for i in range(1, 13)],
        "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}


def test_grossansicht_mit_pfeilen_blaettern(new_app):
    app = new_app().open(MANY)
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewBinder")
    order = app.js("filteredCollection().map(e => e.name)")  # Reihenfolge wie im Ordner
    name, count = pg.locator("#cardViewerName"), pg.locator("#cardViewerCount")
    pg.click(f"#binderGrid .pocket[data-id='{app.js('filteredCollection()[0].id')}']")
    expect(count).to_have_text("1 / 12")
    expect(pg.locator("#cardViewerPrev")).to_be_disabled()
    pg.click("#cardViewerNext")
    expect(name).to_have_text(order[1])
    expect(count).to_have_text("2 / 12")
    pg.keyboard.press("ArrowRight")  # Tastatur am PC
    pg.keyboard.press("ArrowRight")
    expect(count).to_have_text("4 / 12")
    # schnell hintereinander tippen: es zählt die zuletzt gewählte Karte, kein Bild einer früheren
    for _ in range(7):
        pg.click("#cardViewerNext")
    expect(count).to_have_text("11 / 12")
    expect(name).to_have_text(order[10])
    pg.click("#cardViewerNext")
    expect(count).to_have_text("12 / 12")
    expect(pg.locator("#cardViewerNext")).to_be_disabled()
    pg.click("#cardViewerPrev")
    expect(name).to_have_text(order[10])
    # schließen: der Ordner schlägt die Seite der zuletzt angesehenen Karte auf
    pg.click("#cardViewerClose")
    expect(pg.locator("#binderPageLabel")).to_have_text("Seite 2 / 2")

    # ohne Kartenliste geöffnet (z. B. aus der Set-Übersicht): keine Pfeile, kein Zähler
    app.js("CardViewer.open(getCollection()[0])")
    expect(pg.locator("#cardViewer")).to_be_visible()
    for part in ("#cardViewerPrev", "#cardViewerNext", "#cardViewerCount"):
        expect(pg.locator(part)).to_be_hidden()


def test_langsames_bild_ueberschreibt_nicht_die_aktuelle_karte(new_app):
    app = new_app().open(MANY)
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewBinder")
    order = app.js("filteredCollection().map(e => e.id)")
    names = app.js("filteredCollection().map(e => e.name)")
    # das Bild der zweiten Karte kommt erst nach 800 ms (z. B. großes Foto)
    app.js(f"(() => {{ const get = PhotoDB.get; PhotoDB.get = (id) => id === '{order[1]}' ? "
           "new Promise((ok) => setTimeout(() => ok(get(id)), 800)) : get(id); })()")
    pg.click(f"#binderGrid .pocket[data-id='{order[0]}']")
    expect(pg.locator("#cardViewerName")).to_have_text(names[0])
    pg.click("#cardViewerNext")
    pg.click("#cardViewerNext")  # weiter, bevor Karte 2 geladen ist
    expect(pg.locator("#cardViewerName")).to_have_text(names[2])
    pg.wait_for_timeout(1000)  # Karte 2 ist inzwischen fertig geladen …
    expect(pg.locator("#cardViewerName")).to_have_text(names[2])  # … und wird trotzdem nicht angezeigt
    expect(pg.locator("#cardViewerCount")).to_have_text("3 / 12")

def test_seite_dahinter_scrollt_nicht(new_app):
    collection = [{"id": f"k{i}", "name": f"Karte {i}", "quantity": 1} for i in range(40)]
    app = new_app().open({"ygo.collection": collection, "ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewBinder")
    # erst nach dem Einblenden (0,2 s) – eine Tasche in Bewegung rückt Playwright beim Antippen selbst ins Bild
    app.wait("!document.getAnimations().some((a) => a.animationName === 'view-in')")
    app.js("scrollTo(0, 200)")
    pg.click("#binderGrid .pocket[data-id]")
    expect(pg.locator("#cardViewer")).to_be_visible()
    start = app.js("scrollY")
    assert start == 200
    box = pg.locator(".cv-info").bounding_box()
    pg.mouse.move(box["x"] + 10, box["y"] + 5)
    pg.mouse.wheel(0, 600)
    pg.wait_for_timeout(300)
    assert app.js("scrollY") == start
    pg.click("#cardViewerClose")
    assert app.js("scrollY") == start  # Seite steht wieder an derselben Stelle …
    pg.mouse.wheel(0, 300)
    app.wait(f"scrollY > {start}")  # … und lässt sich wieder scrollen


def test_glanz_staerke(new_app):
    app = new_app().open({**STORAGE, "ygo.binderImages": "own"})
    pg = app.page
    app.js("PhotoDB.set('b', 'data:image/jpeg;base64,/9j/EIGENES')")
    app.tab("sammlung")
    pg.click("#viewBinder")
    pressed = "[...document.querySelectorAll('#cardViewerStrength button')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.strength)"
    pocket = "(() => { const s = getComputedStyle(document.querySelector('.pocket[data-id=\"b\"] .pocket-foil'), '::before'); return [s.opacity, s.filter] })()"

    def holo_at_tilt():
        """Deckkraft der Folie, während die Karte mit dem Finger gekippt gehalten wird."""
        expect(pg.locator("#cardViewerStage")).to_be_visible()  # die Großansicht öffnet, sobald das Bild geladen ist
        box = pg.locator("#cardViewerStage").bounding_box()
        pg.mouse.move(box["x"] + box["width"] * 0.9, box["y"] + box["height"] * 0.5)
        pg.mouse.down()
        pg.wait_for_timeout(1200)  # Neigung hat sich eingependelt
        value = app.js("Number(cardViewerHolo.style.opacity)")
        pg.mouse.up()
        return value

    pg.click("#binderGrid .pocket[data-id='b']")
    expect(pg.locator("#cardViewer")).to_be_visible()
    assert app.js(pressed) == ["medium"]  # Standard: der bisherige Glanz
    assert app.js("getComputedStyle(cardViewerHolo).filter") == "none"
    medium = holo_at_tilt()
    pg.click("#cardViewerStrength button[data-strength='weak']")
    assert app.js(pressed) == ["weak"]
    assert abs(holo_at_tilt() - medium * 0.5) < 0.02
    pg.click("#cardViewerStrength button[data-strength='ultra']")
    assert app.js("getComputedStyle(cardViewerHolo).filter") == "saturate(2.6) brightness(1.05)"
    assert min(1, medium * 1.7) - 0.02 < holo_at_tilt() <= 1
    pg.click("#cardViewerClose")
    # gilt auch für den Ordner und bleibt nach dem Neustart
    assert app.js(pocket) == ["1", "saturate(2.6) brightness(1.05)"]
    app.reload()
    app.tab("sammlung")
    pg.click("#viewBinder")
    app.wait("document.querySelector('.pocket[data-id=\"b\"] .pocket-foil')")
    assert app.js(pocket) == ["1", "saturate(2.6) brightness(1.05)"]
    pg.click("#binderGrid .pocket[data-id='b']")
    expect(pg.locator("#cardViewer")).to_be_visible()
    assert app.js(pressed) == ["ultra"]
    pg.click("#cardViewerStrength button[data-strength='weak']")
    pg.click("#cardViewerClose")
    assert app.js(pocket) == ["0.5", "none"]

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
