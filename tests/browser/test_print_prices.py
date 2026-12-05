"""Preis je Ausgabe: Seltenheit wählen, „ab“- und „≈“-Preise in Abfrage, Sammlung und Kartenansicht."""
from playwright.sync_api import expect

from app import card_api


def mams(rarity, usd="0"):
    return {"set_name": "Magnificent Maestros", "set_code": "MAMS-EN008", "set_rarity": rarity, "set_price": usd}


RED_NOVA = {"id": 65541655, "name": "Red Nova Dragon - Burning Soul", "type": "Synchro Monster",
            "card_prices": [{"cardmarket_price": "0.02", "tcgplayer_price": "0.34"}],
            "card_sets": [mams("Grand Master Rare"), mams("Starlight Rare"), mams("Ultra Rare")]}


def test_seltenheit_waehlen_und_ab_preis(new_app):
    app = new_app(api=card_api([RED_NOVA])).open({"ygo.lastBackup": "2026-12-01T00:00:00Z"})
    pg = app.page
    lookup = lambda: app.js("[session.lastLookup.rarity, session.lastLookup.price, session.lastLookup.priceKind]")

    # Abfrage mit Setnummer: es gibt sie in drei Seltenheiten, die häufigste ist vorgewählt
    app.tab("scan")
    pg.click("#sub-preis")
    app.js("lookupPrice('Red Nova Dragon - Burning Soul', 'EN', extractSetCode('MAMS-EN008'))")
    buttons = pg.locator("#priceResult [data-print]")
    expect(buttons).to_have_text(["Ultra Rare", "Grand Master Rare", "Starlight Rare"])
    expect(buttons.first).to_have_attribute("aria-pressed", "true")
    info = pg.locator("#priceResult .print-info")
    expect(info).to_have_text("Ausgabe: Magnificent Maestros · Ultra Rare · MAMS-EN008Preis dieser Ausgabe: 0,02\xa0€")
    assert lookup() == ["Ultra Rare", 0.02, ""]

    # teurere Seltenheit ohne eigenen Preis → nur Untergrenze
    buttons.filter(has_text="Grand Master Rare").click()
    expect(buttons.nth(1)).to_have_attribute("aria-pressed", "true")
    expect(buttons.first).to_have_attribute("aria-pressed", "false")
    expect(info).to_contain_text("Preis dieser Ausgabe: ab 0,02\xa0€")
    expect(info).to_contain_text("für diese Seltenheit gibt es noch keinen eigenen Preis")
    assert lookup() == ["Grand Master Rare", 0.02, "min"]

    # übernehmen → Sammlung und Kartenansicht zeigen „ab“
    app.js("addToCollection(session.lastLookup)")
    entry = app.collection()[0]
    assert [entry["rarity"], entry["price"], entry["priceKind"]] == ["Grand Master Rare", 0.02, "min"]
    app.tab("sammlung")
    expect(pg.locator("#collectionList .card-value small")).to_have_text("1 × ab 0,02\xa0€")
    pg.click("#viewBinder")
    pg.click("#binderGrid .pocket")
    expect(pg.locator("#cardViewerMeta")).to_have_text("MAMS-EN008 · Grand Master Rare · ab 0,02\xa0€")
    pg.click("#cardViewerClose")

    # ein eigener Preis ersetzt den unsicheren
    app.js("(() => { const c = getCollection(); Object.assign(c[0], sanitizeEntry({ ...c[0], price: 150, priceManual: true })); saveCollection(c) })()")
    entry = app.collection()[0]
    assert [entry["price"], entry["priceKind"], entry["priceManual"]] == [150, "", True]
