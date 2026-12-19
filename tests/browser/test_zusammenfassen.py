"""Gleiche Karte in mehreren Sprachen: Liste „Nach Karte zusammenfassen“ und Besitz-Hinweis nach Scan/Preissuche."""
import re

from playwright.sync_api import expect

from app import card_api

REBORN = 83764718
MIRROR = 44095762


def eintrag(i, name, card_id, lang, qty, price, added, **extra):
    return {"id": f"e{i}", "name": name, "cardId": card_id, "language": lang, "quantity": qty, "price": price,
            "condition": "NM", "collectionId": "main", "added": added, **extra}


SAMMLUNG = [
    eintrag(1, "Wiedergeburt", REBORN, "DE", 1, 2.0, "2026-12-18T10:00:00Z"),   # neueste → steht oben
    eintrag(2, "Monster Reborn", REBORN, "EN", 2, 1.5, "2026-12-10T10:00:00Z"),
    eintrag(3, "Monster Reborn", REBORN, "EN", 1, 1.0, "2026-12-01T10:00:00Z", condition="LP"),
    eintrag(4, "Spiegelkraft", MIRROR, "DE", 1, 4.0, "2026-12-15T10:00:00Z"),   # teurer als jeder Einzeleintrag, billiger als die Gruppe
    eintrag(5, "Kuriboh", None, "DE", 1, None, "2026-12-12T10:00:00Z"),
]


def rows(pg):
    return pg.locator("#collectionList > li")


def test_liste_nach_karte_zusammenfassen(new_app):
    app = new_app().open({"ygo.collection": SAMMLUNG})
    pg = app.page
    app.tab("sammlung")
    expect(rows(pg)).to_have_count(5)            # ohne Schalter: jeder Eintrag einzeln

    pg.click("#filterToggle")
    pg.check("#groupCollection")
    expect(rows(pg)).to_have_count(3)            # Monster Reborn (3 Einträge), Spiegelkraft, Kuriboh
    gruppe = pg.locator("#collectionList > li.card-group")
    expect(gruppe).to_have_count(1)
    expect(gruppe.locator(":scope > .card-info strong")).to_have_text("Wiedergeburt")
    expect(gruppe.locator(":scope > .card-info")).to_contain_text("auch: Monster Reborn")
    expect(gruppe.locator(":scope > .card-info")).to_contain_text("3× Englisch · 1× Deutsch")
    expect(gruppe.locator(":scope > .card-value strong")).to_have_text("6,00\xa0€")
    expect(gruppe.locator(":scope > .card-value small")).to_have_text("4 Karten")
    knopf = gruppe.locator(":scope > .card-actions button[data-action=group]")
    expect(knopf).to_have_text("3 Einträge zeigen")
    expect(knopf).to_have_attribute("aria-expanded", "false")
    expect(gruppe.locator(".group-entries")).to_have_count(0)

    knopf.click()
    gruppe = pg.locator("#collectionList > li.card-group")
    expect(gruppe.locator(".group-entries > li")).to_have_count(3)
    knopf = gruppe.locator(":scope > .card-actions button[data-action=group]")
    expect(knopf).to_have_text("Einzeln zuklappen")
    expect(knopf).to_have_attribute("aria-expanded", "true")
    expect(knopf).to_be_focused()                # Fokus bleibt auf dem Knopf (Tastatur, Vorlesen)

    # Anzahl in der aufgeklappten Gruppe ändern: Gruppe bleibt offen, Summe stimmt
    gruppe.locator(".group-entries > li").filter(has_text="Light Played").locator("button[data-action=inc]").click()
    gruppe = pg.locator("#collectionList > li.card-group")
    expect(gruppe.locator(":scope > .card-value small")).to_have_text("5 Karten")
    expect(gruppe.locator(":scope > .card-value strong")).to_have_text("7,00\xa0€")
    expect(gruppe.locator(".group-entries > li")).to_have_count(3)

    # nach Wert: die Gruppe zählt mit ihrem Gesamtwert (7 € vor Spiegelkraft mit 4 €, obwohl jeder Einzeleintrag weniger wert ist)
    pg.select_option("#sortCollection", "value")
    expect(rows(pg).first).to_have_class("card-entry card-group")
    expect(rows(pg).nth(1)).to_contain_text("Spiegelkraft")

    gruppe.locator(":scope > .card-actions button[data-action=group]").click()
    expect(pg.locator(".group-entries")).to_have_count(0)

    # Der Schalter wird gemerkt …
    app.reload()
    app.tab("sammlung")
    expect(pg.locator("#groupCollection")).to_be_checked()
    expect(rows(pg)).to_have_count(3)
    # … und Gegenprobe: ausgeschaltet stehen wieder alle Einträge einzeln da
    pg.click("#filterToggle")
    pg.uncheck("#groupCollection")
    expect(rows(pg)).to_have_count(5)
    expect(pg.locator(".card-group")).to_have_count(0)


