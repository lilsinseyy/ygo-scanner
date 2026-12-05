"""Ordner-Sammelobjekte: Hüllen & Einbände, Freischalten durch Sammeln, pro Ordner einstellbar;
Startanimation."""
import datetime

from playwright.sync_api import expect

STORAGE = {"ygo.collection": [{"id": f"c{i}", "name": f"Karte {i}", "code": f"LOB-DE{i:03d}", "quantity": 3, "price": 1} for i in range(10)],
           "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}


def unlocked(app, kind, item):
    return app.js(f"available({kind}.find(x => x.id === '{item}'), getProfile())")


def test_huellen_und_einbaende(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    toast = pg.locator("#toastText")
    # 30 Karten
    assert [unlocked(app, "SLEEVES", "matte"), unlocked(app, "SLEEVES", "gold"), unlocked(app, "COVERS", "black")] == [True, False, False]
    # beim ersten Start wird nichts gemeldet, nur gemerkt
    app.wait("load('ygo.unlocksSeen')")
    expect(pg.locator("#toast")).to_be_hidden()
    assert app.js("load('ygo.unlocksSeen')") == ["sleeve:matte", "scFrame:gold"]

    # 50 Karten → neuer Einband wird gemeldet
    app.js("saveCollection([...getCollection(), { id: 'x', name: 'Neu', quantity: 20, price: 1, added: new Date().toISOString() }].map(sanitizeEntry))")
    expect(toast).to_contain_text("Neu freigeschaltet – Einband: Schwarzes Leder & Gold. Unter Sammlung → Ordner → „Ordner gestalten“.")

    # 7 Tage am Stück gescannt → Sternenhimmel
    days = [(datetime.date(2026, 11, 20) + datetime.timedelta(days=i)).isoformat() for i in range(7)]
    app.js("(days) => save('ygo.scanDays', days)", days)
    assert app.js("longestScanStreak()") == 7
    assert unlocked(app, "SLEEVES", "stars")

    # Ordner gestalten, jede Sammlung mit eigenem Stil
    app.tab("sammlung")
    pg.click("#viewBinder")
    pg.click("#binderStyleBox summary")
    assert app.wait("[...els.binderSleeve.options].filter(o => o.disabled).map(o => o.value).join() || false") == "gold,pearl,holo,crystal,dragon,millennium"
    pg.select_option("#binderSleeve", "matte")
    pg.select_option("#binderCover", "black")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-matte")
    assert app.js("els.binderView.dataset.cover") == "black"
    expect(pg.locator(".binder-lid")).to_have_count(1)  # neuer Einband klappt auf …
    expect(pg.locator(".binder-lid")).to_have_count(0)  # … und verschwindet wieder
    expect(pg.locator("#binderStyleHint")).to_contain_text("Gilt für „Meine Sammlung“. 5 von 17 frei")
    app.js("session.activeCollection = 'wishlist'; renderBinder()")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-standard")
    assert app.js("els.binderView.dataset.cover") == "standard"
    app.js("session.activeCollection = 'main'; renderBinder()")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-matte")

    # Übersicht der Freischaltungen enthält Hüllen und Einbände (Vorschau + Liste)
    app.tab("spielen")
    pg.click("#viewGame")
    headings = app.js("[...document.querySelectorAll('#gameUnlocksBody h4')].map(h => h.textContent)")
    assert headings.count("Hüllen (Ordner)") == 2 and headings.count("Einbände (Ordner)") == 2


def test_startanimation(new_app):
    # im Test sonst aus (navigator.webdriver); App-Start künstlich verlangsamen: Animation darf erst danach loslaufen
    app = new_app(init="""Object.defineProperty(navigator, 'webdriver', { get: () => false });
      document.addEventListener('DOMContentLoaded', () => { const t = Date.now(); while (Date.now() - t < 1500) {} })""").open()
    pg = app.page
    intro = pg.locator("#intro")
    expect(intro).to_have_count(1)
    assert app.js("document.getElementById('intro').classList.contains('play') && document.getAnimations().some(a => a.animationName === 'intro-open' && a.currentTime < 400)")
    expect(intro).to_have_count(0, timeout=6_000)
    expect(pg.locator("#tourDialog")).to_be_visible()  # Rundgang erst nach der Animation

    app.js("localStorage.setItem('ygo.tourDone', 'true')")
    app.reload()
    pg.mouse.click(200, 400)  # Antippen überspringt
    expect(intro).to_have_count(0)
    app.js("localStorage.setItem('ygo.intro', 'false')")
    app.reload()
    expect(intro).to_have_count(0)  # abgeschaltet
