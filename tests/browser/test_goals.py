"""Sammelziele: Vorschläge, Ziele anlegen (Set, Archetyp, Deck, Wert), Fortschritt, fehlende und
günstige Karten, Wunschliste, Ziel erreicht (Meldung, Trophäe, Abzeichen), Ziel löschen."""
from playwright.sync_api import expect

from app import SMALL_PHONE, card_api

LOB_NAME = "Legend of Blue Eyes White Dragon"


def card(cid, name, num, price, arch=None):
    return {"id": cid, "name": name, "archetype": arch, "card_prices": [{"cardmarket_price": str(price)}],
            "card_sets": [{"set_name": LOB_NAME, "set_code": f"LOB-EN{num:03d}", "set_rarity": "Common"}]}


LOB = [card(1, "Blue-Eyes White Dragon", 1, 30, "Blue-Eyes"), card(2, "Hitotsu-Me Giant", 2, 0.2),
       card(3, "Flame Swordsman", 3, 0.5), card(4, "Skull Servant", 4, 4)]
BLUE = [LOB[0], {"id": 5, "name": "Blue-Eyes Alternative White Dragon", "card_prices": [{"cardmarket_price": "0.8"}]},
        {"id": 6, "name": "Blue-Eyes Spirit Dragon", "card_prices": [{"cardmarket_price": "3"}]}]
STORAGE = {
    "ygo.collection": [
        {"id": "a", "name": "Blauäugiger w. Drache", "cardId": 1, "code": "LOB-DE001", "archetype": "Blue-Eyes", "quantity": 1, "price": 30, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "b", "name": "Hitotsu-Me Giant", "cardId": 2, "code": "LOB-DE002", "quantity": 3, "price": 0.2, "added": "2026-11-01T10:00:00.000Z"},
    ],
    "ygo.decks": [{"id": "d1", "name": "Flammen", "main": [{"id": 3, "name": "Flame Swordsman", "qty": 2, "price": 0.5},
                                                          {"id": 2, "name": "Hitotsu-Me Giant", "qty": 1}], "extra": [], "side": []}],
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
}
SET_GOAL = ["Set LOB – Legend of Blue Eyes White Dragon komplett", "2/4",
            ["Es fehlen 2 Karten · ca. 4,50\xa0€", "Günstig zu haben: 1 fehlende Karte bis 1 € – Flame Swordsman (0,50\xa0€)"]]


def archetype(ep, q):
    return {"data": BLUE} if q.get("archetype") == "Blue-Eyes" else None