def test_sprachfilter_und_einzelne_gruppen(new_app):
    app = new_app().open({"ygo.collection": SAMMLUNG, "ygo.groupCollection": True})
    pg = app.page
    app.tab("sammlung")
    expect(rows(pg)).to_have_count(3)
    pg.click("#filterToggle")
    pg.select_option("#filterLanguage", "DE")
    # nur deutsche Einträge: jede Karte hat nur noch einen – keine Gruppenzeile, normale Einträge
    expect(rows(pg)).to_have_count(3)
    expect(pg.locator(".card-group")).to_have_count(0)
    expect(rows(pg).first).to_contain_text("Wiedergeburt")
    expect(rows(pg).first.locator("button[data-action=inc]")).to_have_count(1)


def card(cid, name):
    return {"id": cid, "name": name, "type": "Spell Card", "card_prices": [{"cardmarket_price": "1.00"}],
            "card_sets": [{"set_name": "LOB", "set_code": "LOB-EN118", "set_rarity": "Ultra Rare", "set_price": "0"}]}


def test_besitz_hinweis_nach_der_suche(new_app):
    sammlung = SAMMLUNG + [eintrag(6, "Monster Reborn", REBORN, "FR", 5, 1.0, "2026-12-18T11:00:00Z", collectionId="wishlist")]
    app = new_app(api=card_api([card(REBORN, "Monster Reborn"), card(40640057, "Kuriboh-Feld")])).open({"ygo.collection": sammlung})
    pg = app.page
    besitz = pg.locator("#priceResult .owned-info")
    app.tab("scan")
    pg.click("#sub-preis")
    pg.fill("#cardName", "Monster Reborn")
    pg.click("#priceButton")
    # Deutsch und Englisch, beide Zustände, ohne die 5 auf der Wunschliste
    expect(besitz).to_have_text("In deiner Sammlung: 4 Karten (3× EN, 1× DE)")

    # „Zur Sammlung“ oder jede andere Änderung: die Zahl stimmt sofort wieder
    app.js("saveCollection([...getCollection(), newEntry({ name: 'Monster Reborn', cardId: 83764718, language: 'IT', quantity: 1 })])")
    expect(besitz).to_have_text("In deiner Sammlung: 5 Karten (3× EN, 1× DE, 1× IT)")

    # Gegenprobe: eine Karte, die du nicht hast
    pg.fill("#cardName", "Kuriboh-Feld")
    pg.click("#priceButton")
    expect(besitz).to_have_text("Noch nicht in deiner Sammlung")


def test_nach_sprache_sortieren(new_app):
    """Sortierung „Sprache“: Deutsch, Englisch, … mit Zwischenüberschrift; zusammengefasst wird dann je Sprache."""
    sammlung = [*SAMMLUNG, eintrag(6, "Renaissance du Monstre", REBORN, "FR", 2, 1.0, "2026-12-05T10:00:00Z")]
    app = new_app().open({"ygo.collection": sammlung})
    pg = app.page
    app.tab("sammlung")
    pg.click("#filterToggle")
    pg.select_option("#sortCollection", "language")
    headings = pg.locator("#collectionList > li.collection-heading")
    expect(headings).to_have_text(["Deutsch · 3 Karten", "Englisch · 3 Karten", "Französisch · 2 Karten"])
    expect(pg.locator("#collectionList > li")).to_have_text([
        "Deutsch · 3 Karten", re.compile("Kuriboh"), re.compile("Spiegelkraft"), re.compile("Wiedergeburt"),
        "Englisch · 3 Karten", re.compile("Monster Reborn"), re.compile("Monster Reborn"),
        "Französisch · 2 Karten", re.compile("Renaissance du Monstre"),
    ])

    pg.check("#groupCollection")  # je Sprache zusammengefasst: die zwei englischen Einträge werden eine Zeile
    expect(headings).to_have_count(3)
    gruppe = pg.locator("#collectionList > li.card-group")
    expect(gruppe).to_have_count(1)
    expect(gruppe.locator(":scope > .card-info strong")).to_have_text("Monster Reborn")
    expect(gruppe.locator(":scope > .card-info")).to_contain_text("3× Englisch")
    expect(gruppe.locator(":scope > .card-info")).not_to_contain_text("Deutsch")
    expect(pg.locator("#collectionList > li")).to_have_count(8)

    pg.select_option("#sortCollection", "name")  # andere Sortierung: wieder über alle Sprachen, ohne Überschriften
    expect(headings).to_have_count(0)
    expect(pg.locator("#collectionList > li.card-group").first.locator(":scope > .card-info")).to_contain_text(
        "3× Englisch · 2× Französisch · 1× Deutsch")


def test_sprach_ueberschrift_nicht_doppelt_beim_nachladen(new_app):
    viele = [eintrag(i, f"Karte {i:03d}", 1000 + i, "DE", 1, 1.0, "2026-12-01T10:00:00Z") for i in range(61)]
    viele.append(eintrag(99, "Zz Englisch", 5000, "EN", 1, 1.0, "2026-12-01T10:00:00Z"))
    app = new_app(init="delete window.IntersectionObserver").open({"ygo.collection": viele})
    pg = app.page
    app.tab("sammlung")
    pg.click("#filterToggle")
    pg.select_option("#sortCollection", "language")
    headings = pg.locator("#collectionList > li.collection-heading")
    expect(headings).to_have_text(["Deutsch · 61 Karten"])
    pg.click("#collectionList .load-more button")
    expect(headings).to_have_text(["Deutsch · 61 Karten", "Englisch · 1 Karte"])
