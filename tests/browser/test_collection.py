"""Mehrere Sammlungen und Wunschliste: Migration alter Daten, Sammlung anlegen/löschen,
Serien-Scan in eine Sammlung, Verschieben, Markierungen, Teilen, fehlende Deckkarten,
CSV-Export."""
import base64

from playwright.sync_api import expect

from app import card_api


def card(i, name, ftype="effect", typ="Effect Monster", price="0.50"):
    return {"id": i, "name": name, "type": typ, "frameType": ftype, "card_prices": [{"cardmarket_price": price}],
            "card_sets": [{"set_name": "SD5", "set_code": "SD5-EN006", "set_rarity": "Common", "set_price": "1"}]}


GAIA = card(16589042, "Gaia, Ritter des Dunklen Windes", price="0.30")
FUSION = card(66889139, "Gaia, der Drachenchampion", "fusion", "Fusion Monster", "2.00")
# Android-Texterkennung liefert immer „Gaia“, Teilen landet in window.__shared
NATIVE = """window.Capacitor={isNativePlatform:()=>true, Plugins:{CardOcr:{recognize: async()=>({width:815,height:1157,text:'GAIA\\nSD5-DE006',
    lines:[{text:'GAIA, RITTER DES DUNKLEN WINDES',x:60,y:80,w:560,h:40},{text:'SD5-DE006',x:600,y:1000,w:130,h:20}]})},
    Share:{share: async(o)=>{window.__shared=o}}, Filesystem:{}}};"""
# Testbild: Inhalt egal, die Texterkennung ist nachgestellt
IMAGE = """(() => { const c = document.createElement('canvas'); c.width = 815; c.height = 1157; const g = c.getContext('2d');
  g.fillStyle = '#c8a050'; g.fillRect(0, 0, 815, 1157); g.fillStyle = '#2b5aa0'; g.fillRect(60, 200, 695, 620);
  return c.toDataURL('image/png').split(',')[1] })()"""


def entries(app, where=""):
    return app.js(f"""load('ygo.collection', []){where}.map(e => [e.name,
      e.collectionId === 'main' ? 'main' : e.collectionId === 'wishlist' ? 'wish' : 'ordner', e.quantity])""")


