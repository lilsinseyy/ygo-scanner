"""Sammlung sortieren nach „Stufe / Rang / Link“, „Kartenart“ und Set-Code – mit Zwischenüberschriften.

Kartenart und Stufe kommen aus der Kartendatenbank (data/card-index.json, Felder „frames“ und „meta“);
hier nachgestellt. Stufe, Rang (Xyz) und Link-Wert stehen getrennt (Wunsch: nicht mischen).
"""
import json
import re

from playwright.sync_api import expect

FP_VERSION = 2  # wie in data/card-index.json – sonst lädt die App den Index nicht
FRAMES = ["normal", "effect", "xyz", "link", "spell", "trap", "effect_pendulum", "token", "fusion", "synchro", "ritual"]
# Karten-ID → [Nummer in FRAMES, Stufe/Rang/Link-Wert]
META = {
    "1": [0, 4],     # Normales Monster, Stufe 4
    "2": [1, 4],     # Effektmonster, Stufe 4
    "3": [1, 7],     # Effektmonster, Stufe 7
    "4": [2, 4],     # Xyz, Rang 4 – darf nicht zu Stufe 4
    "5": [3, 2],     # Link-2
    "6": [4, -1],    # Zauber
    "7": [5, -1],    # Falle
    "8": [6, 5],     # Pendel-Effektmonster, Stufe 5
    "9": [7, 1],     # Spielmarke
    "10": [8, 8],    # Fusion, Stufe 8
    "11": [9, 6],    # Synchro, Stufe 6
    "12": [10, 1],   # Ritual, Stufe 1
}
NAMES = {"1": "Plain Dragon", "2": "Effect Elf", "3": "Big Effect", "4": "Xyz Knight", "5": "Link Spider",
         "6": "Pot of Test", "7": "Mirror Test", "8": "Pendulum Mage", "9": "Sheep Token", "10": "Fusion Beast",
         "11": "Synchro Hawk", "12": "Ritual Lord"}
INDEX = {"fpVersion": FP_VERSION, "generated": "2026-12-19T00:00:00Z", "count": 0, "imgs": [], "ids": [],
         "names": NAMES, "frames": FRAMES, "meta": META, "phash": "", "color": ""}


def eintrag(i, name, card_id, qty=1, code="", lang="DE"):
    return {"id": f"e{i}", "name": name, "cardId": card_id, "language": lang, "quantity": qty, "price": 1.0,
            "code": code, "condition": "NM", "collectionId": "main", "added": f"2026-12-{1 + i % 28:02d}T10:00:00Z"}


SAMMLUNG = [
    eintrag(1, "Schlichter Drache", 1, qty=2),
    eintrag(2, "Effektelfe", 2),
    eintrag(3, "Großer Effekt", 3),
    eintrag(4, "Xyz-Ritter", 4, qty=3),
    eintrag(5, "Link-Spinne", 5),
    eintrag(6, "Topf des Tests", 6),
    eintrag(7, "Spiegeltest", 7),
    eintrag(8, "Pendelmagier", 8),
    eintrag(9, "Schaf-Spielmarke", 9),
    eintrag(10, "Fusionsbestie", 10),
    eintrag(11, "Synchro-Falke", 11),
    eintrag(12, "Ritualfürst", 12),
    eintrag(13, "Unbekannte Karte", 999),            # ID nicht in der Datenbank
    eintrag(14, "Big Effect", None, lang="EN"),       # ohne ID: über den englischen Namen gefunden → Stufe 7
]


def with_index(new_app, index=INDEX, **options):
    app = new_app(**options)
    # neuer als die allgemeine 404-Regel aus conftest.py – Playwright fragt die zuletzt eingetragene zuerst
    app.context.route("**/data/card-index.json", lambda r: r.fulfill(status=200, content_type="application/json",
                                                                      body=json.dumps(index)))
    return app


def sortiere(app, sort):
    pg = app.page
    app.tab("sammlung")
    pg.click("#filterToggle")
    pg.select_option("#sortCollection", sort)
    return pg


def listing(pg):
    return pg.locator("#collectionList > li")


def headings(pg):
    return pg.locator("#collectionList > li.collection-heading")


def test_nach_stufe_rang_link(new_app):
    app = with_index(new_app).open({"ygo.collection": SAMMLUNG})
    pg = sortiere(app, "level")
    expect(listing(pg)).to_have_text([
        "Stufe 1 · 1 Karte", re.compile("Ritualfürst"),
        "Stufe 4 · 3 Karten", re.compile("Effektelfe"), re.compile("Schlichter Drache"),
        "Stufe 5 · 1 Karte", re.compile("Pendelmagier"),
        "Stufe 6 · 1 Karte", re.compile("Synchro-Falke"),
        "Stufe 7 · 2 Karten", re.compile("Big Effect"), re.compile("Großer Effekt"),
        "Stufe 8 · 1 Karte", re.compile("Fusionsbestie"),
        "Rang 4 · 3 Karten", re.compile("Xyz-Ritter"),          # getrennt von Stufe 4
        "Link 2 · 1 Karte", re.compile("Link-Spinne"),
        "Zauber · 1 Karte", re.compile("Topf des Tests"),
        "Fallen · 1 Karte", re.compile("Spiegeltest"),
        "Sonstige · 1 Karte", re.compile("Schaf-Spielmarke"),
        "Ohne Angabe · 1 Karte", re.compile("Unbekannte Karte"),
    ])


