"""Unteransichten von Handel und Spielen zeichnen sich, sobald man sie sieht – auch über die Menüleiste."""
from playwright.sync_api import expect

STORAGE = {"ygo.collection": [{"id": "c1", "name": "Karte 1", "quantity": 1, "price": 1}]}
# jede Meldung „view:shown“ mitschreiben
RECORD = "window.__shown = []; Events.on('view:shown', ({ view }) => window.__shown.push(view))"


def test_bereich_ueber_menueleiste_zeichnet_gewaehlte_unteransicht(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    app.js(RECORD)
    app.tab("spielen")
    # „Karten aus“ war leer, bis man zum Duell und zurück wechselte
    expect(pg.locator("#gameCollection option")).to_have_text(["Alle Sammlungen", "Meine Sammlung"])
    pg.click("#viewDuel")
    app.tab("handel")
    app.tab("spielen")  # zurück: jetzt ist Duell gewählt und meldet sich
    assert app.js("window.__shown") == ["game", "duel", "trade", "duel"]


def test_unteransicht_direkt_oeffnen_meldet_genau_einmal(new_app):
    app = new_app().open(STORAGE)
    app.js(RECORD)
    app.js("openSubView('shop')")
    expect(app.page.locator("#shopSection")).to_be_visible()
    assert app.js("window.__shown") == ["shop"]  # nicht zusätzlich die vorher gewählte Unteransicht


def test_start_direkt_in_einem_bereich(new_app):
    app = new_app().open(STORAGE, path="/index.html#spielen")
    expect(app.page.locator("#gameCollection option")).to_have_count(2)