def test_sammlungen_und_wunschliste(new_app):
    app = new_app(init=NATIVE, api=card_api([GAIA, FUSION])).open({
        # alte Daten ohne Sammlung
        "ygo.collection": [{"id": "old1", "name": "Dunkler Magier", "quantity": 2, "language": "DE", "condition": "NM", "price": 4, "added": "2026-11-01T00:00:00Z"}]})
    pg = app.page
    toast = pg.locator("#toastText")
    select = pg.locator("#collectionSelect")
    options = lambda: app.js("[...collectionSelect.options].map(o => o.text)")

    app.tab("sammlung")
    expect(select).to_have_value("main")  # alte Einträge landen in der Hauptsammlung
    expect(pg.locator("#collectionList")).to_contain_text("Dunkler Magier")
    expect(pg.locator("#statValue")).to_have_text("8,00\xa0€")

    app.menu("#collectionMenu", "#collNew")
    pg.fill("#collName", "Ordner 1")
    pg.click("#collForm button[type=submit]")
    expect(select.locator("option:checked")).to_have_text("Ordner 1")
    assert options() == ["Alle Sammlungen", "Meine Sammlung", "Ordner 1", "★ Wunschliste"]
    app.menu("#collectionMenu", "#collNew")
    pg.fill("#collName", "ordner 1")
    pg.click("#collForm button[type=submit]")
    expect(pg.locator("#collError")).to_have_text("Diesen Namen gibt es schon.")
    pg.click("#collCancel")

    # Wunschliste: 3× Gaia von Hand
    select.select_option("wishlist")
    app.menu("#addMenu", "#addManual")
    pg.fill("#fName", "Gaia, Ritter des Dunklen Windes")
    pg.fill("#fQuantity", "3")
    pg.click("#saveCard")
    expect(pg.locator("#collectionList")).to_contain_text("Gaia, Ritter des Dunklen Windes")
    expect(pg.locator("#statValueLabel")).to_have_text("Kosten")

    # Serien-Scan nach „Ordner 1“ streicht eine Gaia von der Wunschliste
    app.tab("scan")
    pg.check("#seriesMode")
    pg.select_option("#seriesTarget", label="Ordner 1")
    pg.set_input_files("#imageInput", files=[{"name": "gaia.png", "mimeType": "image/png", "buffer": base64.b64decode(app.js(IMAGE))}])
    expect(toast).to_have_text("✓ Gaia, Ritter des Dunklen Windes → Ordner 1", timeout=15_000)
    assert entries(app) == [["Gaia, Ritter des Dunklen Windes", "ordner", 1], ["Gaia, Ritter des Dunklen Windes", "wish", 2],
                            ["Dunkler Magier", "main", 2]]
    assert app.js("load('ygo.collection', [])[0].cardId") == 16589042

    # alle Sammlungen zusammen, Verschieben, Markierung
    app.tab("sammlung")
    select.select_option("all")
    expect(pg.locator("#statCards")).to_have_text("3")
    expect(pg.locator("#statValue")).to_have_text("8,30\xa0€")
    expect(pg.locator(".tag")).to_have_text(["Ordner 1", "Meine Sammlung"])
    magician = pg.locator(".card-entry").filter(has_text="Magier")
    app.entry_action(magician.first, "move")
    pg.select_option("#moveTarget", label="Ordner 1")
    pg.fill("#moveQty", "1")
    pg.click("#moveForm button[type=submit]")
    expect(magician).to_have_count(2)
    assert entries(app, ".filter(e => e.name === 'Dunkler Magier')") == [["Dunkler Magier", "ordner", 1], ["Dunkler Magier", "main", 1]]

    app.entry_action(magician.first, "edit")
    pg.select_option("#fMark", "trade")
    pg.click("#saveCard")
    pg.click("#filterToggle")
    pg.select_option("#filterMark", "trade")
    expect(pg.locator("#filterCount")).to_have_text("1")  # Filter-Knopf zeigt, dass ein Filter wirkt
    expect(pg.locator(".card-entry")).to_have_count(1)
    expect(pg.locator(".tag-trade")).to_have_count(1)
    app.menu("#collectionMenu", "#shareList")
    app.wait("window.__shared")
    assert app.js("window.__shared.text") == ("Zum Tauschen (Alle Sammlungen):\n1× Dunkler Magier (Deutsch, Near Mint, Unlimited)\n\n"
                                               "– erstellt mit YGO Scanner")
    pg.select_option("#filterMark", "")
    expect(pg.locator("#filterCount")).to_be_hidden()

    # Deck: fehlende Karten auf die Wunschliste, nur einmal
    app.tab("decks")
    app.menu("#deckNewMenu", "#newDeck")
    pg.fill("#deckSearch", "gaia")
    pg.click("#deckSearchForm button")
    results = pg.locator(".deck-result")
    for _ in range(3):
        results.filter(has_text="Ritter").locator("button").first.click()
    results.filter(has_text="Drachen").locator("button").first.click()
    expect(pg.locator("#deckMissing")).to_contain_text("Dir fehlen 3 Karten · ca. 2,60\xa0€")
    app.menu("#deckMenu", "#missingToWishlist")
    expect(toast).to_have_text("★ 1 Karte auf die Wunschliste gesetzt")
    app.menu("#deckMenu", "#missingToWishlist")
    expect(toast).to_have_text("Alles schon auf der Wunschliste.")
    assert entries(app, ".filter(e => e.collectionId === 'wishlist')") == [
        ["Gaia, der Drachenchampion", "wish", 1], ["Gaia, Ritter des Dunklen Windes", "wish", 2]]

    # CSV-Export (Excel-taugliches Semikolon-Format)
    app.tab("sammlung")
    app.js("window.__csv = null; window.Capacitor.Plugins.Filesystem = { writeFile: async (o) => { window.__csv = o.data; return { uri: 'x' } } }")
    app.menu("#collectionMenu", "#exportCsv")
    head, first = app.wait("window.__csv && window.__csv.split('\\r\\n').slice(0, 2)")
    assert head.startswith("﻿Sammlung;Markierung;Name;Set-Code;Seltenheit;Sprache;Zustand;Auflage;Anzahl;Preis/Stück (€)")
    assert first.startswith('"Wunschliste";"";"Gaia, der Drachenchampion";"";"";"Deutsch";"Near Mint";"Unlimited";1;2,00;2,00;Nein;')

    # Sammlung löschen: Karten wandern in die Hauptsammlung
    select.select_option(label="Ordner 1")
    app.menu("#collectionMenu", "#collDelete")
    expect(select).to_have_value("main")
    assert options() == ["Alle Sammlungen", "Meine Sammlung", "★ Wunschliste"]
    assert entries(app, ".filter(e => e.collectionId !== 'wishlist')") == [
        ["Gaia, Ritter des Dunklen Windes", "main", 1], ["Dunkler Magier", "main", 2]]

    # die Hauptsammlung lässt sich nicht löschen – mit Erklärung
    app.menu("#collectionMenu", "#collDelete")
    assert app.dialogs[-1].startswith("„Meine Sammlung“ ist deine Hauptsammlung")
    assert app.js("getCollections().length") == 1


def test_auflage_unbekannt(new_app):
    """Ohne gelesenen Schriftzug ist die Auflage unbekannt – nicht Unlimited. Filtern und Korrigieren geht."""
    base = {"quantity": 1, "language": "DE", "condition": "NM", "added": "2026-12-01T00:00:00Z"}
    app = new_app().open({"ygo.collection": [
        {**base, "id": "u", "name": "Kuriboh", "edition": "unknown", "code": "LOB-DE005"},
        {**base, "id": "f", "name": "Dunkler Magier", "edition": "first"},
        {**base, "id": "o", "name": "Topf der Gier"},  # alter Eintrag ohne Angabe bleibt Unlimited
    ]})
    pg = app.page
    assert app.js("getCollection().map(e => e.edition)") == ["unknown", "first", "unlimited"]
    app.tab("sammlung")
    kuriboh = pg.locator(".card-entry").filter(has_text="Kuriboh")
    expect(kuriboh).not_to_contain_text("unbekannt")  # in der Liste keine Pseudo-Angabe
    pg.click("#filterToggle")
    pg.select_option("#filterEdition", "unknown")
    expect(pg.locator(".card-entry")).to_have_count(1)
    expect(pg.locator(".card-entry")).to_contain_text("Kuriboh")

    app.entry_action(kuriboh, "edit")
    expect(pg.locator("#fEdition")).to_have_value("unknown")
    pg.select_option("#fEdition", "first")
    pg.click("#saveCard")
    expect(pg.locator(".card-entry")).to_have_count(0)  # nicht mehr unbekannt
    assert app.js("load('ygo.collection', []).find(e => e.id === 'u').edition") == "first"
