"""Preissuche: mehrere Treffer zur Auswahl, fehlertolerante Suche bei verlesenen Namen,
Vorschläge der Bilderkennung, Fehlermeldungen."""
from playwright.sync_api import expect

from app import card_api, json_route


def card(cid, name, price, code="LOB-EN001"):
    return {"id": cid, "name": name, "type": "Normal Monster", "card_prices": [{"cardmarket_price": price}],
            "card_sets": [{"set_name": "LOB", "set_code": code, "set_rarity": "Common", "set_price": "0"}]}


CARDS = [card(46986414, "Dark Magician", "1.00", "LOB-EN005"), card(38033121, "Dark Magician Girl", "4.00", "MFC-EN000"),
         card(99789342, "Dark Magic Curtain", "0.50", "PSV-EN018"), card(89631139, "Blue-Eyes White Dragon", "2.00", "LOB-EN001")]


def open_price(app):
    app.tab("scan")
    app.page.click("#sub-preis")


def search(app, name):
    app.page.fill("#cardName", name)
    app.page.click("#priceButton")


def test_mehrere_treffer_auswaehlen(new_app):
    app = new_app(api=card_api(CARDS)).open()
    pg = app.page
    result = pg.locator("#priceResult")
    open_price(app)
    search(app, "Dark Magic")
    expect(result.locator("strong").first).to_have_text("3 Treffer für „Dark Magic“")
    expect(result.locator("button.match strong")).to_have_text(["Dark Magic Curtain", "Dark Magician", "Dark Magician Girl"])
    expect(pg.locator("#addFromPrice")).to_be_hidden()  # erst wählen, dann übernehmen
    result.locator("button.match").filter(has_text="Girl").click()
    expect(result).to_contain_text("Cardmarket (Ø): 4,00\xa0€")
    expect(pg.locator("#addFromPrice")).to_be_visible()
    result.locator("button.back-to-matches").click()
    expect(result.locator("button.match")).to_have_count(3)

    # exakter Name → sofort die Karte, keine Auswahl
    search(app, "dark magician")
    expect(result).to_contain_text("Cardmarket (Ø): 1,00\xa0€")
    expect(result.locator("button.match")).to_have_count(0)


def test_verlesener_name_findet_aehnliche(new_app):
    app = new_app(api=card_api(CARDS)).open()
    pg = app.page
    result = pg.locator("#priceResult")
    open_price(app)
    # so liest die Texterkennung glänzende Schrift manchmal
    search(app, "BLUEEYESWHITE DRAGQN")
    expect(result.locator("strong").first).to_have_text("Unsicher erkannt: „BLUEEYESWHITE DRAGQN“")
    expect(result).to_contain_text("Welche ist es? (wahrscheinlichste zuerst)")
    expect(result.locator("button.match strong").first).to_have_text("Blue-Eyes White Dragon")

    search(app, "Xyzzyqwv")
    expect(result).to_have_text("Keine Karte zu „Xyzzyqwv“ gefunden. Prüfe die Schreibweise oder wähle eine andere Sprache.")
    search(app, "X")
    expect(result).to_have_text("Bitte mindestens 2 Zeichen eingeben.")


def test_vorschlaege_der_bilderkennung(new_app):
    app = new_app(api=card_api(CARDS)).open()
    pg = app.page
    open_price(app)
    app.js("showArtCandidates([{ id: 89631139 }, { id: 46986414 }], 'EN', null)")
    result = pg.locator("#priceResult")
    expect(result.locator("strong").first).to_have_text("Bilderkennung: mögliche Karten")
    expect(result.locator("button.match strong")).to_have_text(["Blue-Eyes White Dragon", "Dark Magician"])
    app.js("showArtCandidates([{ id: 1 }], 'EN', null)")
    expect(result).to_have_text("Keine Karte sicher erkannt – gib den Namen manuell ein.")


def test_server_fehler(new_app):
    app = new_app(api=lambda route: json_route(route, {}, status=500)).open()
    open_price(app)
    search(app, "Dark Magician")
    expect(app.page.locator("#priceResult")).to_have_text("Preisabfrage fehlgeschlagen: Server antwortet mit Fehler 500.")


def test_unsicherer_name_mit_einem_treffer_wird_nicht_einfach_uebernommen(new_app):
    """Die Suche findet Teilwörter: ein verlesener Name kann genau eine – falsche – Karte treffen.
    Unsicher gelesen heißt dann: erst auswählen, im Serien-Scan erst nach dem Antippen übernehmen."""
    app = new_app(api=card_api(CARDS)).open()
    pg = app.page
    result = pg.locator("#priceResult")
    open_price(app)
    app.js("seriesMode.checked = true; seriesMode.dispatchEvent(new Event('change'))")
    app.js("session.seriesArmed = true; lookupPrice('Magic Curt', 'EN', null, { sure: false })")
    expect(result.locator("button.match strong")).to_have_text(["Dark Magic Curtain"])
    expect(pg.locator("#toastText")).not_to_be_visible()
    assert app.js("load('ygo.collection', []).length") == 0

    # Antippen bestätigt die Karte – jetzt übernimmt der Serien-Scan sie
    result.locator("button.match").click()
    expect(pg.locator("#toastText")).to_have_text("✓ Dark Magic Curtain → Meine Sammlung")
    assert app.js("load('ygo.collection', []).map(e => e.name)") == ["Dark Magic Curtain"]

    # sicher gelesener Name (z. B. über den Set-Code): ein Treffer reicht wie bisher
    app.js("session.seriesArmed = true; lookupPrice('Magic Curt', 'EN', null, { sure: true })")
    expect(pg.locator("#toastText")).to_have_text("✓ Dark Magic Curtain → Meine Sammlung (jetzt 2×)")