def test_sammelziele(new_app):
    sets = [{"set_name": LOB_NAME, "set_code": "LOB", "num_of_cards": 4, "tcg_date": "2002-03-08"}]
    app = new_app(api=card_api(LOB, sets, extra=archetype), viewport=SMALL_PHONE).open(STORAGE)
    pg = app.page
    rows = lambda: app.js("""[...goalList.querySelectorAll('.goal-row')].map(r => [r.querySelector('strong').textContent,
      r.querySelector('.progress-head small').textContent, [...r.querySelectorAll('.goal-hint')].map(h => h.textContent)])""")

    app.tab("sammlung")
    pg.click("#viewProgress")
    expect(pg.locator("#goalEmpty")).to_be_visible()
    expect(pg.locator("#goalSuggest > *")).to_have_text(["+ Set LOB komplett", "+ Alle „Blue-Eyes“-Karten",
                                                         "+ Deck „Flammen“ komplett", "+ Sammlung 50\xa0€ wert"])

    # Vorschlag übernehmen: Set
    pg.click("[data-goal-suggest='0']")
    expect(pg.locator("#goalList .goal-hint")).to_have_count(2)
    assert rows() == [SET_GOAL]

    # Formular: Archetyp (erst falsch), Deck, Wert, Wert doppelt
    pg.click("#goalNew")
    expect(pg.locator("#goalForm")).to_be_visible()
    assert app.js("[...goalType.options].map(o => o.value)") == ["set", "archetype", "deck", "value", "cards"]
    assert app.js("goalOptions.children.length") > 0
    pg.select_option("#goalType", "archetype")
    pg.fill("#goalRef", "Quatsch")
    pg.click("#goalAdd")
    expect(pg.locator("#goalError")).to_have_text("Archetyp „Quatsch“ nicht gefunden – die Namen sind englisch, z. B. Blue-Eyes.")
    pg.fill("#goalRef", "Blue-Eyes")
    pg.click("#goalAdd")
    expect(pg.locator("#goalForm")).to_be_hidden()
    pg.click("#goalNew")
    pg.select_option("#goalType", "deck")
    expect(pg.locator("#goalRef")).to_be_hidden()
    expect(pg.locator("#goalDeck option")).to_have_text(["Flammen"])
    pg.click("#goalAdd")
    expect(pg.locator("#goalForm")).to_be_hidden()
    for _ in range(2):
        pg.click("#goalNew")
        pg.select_option("#goalType", "value")
        pg.fill("#goalRef", "50")
        pg.click("#goalAdd")
    expect(pg.locator("#toastText")).to_have_text("Dieses Ziel gibt es schon.")
    pg.click("#goalNew")  # schließen
    expect(pg.locator("#goalList .goal-row")).to_have_count(4)
    app.wait("goalList.querySelectorAll('.goal-hint').length === 7")
    assert rows() == [
        ["Sammlung 50\xa0€ wert", "30,60\xa0€ / 50\xa0€", ["Noch 19,40\xa0€ bis zum Ziel."]],
        SET_GOAL,
        ["Alle „Blue-Eyes“-Karten", "1/3", ["Es fehlen 2 Karten · ca. 3,80\xa0€",
                                             "Günstig zu haben: 1 fehlende Karte bis 1 € – Blue-Eyes Alternative White Dragon (0,80\xa0€)"]],
        ["Deck „Flammen“ komplett", "1/3", ["Es fehlen 2 Karten · ca. 1,00\xa0€",
                                             "Günstig zu haben: 1 fehlende Karte bis 1 € – Flame Swordsman (0,50\xa0€)"]],
    ]

    # fehlende Karten anzeigen und auf die Wunschliste setzen
    set_id = app.js("getGoals().find(g => g.type === 'set').id")
    pg.click(f"[data-goal-open='{set_id}']")
    expect(pg.locator("#goalList .goal-missing li strong")).to_have_text(["Flame Swordsman", "Skull Servant"])
    pg.click(".goal-missing [data-goal-wish='3']")
    arch_id = app.js("getGoals().find(g => g.type === 'archetype').id")
    pg.click(f"[data-goal-wish-all='{arch_id}']")
    app.wait("getCollection().filter(e => e.collectionId === 'wishlist').length === 3")
    assert app.js("getCollection().filter(e => e.collectionId === 'wishlist').map(e => e.name).sort()") == [
        "Blue-Eyes Alternative White Dragon", "Blue-Eyes Spirit Dragon", "Flame Swordsman"]

    # Ziel erreicht: die fehlenden LOB-Karten kommen dazu
    app.js("""saveCollection([...getCollection(),
      sanitizeEntry({ name: 'Flame Swordsman', cardId: 3, code: 'LOB-DE003', quantity: 2, price: 0.5 }),
      sanitizeEntry({ name: 'Skull Servant', cardId: 4, code: 'LOB-DE004', quantity: 1, price: 4 })])""")
    expect(pg.locator("#toastText")).to_have_text("Ziel erreicht: Set LOB – Legend of Blue Eyes White Dragon komplett, Deck „Flammen“ komplett!")
    assert app.js("getGoals().filter(g => g.done).map(g => [g.type, g.done === localDay()])") == [["set", True], ["deck", True]]
    expect(pg.locator("#goalList .goal-row.done strong")).to_have_text(["Set LOB – Legend of Blue Eyes White Dragon komplett", "Deck „Flammen“ komplett"])
    expect(pg.locator("#badges .badge.done").filter(has_text="Erstes Sammelziel")).to_have_count(1)

    pg.click(f"[data-goal-remove='{arch_id}']")
    app.wait("getGoals().length === 3")
    assert app.js("getGoals().map(g => g.type)") == ["set", "deck", "value"]
    assert app.js("goalSection.scrollWidth <= goalSection.clientWidth + 1"), "nichts ragt seitlich heraus"
