"""Stempelkarte je Set, doppelte Karten (markieren mit Aufteilen) und Deck aus der Sammlung."""
from playwright.sync_api import expect

from app import card_api

LOB_NAME = "Legend of Blue Eyes White Dragon"


def card(cid, name, num, typ="Normal Monster", frame="normal", arch="Blue-Eyes", views=0, price="1.00"):
    return {"id": cid, "name": name, "type": typ, "frameType": frame, "archetype": arch,
            "card_sets": [{"set_name": LOB_NAME, "set_code": f"LOB-EN{num}", "set_rarity": "Common"}],
            "card_prices": [{"cardmarket_price": price}], "misc_info": [{"views": views}]}


LOB = [card(1, "Blue-Eyes White Dragon", "001", views=900, price="20.00"), card(2, "Mystical Elf", "002", arch=None),
       card(3, "Hitotsu-Me Giant", "003", arch=None), card(4, "Flame Swordsman", "004", arch=None), card(5, "Skull Servant", "005", arch=None)]
ARCHETYPE = [card(1, "Blue-Eyes White Dragon", "001", views=900),
             card(10, "Blue-Eyes Alternative White Dragon", "010", typ="Effect Monster", frame="effect", views=800),
             card(11, "The Melody of Awakening Dragon", "011", typ="Spell Card", frame="spell", views=700),
             card(12, "Sage with Eyes of Blue", "012", typ="Tuner Monster", frame="effect", views=600),
             card(13, "Blue-Eyes Twin Burst Dragon", "013", typ="Fusion Monster", frame="fusion", views=500),
             card(14, "Blue-Eyes Spirit Dragon", "014", typ="Synchro Monster", frame="synchro", views=400)]
STAPLES = [card(20, "Ash Blossom & Joyous Spring", "020", typ="Effect Monster", frame="effect", arch=None)]


def entry(i, name, code, qty, cid, price, arch=""):
    return {"id": i, "name": name, "code": code, "rarity": "Common", "quantity": qty, "cardId": cid, "price": price, "archetype": arch, "added": "2026-03-10T10:00:00.000Z"}


STORAGE = {
    "ygo.collection": [
        entry("a", "Blue-Eyes White Dragon", "LOB-DE001", 2, 1, 20, "Blue-Eyes"),
        entry("b", "Mystical Elf", "LOB-DE002", 4, 2, 0.5),
        entry("c", "Hitotsu-Me Giant", "LOB-DE003", 1, 3, 0.3),
        entry("d", "Ash Blossom & Joyous Spring", "MP19-DE016", 2, 20, 8),
        entry("e", "Sage with Eyes of Blue", "SDWD-DE006", 1, 12, 0.4, "Blue-Eyes"),
        entry("f", "Blue-Eyes Twin Burst Dragon", "LDS2-DE019", 1, 13, 1.5, "Blue-Eyes"),
    ],
    "ygo.decks": [{"id": "d1", "name": "Weiß", "main": [{"id": 1, "name": "Blue-Eyes White Dragon", "qty": 2}], "extra": [], "side": []}],
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
}


def lookups(ep, q):
    if q.get("cardset"):
        return {"data": LOB}
    if q.get("archetype") == "Blue-Eyes":
        return {"data": ARCHETYPE}
    if q.get("name"):
        return {"data": STAPLES}
    return None


def test_stempelkarte(new_app):
    sets = [{"set_name": LOB_NAME, "set_code": "LOB", "num_of_cards": 5, "tcg_date": "2002-03-08"}]
    app = new_app(api=card_api(sets=sets, extra=lookups)).open(STORAGE)
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewProgress")
    pg.click('[data-set="LOB"]')
    expect(pg.locator(".stamp")).to_have_count(5)
    expect(pg.locator(".stamp.owned")).to_have_count(3)
    expect(pg.locator(".stamp.missing")).to_have_count(2)
    expect(pg.locator(".missing-head small")).to_have_text("2 fehlen · ca. 2,00\xa0€")

    pg.click('.stamp.missing[data-stamp="004"]')  # fehlende antippen → Wunschliste
    expect(pg.locator('[data-stamp="004"]')).to_have_class("stamp missing wished")
    assert app.js("getCollection().filter(e => e.collectionId === WISHLIST).map(e => e.name)") == ["Flame Swordsman"]
    pg.click('.stamp.owned[data-stamp="001"]')  # vorhandene antippen → große Ansicht
    expect(pg.locator("#cardViewerName")).to_have_text("Blue-Eyes White Dragon")
    pg.click("#cardViewerClose")

    pg.click('[data-set-mode="missing"]')
    expect(pg.locator(".missing-list li")).to_have_count(2)
    expect(pg.locator(".stamp")).to_have_count(0)
    assert app.js("load('ygo.setBoxMode')") == "missing"



