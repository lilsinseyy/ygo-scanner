"""Decks: bauen (Suche, Limits, Extra-Deck), Warnungen, fehlende Karten, .ydk-Export/-Import,
Bannliste, Karte aus der Preissuche ins Deck, Löschen."""
import re

from playwright.sync_api import expect

from app import card_api


def card(i, name, ftype="normal", typ="Normal Monster", price="0.50", ban=None):
    c = {"id": i, "name": name, "type": typ, "frameType": ftype, "card_prices": [{"cardmarket_price": price}], "card_sets": []}
    if ban:
        c["banlist_info"] = {"ban_tcg": ban}
    return c


POT = card(55144522, "Topf der Gier", "spell", "Spell Card", "1.00", "Forbidden")
REB = card(83764718, "Monster-Wiedergeburt", "spell", "Spell Card", "0.40", "Limited")
GAIA = card(16589042, "Gaia, Ritter des Dunklen Windes", "effect", "Effect Monster", "0.30")
FUS = card(66889139, "Gaia, der Drachenchampion", "fusion", "Fusion Monster", "2.00")


def banlist(ep, q):
    return {"data": [POT, REB]} if q.get("banlist") == "tcg" else None


def test_deck_bauen_exportieren_importieren(new_app):
    app = new_app(api=card_api([POT, REB, GAIA, FUS], extra=banlist), accept_downloads=True).open({
        "ygo.collection": [{"id": "a", "name": "Gaia, Ritter des Dunklen Windes", "quantity": 1, "language": "DE",
                            "condition": "NM", "cardId": 16589042, "added": "2026-11-01T00:00:00Z"}]})
    pg = app.page
    toast = pg.locator("#toastText")
    app.tab("decks")
    expect(pg.locator("#deckList")).to_contain_text("Noch keine Decks")

    app.menu("#deckNewMenu", "#newDeck")
    pg.fill("#deckName", "Krieger")
    pg.press("#deckName", "Tab")
    results = pg.locator(".deck-result")

    def search(text):
        pg.fill("#deckSearch", text)
        pg.click("#deckSearchForm button")

    search("gaia")
    expect(results).to_have_count(2)
    expect(results.locator("button:first-child")).to_have_text(["+ Extra", "+ Main"])  # Fusion gehört ins Extra-Deck

    knight = results.filter(has_text="Ritter").locator("button").first
    for _ in range(4):
        knight.click()
    expect(toast).to_have_text("Gaia, Ritter des Dunklen Windes: schon 3× im Deck.")
    expect(pg.locator("#countMain")).to_have_text("3")
    results.filter(has_text="Drachenchampion").locator("button").first.click()
    expect(pg.locator("#countExtra")).to_have_text("1")

    search("topf")
    expect(results).to_have_count(1)
    results.first.locator("button").first.click()
    expect(pg.locator("#deckWarnings")).to_have_text("Main-Deck: 4 Karten – mindestens 40 nötig.Topf der Gier: 1× – Verboten, erlaubt 0.")
    expect(pg.locator("#deckStats")).to_contain_text("Noch nicht regelkonform")
    expect(pg.locator("#deckStats")).to_contain_text("Main 4/40–60 · Extra 1/15 · Side 0/15")
    expect(pg.locator("#deckMissing")).to_contain_text("Dir fehlen 4 Karten · ca. 3,60\xa0€")  # 1 Gaia ist in der Sammlung

    pg.locator("#deckMain .deck-card").filter(has_text="Ritter").locator("button[data-act=move]").click()
    expect(pg.locator("#countMain")).to_have_text("3")
    expect(pg.locator("#countSide")).to_have_text("1")

    with pg.expect_download() as download:
        app.menu("#deckMenu", "#exportYdk")
    ydk = open(download.value.path(), encoding="utf-8").read()
    assert ydk.split() == ["#created", "by", "YGO", "Scanner", "#main", "16589042", "16589042", "55144522",
                           "#extra", "66889139", "!side", "16589042"]

    pg.click("#deckBack")
    expect(pg.locator("#deckList")).to_contain_text("Main 3 · Extra 1 · Side 1")
    expect(pg.locator("#deckList")).to_contain_text("2 Hinweise")
    expect(pg.locator("#deckList")).to_contain_text("4 Karten fehlen dir noch")

    pg.set_input_files("#importYdk", files=[{"name": "Krieger Kopie.ydk", "mimeType": "text/plain", "buffer": ydk.encode()}])
    expect(pg.locator("#deckListStatus")).to_have_text("„Krieger Kopie“ importiert.")
    expect(pg.locator(".deck-item")).to_have_count(2)

    pg.click("#viewBanlist")
    view = pg.locator("#banlistView")
    expect(view).to_contain_text("2 Karten · Datenbank-Stand 28.11.2026")
    expect(view).to_contain_text("Verboten (max. 0) – 1")
    expect(view).to_contain_text("Topf der Gier")
    expect(view).to_contain_text("Limitiert (max. 1) – 1")

    # aus der Preissuche direkt ins Deck
    app.tab("scan")
    pg.click("#sub-preis")
    pg.fill("#cardName", "Monster-Wiedergeburt")
    pg.click("#priceButton")
    pg.click("#addToDeck")
    expect(pg.locator("#deckPickList button")).to_have_count(2)
    expect(pg.locator("#deckPickList")).to_contain_text("Krieger Kopie (Main 3)")
    pg.locator("#deckPickList button").first.click()
    expect(toast).to_have_text("Monster-Wiedergeburt → Main-Deck")
    expect(pg.locator("#tab-decks")).to_have_class(re.compile(r"\bhas-news\b"))  # Punkt am Reiter

    app.tab("decks")
    pg.click("#viewDecks")
    pg.locator(".deck-item").first.click()
    app.menu("#deckMenu", "#deleteDeck")
    expect(pg.locator(".deck-item")).to_have_count(1)