def test_nach_kartenart(new_app):
    app = with_index(new_app).open({"ygo.collection": SAMMLUNG})
    pg = sortiere(app, "type")
    expect(headings(pg)).to_have_text([
        "Normale Monster · 2 Karten", "Effektmonster · 3 Karten", "Ritualmonster · 1 Karte",
        "Fusionsmonster · 1 Karte", "Synchromonster · 1 Karte", "Xyz-Monster · 3 Karten", "Linkmonster · 1 Karte",
        "Pendelmonster · 1 Karte", "Zauberkarten · 1 Karte", "Fallenkarten · 1 Karte", "Sonstige · 1 Karte",
        "Ohne Angabe · 1 Karte",
    ])
    # innerhalb einer Kartenart nach Name
    effekt = listing(pg).filter(has_text=re.compile("Effektelfe|Großer Effekt|Big Effect"))
    expect(effekt).to_have_text([re.compile("Big Effect"), re.compile("Effektelfe"), re.compile("Großer Effekt")])

    pg.select_option("#sortCollection", "name")  # andere Sortierung: keine Überschriften
    expect(headings(pg)).to_have_count(0)


def test_auf_englisch(new_app):
    app = with_index(new_app, locale="en-US").open({"ygo.collection": SAMMLUNG})
    pg = sortiere(app, "level")
    expect(headings(pg).nth(1)).to_have_text("Level 4 · 3 cards")
    expect(headings(pg).nth(6)).to_have_text("Rank 4 · 3 cards")
    expect(pg.locator("#sortCollection option[value=level]")).to_have_text("Level / Rank / Link")


def test_nach_set_mit_ueberschriften(new_app):
    sammlung = [
        eintrag(1, "Blauäugiger w. Drache", 1, code="SDK-DE001"),
        eintrag(2, "Blauäugiger w. Drache", 1, qty=2, code="LOB-DE001"),
        eintrag(3, "Dunkler Magier", 2, code="LOB-DE005"),
        eintrag(4, "Ohne Code", 3),
    ]
    app = with_index(new_app).open({"ygo.collection": sammlung})
    pg = sortiere(app, "set")
    expect(listing(pg)).to_have_text([
        "LOB · 3 Karten", re.compile("Blauäugiger"), re.compile("Dunkler Magier"),
        "SDK · 1 Karte", re.compile("Blauäugiger"),
        "Ohne Set-Code · 1 Karte", re.compile("Ohne Code"),
    ])
    pg.check("#groupCollection")  # zusammengefasst: je Set getrennt, damit Zeile und Überschrift dasselbe zählen
    expect(headings(pg)).to_have_count(3)
    expect(listing(pg)).to_have_count(7)


def test_zusammenfassen_ueber_sprachen_bei_stufe(new_app):
    """Bei Stufe/Kartenart fasst „Nach Karte zusammenfassen“ wie bisher über alle Sprachen zusammen."""
    sammlung = [eintrag(1, "Großer Effekt", 3, lang="DE"), eintrag(2, "Big Effect", 3, qty=2, lang="EN")]
    app = with_index(new_app).open({"ygo.collection": sammlung, "ygo.groupCollection": True})
    pg = sortiere(app, "level")
    expect(listing(pg)).to_have_count(2)
    expect(headings(pg)).to_have_text(["Stufe 7 · 3 Karten"])
    expect(pg.locator("#collectionList > li.card-group > .card-info")).to_contain_text("2× Englisch · 1× Deutsch")


def test_ueberschrift_nicht_doppelt_beim_nachladen(new_app):
    viele = [eintrag(i, f"Karte {i:03d}", 2) for i in range(70)] + [eintrag(99, "Zz Xyz", 4)]
    app = with_index(new_app, init="delete window.IntersectionObserver").open({"ygo.collection": viele})
    pg = sortiere(app, "level")
    expect(headings(pg)).to_have_text(["Stufe 4 · 70 Karten"])
    pg.click("#collectionList [data-action=more]")
    expect(headings(pg)).to_have_text(["Stufe 4 · 70 Karten", "Rang 4 · 1 Karte"])
    expect(listing(pg)).to_have_count(73)


def test_ohne_kartendatenbank(new_app):
    """Datenbank nicht erreichbar (offline beim allerersten Start): alles unter „Ohne Angabe“, kein Fehler."""
    app = new_app().open({"ygo.collection": SAMMLUNG[:3]})
    pg = sortiere(app, "type")
    expect(headings(pg)).to_have_text(["Ohne Angabe · 4 Karten"])


def test_alter_index_ohne_kartenarten(new_app):
    """Index aus der Zeit vor v2.48 (ohne „frames“/„meta“): ebenfalls „Ohne Angabe“ statt Absturz."""
    alt = {k: v for k, v in INDEX.items() if k not in ("frames", "meta")}
    app = with_index(new_app, index=alt).open({"ygo.collection": SAMMLUNG[:2]})
    pg = sortiere(app, "level")
    expect(headings(pg)).to_have_text(["Ohne Angabe · 3 Karten"])