def test_doppelte_seitenweise_und_aktuell_nach_wechsel(new_app):
    """Große Sammlung: 60 Doppelte je Seite. Versteckt wird nicht neu gezeichnet, beim Öffnen ist die Liste aktuell."""
    cards = [{"id": f"s{i}", "name": f"Karte {i:03d}", "cardId": 1000 + i, "quantity": 2, "price": 1} for i in range(130)]
    # ohne IntersectionObserver: nur der Knopf lädt nach (sonst hinge es von der Bildschirmhöhe ab)
    app = new_app(init="delete window.IntersectionObserver").open({"ygo.collection": cards})
    pg = app.page
    app.tab("handel")
    items = pg.locator("#spareList .spare-item")
    expect(pg.locator("#spareSummary")).to_contain_text("130 Karten · 130 verschiedene")
    expect(items).to_have_count(60)
    expect(pg.locator("#spareList .load-more button")).to_have_text("Weitere 60 anzeigen (70 übrig)")
    pg.click("#spareList .load-more button")
    expect(items).to_have_count(120)
    pg.click("#spareList .load-more button")
    expect(items).to_have_count(130)
    expect(pg.locator("#spareList .load-more")).to_have_count(0)
    pg.click('button[data-spare="id:1000"][data-mark="trade"]')  # markieren zeichnet neu, die Seiten bleiben offen
    expect(pg.locator('button[data-spare="id:1000"][data-mark="trade"]')).to_have_attribute("aria-pressed", "true")
    expect(items).to_have_count(130)

    app.tab("sammlung")
    app.js("saveCollection([...getCollection(), sanitizeEntry({ name: 'Neu', cardId: 5000, quantity: 3, price: 1 })])")
    expect(pg.locator("#spareSummary")).to_contain_text("130 Karten")  # versteckt: nicht neu gezeichnet
    app.tab("handel")
    expect(pg.locator("#spareSummary")).to_contain_text("132 Karten · 131 verschiedene")

def test_doppelte_und_deck_aus_sammlung(new_app):
    app = new_app(api=card_api(extra=lookups)).open(STORAGE)
    pg = app.page
    app.tab("handel")
    # BEWD wird vom Deck „Weiß“ gebraucht → nicht doppelt
    assert app.js("spareGroups().map(g => [g.name, g.total, g.kept, g.spare])") == [
        ["Ash Blossom & Joyous Spring", 2, 1, 1], ["Mystical Elf", 4, 1, 3]]
    expect(pg.locator("#spareSummary")).to_have_text("4 Karten · 2 verschiedene · zusammen ca. 9,50\xa0€")
    pg.click("#spareMarkTrade")
    expect(pg.locator("#toastText")).to_have_text("4 Karten markiert: Zum Tauschen")
    assert sorted(app.js("getCollection().filter(e => e.name === 'Mystical Elf').map(e => [e.quantity, e.mark])")) == [[1, ""], [3, "trade"]]
    pg.select_option("#spareKeep", "3")  # Playset behalten
    app.wait("spareGroups().length === 1")
    assert app.js("spareGroups().map(g => [g.name, g.spare])") == [["Mystical Elf", 1]]
    pg.select_option("#spareKeep", "1")
    pg.click('button[data-spare="id:20"][data-mark="sell"]')
    app.wait("getCollection().filter(e => e.cardId === 20).length === 2")
    assert sorted(app.js("getCollection().filter(e => e.cardId === 20).map(e => [e.quantity, e.mark])")) == [[1, ""], [1, "sell"]]
    assert app.js("ownedCount({ id: 20, name: 'Ash Blossom & Joyous Spring' }, getCollection())") == 1, "Verkaufte zählen nicht für Decks"

    # Deck aus der Sammlung: eigene Karten + beliebte fehlende + Standardkarte
    app.tab("decks")
    app.menu("#deckNewMenu", "#autoDeckOpen")
    archetypes = pg.locator("#autoDeckList button[data-archetype]")
    expect(archetypes).to_have_count(1)
    expect(archetypes).to_have_attribute("data-archetype", "Blue-Eyes")
    archetypes.click()
    deck = app.wait("getDecks().find(d => d.name.includes('Blue-Eyes'))")
    assert deck["name"] == "Blue-Eyes (aus Sammlung)"
    assert [(c["name"], c["qty"]) for c in deck["main"]] == [
        ("Blue-Eyes White Dragon", 2), ("Sage with Eyes of Blue", 1), ("Ash Blossom & Joyous Spring", 1),
        ("Blue-Eyes Alternative White Dragon", 3), ("The Melody of Awakening Dragon", 3)]
    assert [(c["name"], c["qty"]) for c in deck["extra"]] == [("Blue-Eyes Twin Burst Dragon", 1), ("Blue-Eyes Spirit Dragon", 1)]
    expect(pg.locator("#deckEditor")).to_be_visible()
    expect(pg.locator("#deckName")).to_have_value("Blue-Eyes (aus Sammlung)")
    assert app.js("missingCards(getDecks().find(d => d.name.includes('Blue-Eyes'))).map(c => [c.name, c.missing])") == [
        ["Blue-Eyes Alternative White Dragon", 3], ["The Melody of Awakening Dragon", 3], ["Blue-Eyes Spirit Dragon", 1]]
