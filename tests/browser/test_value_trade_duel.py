"""Sammlungswert mit Verlauf, Gewinner/Verlierer, Preisalarm; Kartentext DE/EN im Preis-Tab;
Tausch-Rechner; Duell-Helfer (Lebenspunkte, Würfel, Münze, Starthand)."""
import datetime
import re

import pytest
from playwright.sync_api import expect

from app import json_route, query


def card(i, name, price):
    return {"id": i, "name": name, "desc": "Effekt-Text DE", "type": "Effect Monster", "frameType": "effect",
            "card_prices": [{"cardmarket_price": price}], "card_sets": []}


CARDS = [card(1, "Dunkler Magier", "5.00"), card(2, "Blauäugiger w. Drache", "12.00"), card(3, "Topf der Gier", "0.80")]


def api(route):
    """Wie die Datenbank: ohne language-Parameter kommt die englische Fassung."""
    ep, q = query(route)
    if ep == "checkDBVer.php":
        return json_route(route, [{"last_update": "2026-11-28"}])
    if q.get("banlist"):
        return json_route(route, {"data": []})
    if "id" in q:
        found = [dict(c) for c in CARDS if str(c["id"]) == q["id"]]
        if found and "language" not in q:
            found[0].update(desc="Effect text EN", name=found[0]["name"] + " (EN)")
        return json_route(route, {"data": found})
    found = [c for c in CARDS if q.get("fname", "").lower() in c["name"].lower()]
    return json_route(route, {"data": found}) if found else json_route(route, {}, status=400)


def day(n):
    return (datetime.date.today() - datetime.timedelta(days=n)).isoformat()


STORAGE = {
    "ygo.collection": [
        {"id": "a", "name": "Dunkler Magier", "cardId": 1, "quantity": 2, "price": 5, "language": "DE"},
        {"id": "b", "name": "Blauäugiger w. Drache", "cardId": 2, "quantity": 1, "price": 12, "language": "DE"},
        {"id": "w", "name": "Topf der Gier", "cardId": 3, "quantity": 1, "price": 1.2, "language": "DE", "collectionId": "wishlist", "target": 1.0}],
    "ygo.priceHistory": {"id:1": [[day(10), 4.0]], "id:2": [[day(9), 15.0]]},
    "ygo.valueHistory": [[day(40), 20, 3], [day(8), 23, 3]],
}


@pytest.fixture
def app(new_app):
    return new_app(api=api).open(STORAGE)


def test_wert_verlauf_und_preisalarm(app):
    pg = app.page
    # Preisalarm wird kurz nach dem Start geprüft
    expect(pg.locator("#toastText")).to_have_text("Topf der Gier jetzt 0,80\xa0€ (Ziel 1,00\xa0€)", timeout=10_000)
    app.tab("sammlung")
    pg.click("#viewValue")
    summary = pg.locator("#valueSummary")
    for text in ["22,00\xa0€", "Wert aller Sammlungen (ohne Wunschliste)", "▼ 1,00\xa0€ seit einer Woche", "▲ 2,00\xa0€ seit einem Monat"]:
        expect(summary).to_contain_text(text)
    expect(pg.locator("#valueChart svg")).to_have_count(1)

    pg.click("#viewList")
    app.menu("#collectionMenu", "#updatePrices")
    expect(pg.locator("#collectionStatus")).to_contain_text("aktualisiert")
    pg.click("#viewValue")
    expect(pg.locator("#winners")).to_contain_text(re.compile(r"Dunkler Magier\s*4,00\xa0€ → 5,00\xa0€ · 2×\s*\+2,00\xa0€"))
    expect(pg.locator("#losers")).to_contain_text(re.compile(r"Blauäugiger w\. Drache\s*15,00\xa0€ → 12,00\xa0€\s*−3,00\xa0€"))
    expect(pg.locator("#alarmList")).to_contain_text(re.compile(r"Topf der Gier\s*Ziel ≤ 1,00\xa0€\s*0,80\xa0€"))

    # Wunschpreis im Dialog ändern
    pg.select_option("#collectionSelect", "wishlist")
    pg.click("#viewList")
    app.entry_action(pg.locator(".card-entry").first, "edit")
    expect(pg.locator("#fTarget")).to_be_visible()
    expect(pg.locator("#fTarget")).to_have_value("1.00")
    pg.fill("#fTarget", "0.5")
    pg.click("#saveCard")
    app.wait("getCollection().find(e => e.id === 'w').target === 0.5")


def test_preisverlauf_und_kartentext(app):
    pg = app.page
    app.tab("scan")
    pg.click("#sub-preis")
    pg.fill("#cardName", "Dunkler Magier")
    pg.press("#cardName", "Enter")
    expect(pg.locator("#priceResult .price-history small")).to_have_text(re.compile(r"Dein Preisverlauf seit \d+\.\d+\.\d{4}: \+25 %"))
    pg.click("#priceResult .card-text summary")
    expect(pg.locator("#priceResult .card-desc")).to_have_text("Effekt-Text DE")
    pg.click("#priceResult [data-text-lang]")
    expect(pg.locator("#priceResult .card-desc")).to_have_text("Effect text EN")
    expect(pg.locator("#priceResult .card-text summary")).to_have_text("Kartentext (Englisch) – Dunkler Magier (EN)")


