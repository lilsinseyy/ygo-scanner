"""Versiegelte Produkte und gegradete Karten in der Sammlung, Erscheinungskalender,
Booster-Öffnung mitzählen (gezogene Karten, Seltenheiten, Gewinn)."""
import datetime

from playwright.sync_api import expect

from app import card_api


def day(n):
    return (datetime.date.today() + datetime.timedelta(days=n)).isoformat()


SETS = [{"set_name": "Zukunfts-Set", "set_code": "ZUK", "num_of_cards": 100, "tcg_date": day(10)},
        {"set_name": "Heute-Set", "set_code": "HEU", "num_of_cards": 60, "tcg_date": day(0)},
        {"set_name": "Legend of Blue Eyes White Dragon", "set_code": "LOB", "num_of_cards": 126, "tcg_date": "2002-03-08"}]


def test_versiegelt_und_gegradet(app):
    pg = app.page
    app.tab("sammlung")
    app.menu("#addMenu", "#addSealed")
    expect(pg.locator("#fNameLabel")).to_have_text("Produktname *")
    expect(pg.locator("#fProduct")).to_be_visible()
    expect(pg.locator("#fCode")).to_be_hidden()
    expect(pg.locator("#fGradeCompany")).to_be_hidden()
    pg.fill("#fName", "Legend of Blue Eyes Display")
    pg.select_option("#fProduct", "display")
    pg.fill("#fPrice", "2500")
    pg.click("#saveCard")
    expect(pg.locator(".tag-sealed")).to_have_text(["Display"])
    assert app.js("getCollection().map(e => [e.kind, e.product, e.price])") == [["sealed", "display", 2500]]

    # gegradete Karte zweimal, verschiedene Zertifikate → getrennte Einträge
    for cert in ["12345678", "87654321"]:
        app.menu("#addMenu", "#addManual")
        expect(pg.locator("#fCode")).to_be_visible()
        expect(pg.locator("#fProduct")).to_be_hidden()
        expect(pg.locator("#fGrade")).to_be_hidden()  # Note erst nach Wahl der Firma
        pg.fill("#fName", "Dunkler Magier")
        pg.select_option("#fGradeCompany", "PSA")
        pg.fill("#fGrade", "10")
        pg.fill("#fCert", cert)
        pg.fill("#fPrice", "300")
        pg.click("#saveCard")
    expect(pg.locator("a.tag-graded")).to_have_count(2)
    assert app.js("getCollection().filter(e => e.gradeCompany).map(e => [e.gradeCompany, e.grade, e.cert, e.quantity])") == [
        ["PSA", "10", "87654321", 1], ["PSA", "10", "12345678", 1]]
    expect(pg.locator("a.tag-graded").first).to_have_attribute("href", "https://www.psacard.com/cert/87654321")
    # „Preise aktualisieren“ lässt Versiegeltes und Gegradetes in Ruhe
    assert app.js("getCollection().filter(e => !e.priceManual && !e.gradeCompany && e.kind !== 'sealed').length") == 0


def test_booster_oeffnung(new_app):
    app = new_app(api=card_api(sets=SETS)).open({"ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    pg = app.page
    app.tab("handel")
    pg.click("#viewBooster")
    releases = pg.locator("#releaseList")
    expect(releases).to_contain_text("Demnächst")
    expect(releases).to_contain_text("heute")
    expect(releases).to_contain_text("in 10 Tagen")
    expect(releases).to_contain_text("Zuletzt erschienen")
    assert releases.inner_text().index("Heute-Set") < releases.inner_text().index("Zukunfts-Set")
    expect(pg.locator("#openingSets option")).to_have_count(3)

    pg.fill("#openingSet", "Legend of Blue Eyes White Dragon")
    pg.fill("#openingPacks", "3")
    pg.fill("#openingCost", "12")
    pg.click("#openingForm button[type=submit]")
    expect(pg.locator("#openingLive .opening.live")).to_be_visible()
    expect(pg.locator("#openingForm")).to_be_hidden()
    for name, code, rarity, price, where in [("Blauäugiger w. Drache", "LOB-DE001", "Ultra Rare", 20, "main"),
                                             ("Kuriboh", "LOB-DE010", "Common", 0.2, "main"),
                                             ("Topf", "LOB-DE011", "Common", 0.1, "wishlist")]:  # Wunschliste zählt nicht
        app.js(f"addToCollection({{ name: '{name}', code: '{code}', rarity: '{rarity}', price: {price}, language: 'DE', edition: 'unlimited', collectionId: '{where}' }})")
    expect(pg.locator("#openingLive .opening-nums")).to_contain_text("2 Karten")
    expect(pg.locator("#openingLive .opening-nums")).to_contain_text("20,20\xa0€")
    expect(pg.locator("#openingLive .opening-nums")).to_contain_text("+8,20\xa0€")
    expect(pg.locator("#openingLive .rarity-list")).to_have_text("Ultra Rare: 1× · etwa 1 pro 3 Booster")

    pg.click("[data-opening='end']")
    expect(pg.locator("#toastText")).to_have_text("Öffnung beendet: +8,20\xa0€")
    expect(pg.locator(".opening-total")).to_have_text("Insgesamt 3 Booster geöffnet · bezahlt 12,00\xa0€ · gezogen 20,20\xa0€ · +8,20\xa0€")
    assert app.js("buildBackup().openings.length") == 1
