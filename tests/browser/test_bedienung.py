"""Aufgeräumte Bedienung: Kopfleiste, Aufklappmenüs, Kartenzeilen, Filter, einheitliche Bereiche und Knöpfe."""
from playwright.sync_api import expect

STORAGE = {"ygo.collection": [{"id": f"c{i}", "name": f"Karte {i}", "code": f"LOB-DE{i:03d}", "quantity": 2, "price": 1,
                               "collectionId": "wishlist" if i == 2 else "main"} for i in range(3)],
           "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}

OPEN_MENUS = "[...document.querySelectorAll('.pop-menu')].filter((m) => !m.hidden).length"


def test_kopf_gross_beim_scannen_sonst_schmale_leiste(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    title = pg.locator("#pageTitle")
    expect(pg.locator(".app-header h1")).to_be_visible()
    expect(title).to_be_hidden()
    app.tab("sammlung")
    expect(title).to_have_text("Sammlung")
    expect(title).to_be_visible()
    # Name der App bleibt für Screenreader da, ist aber nicht mehr zu sehen
    assert app.js("document.querySelector('.app-header h1').getBoundingClientRect().width") <= 1
    assert app.js("document.querySelector('.app-header').getBoundingClientRect().height") < 60
    app.tab("handel")
    expect(title).to_have_text("Handel")
    app.tab("einstellungen")
    expect(pg.locator("#appHeader")).to_be_hidden()  # Einstellungen haben einen eigenen Kopf mit Zurück
    pg.click("#settingsBack")
    expect(pg.locator("#appHeader")).to_be_visible()


def test_menues_oeffnen_schliessen_und_fokus(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    app.tab("sammlung")
    trigger = pg.locator("#collectionMenu")
    trigger.click()
    expect(pg.locator("#collectionMenuBox")).to_be_visible()
    expect(trigger).to_have_attribute("aria-expanded", "true")
    expect(pg.locator("#collNew")).to_be_focused()  # Tastatur landet im Menü
    pg.keyboard.press("Escape")
    expect(pg.locator("#collectionMenuBox")).to_be_hidden()
    expect(trigger).to_have_attribute("aria-expanded", "false")
    expect(trigger).to_be_focused()  # … und zurück am Knopf

    # immer nur ein Menü offen; ein zweiter Tipp auf denselben Knopf schließt
    trigger.click()
    pg.click("#addMenu")
    assert app.js(OPEN_MENUS) == 1
    expect(trigger).to_have_attribute("aria-expanded", "false")
    pg.click("#addMenu")
    assert app.js(OPEN_MENUS) == 0

    # Tipp daneben schließt
    trigger.click()
    pg.click("#statCards")
    assert app.js(OPEN_MENUS) == 0

    # Auswahl führt die Aktion aus und schließt das Menü
    app.menu("#addMenu", "#addManual")
    expect(pg.locator("#cardDialog")).to_be_visible()
    assert app.js(OPEN_MENUS) == 0


def test_kartenzeile_nur_anzahl_und_mehr(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    app.tab("sammlung")
    entry = pg.locator(".card-entry").first
    visible = lambda e: e.locator("button:visible").evaluate_all("(bs) => bs.map((b) => b.getAttribute('aria-label') || b.textContent)")
    assert visible(entry) == ["„Karte 0“ groß ansehen", "Anzahl von Karte 0 verringern", "Anzahl von Karte 0 erhöhen", "Aktionen für Karte 0"]
    entry.locator("[aria-haspopup=menu]").click()
    expect(entry.locator(".pop-menu button")).to_have_text(["Bearbeiten", "Verschieben", "Löschen"])
    pg.keyboard.press("Escape")

    # Wunschliste: „Habe ich ✓“ bleibt sichtbar, Verschieben fällt im Menü weg
    pg.select_option("#collectionSelect", "wishlist")
    wish = pg.locator(".card-entry").first
    assert visible(wish) == ["„Karte 2“ groß ansehen", "Anzahl von Karte 2 verringern", "Anzahl von Karte 2 erhöhen", "Habe ich ✓", "Aktionen für Karte 2"]
    wish.locator("[aria-haspopup=menu]").click()
    expect(wish.locator(".pop-menu button")).to_have_text(["Bearbeiten", "Löschen"])


def test_filter_eingeklappt_mit_zaehler(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    app.tab("sammlung")
    expect(pg.locator("#collectionSearch")).to_be_visible()
    expect(pg.locator("#filterBox")).to_be_hidden()
    expect(pg.locator("#filterCount")).to_be_hidden()
    pg.click("#filterToggle")
    expect(pg.locator("#filterToggle")).to_have_attribute("aria-expanded", "true")
    pg.select_option("#filterLanguage", "DE")
    pg.select_option("#sortCollection", "name")
    expect(pg.locator("#filterCount")).to_have_text("2")
    pg.click("#filterToggle")
    expect(pg.locator("#filterBox")).to_be_hidden()
    expect(pg.locator("#filterCount")).to_have_text("2")  # zugeklappt bleibt sichtbar, dass Filter wirken



def test_menue_der_untersten_karte_bleibt_antippbar(new_app):
    """Ganz unten in der Liste ragte das Menü hinter die Leiste unten – „Löschen“ war nicht antippbar,
    auch ganz nach unten gescrollt. Dort klappt es jetzt nach oben auf."""
    app = new_app().open(STORAGE)
    pg = app.page
    app.tab("sammlung")
    entries = pg.locator(".card-entry")
    count = entries.count()
    app.js("scrollTo(0, document.documentElement.scrollHeight)")
    entries.last.locator("[aria-haspopup=menu]").click()
    expect(entries.last.locator(".pop-menu")).to_have_class("pop-menu up")
    delete = entries.last.locator("button[data-action=delete]")
    assert delete.evaluate("""(b) => { const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }""")
    pg.once("dialog", lambda d: d.accept())
    delete.click(timeout=3000)
    expect(entries).to_have_count(count - 1)
    # oben auf der Seite ist auf jedem Gerät Platz: dort klappt es wie gewohnt nach unten auf
    app.js("scrollTo(0, 0)")
    pg.click("#collectionMenu")
    expect(pg.locator("#collectionMenuBox")).to_have_class("pop-menu")

def test_alle_bereiche_gleicher_rahmen_und_keine_gestrichelten_knoepfe(new_app):
    app = new_app().open(STORAGE)
    assert app.js("[...document.querySelectorAll('.tab-panel > section')].filter((s) => !s.classList.contains('panel')).map((s) => s.className)") == []
    dashed = app.js("""[...document.querySelectorAll('button, .upload')]
      .filter((b) => getComputedStyle(b).borderTopStyle === 'dashed').map((b) => b.id || b.textContent.trim())""")
    assert dashed == []


def test_jede_auswahlliste_zeigt_ihren_pfeil(new_app):
    """Jede Auswahlliste hat den Pfeil des Grundstils, und rechts Platz dafür – eine eigene
    „background“-Angabe in einer Regel hatte ihn früher bei 16 Listen still gelöscht."""
    app = new_app().open()
    bad = app.js(r"""[...document.querySelectorAll('select')].filter((s) => {
      const cs = getComputedStyle(s);
      const pos = /calc\(100% - ([\d.]+)px\)/.exec(cs.backgroundPositionX);
      return cs.backgroundImage === 'none' || !pos || parseFloat(cs.paddingRight) < parseFloat(pos[1]) + parseFloat(cs.backgroundSize) + 2;
    }).map((s) => s.id || s.className)""")
    assert app.js("document.querySelectorAll('select').length") > 30
    assert bad == []