def test_tausch(app):
    pg = app.page
    app.tab("handel")
    pg.click("#viewTrade")
    for _ in range(2):  # zweimal dieselbe Karte → Anzahl 2
        pg.fill("#tradeOwnedSearch", "magier")
        expect(pg.locator("#tradeOwnedResults [data-owned]")).to_have_count(1)  # Wunschliste zählt nicht
        pg.click('#tradeOwnedResults [data-owned="a"]')
        expect(pg.locator("#tradeOwnedSearch")).to_have_value("")
        expect(pg.locator("#tradeOwnedResults li")).to_have_count(0)
    pg.fill("#tradeGetSearch", "Topf")
    pg.click("#tradeGetSearchBtn")
    pg.click("#tradeGetResults [data-pick]")
    # dazu die zuletzt gescannte Karte
    app.js("session.lastLookup = { name: 'Dunkler Magier', cardId: 1, code: '', rarity: '', language: 'DE', price: 5, priceKind: '', edition: 'unlimited' }")
    pg.click("#tradeGetScan")
    expect(pg.locator("#tradeGiveTotal")).to_have_text("10,00\xa0€")
    expect(pg.locator("#tradeGetTotal")).to_have_text("5,80\xa0€")
    expect(pg.locator("#tradeVerdict")).to_contain_text("Du gibst 4,20\xa0€ mehr")
    expect(pg.locator("#tradeVerdict")).to_contain_text("42 % Unterschied – zu deinem Nachteil.")
    pg.click('[data-trade="inc"][data-side="give"]')
    assert app.js("getTrade().give[0].qty") == 2, "mehr als vorhanden geht nicht"

    # Tausch ausführen: 2 Magier weg, Topf (Wunschliste erfüllt) und 1 Magier dazu
    pg.click("#tradeDone")
    app.wait("getCollection().some(e => e.name === 'Topf der Gier' && e.collectionId === 'main')")
    assert app.js("getCollection().map(e => [e.name, e.collectionId, e.quantity])") == [
        ["Dunkler Magier", "main", 1], ["Topf der Gier", "main", 1], ["Blauäugiger w. Drache", "main", 1]]



def test_tausch_karte_aus_grosser_sammlung(new_app):
    """Statt einer Auswahlliste mit einer Zeile je Karte (bei 7000 Karten sehr träge): Suche nach Name oder Set-Code."""
    cards = [{"id": f"d{i}", "name": f"Drache {i:02d}", "code": f"LOB-DE{i:03d}", "quantity": 1, "price": i} for i in range(1, 26)]
    app = new_app(api=api).open({"ygo.collection": cards})
    pg = app.page
    app.tab("handel")
    pg.click("#viewTrade")
    pg.fill("#tradeOwnedSearch", "drache")
    expect(pg.locator("#tradeOwnedResults [data-owned]")).to_have_count(20)
    expect(pg.locator("#tradeOwnedResults li.empty")).to_have_text("5 weitere – Suche genauer eingeben")
    expect(pg.locator("#tradeOwnedResults [data-owned]").first).to_contain_text("Drache 01 (LOB-DE001)")
    pg.fill("#tradeOwnedSearch", "de007")  # Set-Code, Groß-/Kleinschreibung egal
    expect(pg.locator("#tradeOwnedResults [data-owned]")).to_have_count(1)
    expect(pg.locator("#tradeOwnedResults [data-owned]")).to_contain_text("1× · 7,00")
    pg.fill("#tradeOwnedSearch", "xyz")
    expect(pg.locator("#tradeOwnedResults")).to_have_text("Nichts gefunden.")
    biggest = app.js("Math.max(0, ...[...document.querySelectorAll('#panel-handel select')].map((s) => s.options.length))")
    assert biggest < len(cards), "keine Auswahlliste mit einer Zeile je Karte mehr"


def test_tausch_leere_sammlung(new_app):
    app = new_app(api=api).open()
    app.tab("handel")
    app.page.click("#viewTrade")
    expect(app.page.locator("#tradeOwnedSearch")).to_be_disabled()
    expect(app.page.locator("#tradeOwnedSearch")).to_have_attribute("placeholder", "Sammlung ist leer")

def test_duell_helfer(app):
    pg = app.page
    app.tab("spielen")
    pg.click("#viewDuel")
    pg.click('[data-lp="-1000"][data-player="0"]')
    pg.fill("#lpAmount", "2400")
    pg.click('[data-lp="custom"][data-sign="-1"][data-player="1"]')
    pg.click('[data-lp="half"][data-player="0"]')
    expect(pg.locator("#lp1")).to_have_text("3500")
    expect(pg.locator("#lp2")).to_have_text("5600")
    expect(pg.locator("#duelLog")).to_have_text("S1: 7000 − 3500 = 3500 · S2: 8000 − 2400 = 5600 · S1: 8000 − 1000 = 7000")
    pg.click("#duelDie")
    expect(pg.locator("#duelRandom")).to_have_text(re.compile(r"^[1-6]$"))
    pg.click("#duelCoin")
    expect(pg.locator("#duelRandom")).to_have_text(re.compile(r"^(Kopf|Zahl)$"))

    # Starthand aus einem Deck: 5 Karten, +1 gezogen
    app.js("save('ygo.decks', [{ id: 'd1', name: 'Test', main: [{ id: 1, name: 'Dunkler Magier', qty: 3 }, { id: 3, name: 'Topf der Gier', qty: 2 }, { id: 2, name: 'Drache', qty: 3 }], extra: [], side: [] }])")
    pg.click("#viewGame")
    pg.click("#viewDuel")
    pg.select_option("#handDeck", "d1")
    pg.click("#handNew")
    pg.click("#handMore")
    expect(pg.locator("#handCards li")).to_have_count(6)
    expect(pg.locator("#handInfo")).to_have_text("6 auf der Hand · 2 im Deck")
