"""Einkaufs-Rechner: Karten per Serien-Scan, letztem Scan und Suche erfassen, Preise pro Karte
oder für alles, Bewertung gegen Cardmarket, Wunschliste/Deck-Bedarf, Kauf in die Sammlung."""
from playwright.sync_api import expect

from app import SMALL_PHONE, card_api

STRANGE = {"id": 777, "name": "Seltsame Karte", "card_prices": [{"cardmarket_price": "0"}]}
STORAGE = {
    "ygo.collection": [
        {"id": "w1", "name": "Dunkler Magier", "cardId": 46986414, "collectionId": "wishlist", "quantity": 1, "target": 15, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "k", "name": "Kuriboh", "cardId": 40640057, "quantity": 2, "price": 0.5, "added": "2026-11-01T10:00:00.000Z"},
    ],
    "ygo.decks": [{"id": "d1", "name": "Blitz", "main": [{"id": 12580477, "name": "Raigeki", "qty": 3}], "extra": [], "side": []}],
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
}


def lookup(name, card_id, price):
    return f"session.lastLookup = {{ name: '{name}', cardId: {card_id}, code: '', rarity: 'Common', language: 'DE', price: {price}, edition: 'unlimited' }}"


def test_einkaufsrechner(new_app):
    app = new_app(api=card_api([STRANGE]), viewport=SMALL_PHONE).open(STORAGE)
    pg = app.page
    verdict = pg.locator("#shopVerdict")
    items = lambda: app.js("getShopping().items")

    # Serien-Scan mit Ziel Einkaufsliste – die Sammlung bleibt unberührt
    assert app.js("[...seriesTarget.options].some(o => o.value === SHOP_TARGET)")
    app.tab("handel")
    pg.click("#viewShop")
    pg.click("#shopSeries")
    app.wait("seriesMode.checked && location.hash === '#scan'")
    assert app.js("seriesTarget.value") == "shopping"
    app.js(f"{lookup('Raigeki', 12580477, 2)}; session.seriesArmed = true; seriesAdd(); session.seriesArmed = true; seriesAdd()")
    app.js(f"{lookup('Dunkler Magier', 46986414, 20)}; session.seriesArmed = true; seriesAdd()")
    expect(pg.locator("#toastText")).to_have_text("✓ Dunkler Magier → Einkaufsliste")
    assert len(app.collection()) == 2

    # letzter Scan + Suche (Karte ohne Marktpreis)
    app.tab("handel")
    pg.click("#viewShop")
    app.js(lookup("Kuriboh", 40640057, 0.5))
    pg.click("#shopScan")
    pg.fill("#shopSearch", "Seltsam")
    pg.click("#shopSearchBtn")
    pg.click("#shopResults [data-pick='0']")
    expect(pg.locator("#shopList li strong")).to_have_text(["Dunkler Magier", "Raigeki", "Kuriboh", "Seltsame Karte"])
    assert [i["qty"] for i in items()] == [2, 1, 1, 1]  # neueste oben, gleiche Karte zusammengefasst
    expect(pg.locator("#shopMarket")).to_have_text("24,50\xa0€")
    expect(pg.locator("#shopWishInfo")).to_have_text("1 Karte von deiner Wunschliste dabei")
    expect(verdict).to_contain_text("Noch kein Preis eingegeben")
    expect(verdict).to_contain_text("Marktwert 24,50\xa0€ für 5 Karten · 1 Karte ohne Marktpreis")

    # Preise je Karte
    def ask(name, value):
        uid = app.js(f"getShopping().items.find(i => i.name === '{name}').uid")
        field = pg.locator(f'[data-shop-ask="{uid}"]')
        field.fill(value)
        field.dispatch_event("change")

    ask("Dunkler Magier", "14")
    ask("Raigeki", "3")
    expect(verdict).to_contain_text("Guter Deal – 20,00\xa0€")
    expect(verdict).to_contain_text("17 % unter Marktwert (4,00\xa0€ gespart).")
    expect(pg.locator("#shopList .shop-badges")).to_have_text([
        "Wunschliste – unter deinem Wunschpreis · Neu für dich · 30 % unter Markt",
        "Deck braucht noch 3 · Neu für dich · 50 % über Markt",
        "Hast du: 2×",
        "Neu für dich"])
    assert app.js("[...shopList.querySelectorAll('li')].map(li => li.dataset.level ?? '-')") == ["good", "bad", "-", "-"]
    ask("Raigeki", "8")
    expect(verdict).to_contain_text("Zu teuer – 30,00\xa0€")
    expect(verdict).to_contain_text("25 % über Marktwert (6,00\xa0€ zu viel).")
    expect(verdict).to_contain_text("Fair wären höchstens 24,00\xa0€.")

    # ein Preis für alles: wird auf die Karten verteilt, Einzelfelder gesperrt
    pg.fill("#shopBundle", "18,50")
    pg.dispatch_event("#shopBundle", "change")
    expect(verdict).to_contain_text("Guter Deal – 18,50\xa0€")
    assert app.js("[...shopPaid(getShopping()).values()].reduce((s, v, i) => s + v * getShopping().items[i].qty, 0).toFixed(2)") == "18.50"
    assert app.js("[...document.querySelectorAll('[data-shop-ask]')].every(i => i.disabled)")
    uid = app.js("getShopping().items.find(i => i.name === 'Raigeki').uid")
    pg.click(f'[data-shop="dec"][data-uid="{uid}"]')
    app.wait("getShopping().items.find(i => i.name === 'Raigeki').qty === 1")

    # kaufen → in die Sammlung, mit anteiligem Einkaufspreis; Wunschliste erfüllt
    pg.click("#shopBuy")
    app.wait("getShopping().items.length === 0")
    bought = app.js("getCollection().map(e => [e.name, e.collectionId, e.quantity, e.purchase, e.purchased === localDay(), e.note])")
    assert sorted(bought, key=str) == sorted([
        ["Dunkler Magier", "main", 1, 12.33, True, "aus Einkauf"],
        ["Kuriboh", "main", 1, 0.31, True, "aus Einkauf"],
        ["Kuriboh", "main", 2, None, False, ""],
        ["Raigeki", "main", 1, 1.23, True, "aus Einkauf"],
        ["Seltsame Karte", "main", 1, 4.63, True, "aus Einkauf"]], key=str)
    assert app.js("getShopping().bundle") is None
    expect(pg.locator("#shopBuy")).to_be_disabled()
    assert app.js("shopSection.scrollWidth <= shopSection.clientWidth + 1"), "nichts ragt seitlich heraus"
