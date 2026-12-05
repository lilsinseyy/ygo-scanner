"""Sammler-Level: Kennzahlen, Punkte und Kurve, Anzeige mit Rang und Aufschlüsselung,
Rang-Aufstieg mit Meldung, Sammler-Orden in Stufen, neue Ränge und Titel."""
from playwright.sync_api import expect

from app import SMALL_PHONE

STORAGE = {
    "ygo.collection": [
        {"id": "a", "name": "Blauäugiger w. Drache", "cardId": 89631139, "code": "LOB-DE001", "edition": "first", "quantity": 100, "price": 10, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "b", "name": "Ghost-Karte", "cardId": 1, "code": "MAMS-EN001", "rarity": "Ghost Rare", "language": "EN", "quantity": 20, "price": 1, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "s", "name": "Display", "kind": "sealed", "quantity": 1, "price": 50, "added": "2026-11-01T10:00:00.000Z"},
    ],
    "ygo.collectorLevel": 4,  # zuletzt gesehen: Level 4 → gleich gibt es einen Aufstieg
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
}


def test_sammler_level(new_app):
    app = new_app(viewport=SMALL_PHONE).open(STORAGE)
    pg = app.page
    st = app.js("collectorStats()")
    assert [st[k] for k in ["cards", "distinct", "value", "setsStarted", "firstEd", "prestige", "sealed"]] == [120, 2, 1070, 2, 100, 20, 1]
    assert app.js("(({ total, level, from, to }) => [total, level, from, to])(collectorProgress())") == [3608, 10, 3240, 4000]
    assert app.js("[xpForLevel(1), xpForLevel(10), xpForLevel(50), xpForLevel(100), levelForXp(3999), levelForXp(4000)]") == [0, 3240, 96040, 392040, 10, 11]

    app.tab("sammlung")
    pg.click("#viewProgress")
    expect(pg.locator("#collectorLevel")).to_have_text("Sammler-Level 10")
    expect(pg.locator("#collectorRank")).to_have_text("Ordnerhüter")
    expect(pg.locator("#collectorXp")).to_have_text("3.608 / 4.000 Sammelpunkte bis Level 11")
    expect(pg.locator("#collectorNext")).to_have_text("Nächster Rang: 🗺️ Setjäger ab Level 15")
    expect(pg.locator("#collectorMedal svg")).to_have_count(1)
    expect(pg.locator("#collectorParts li")).to_have_text([
        "1.070 × je Euro Sammlungswert+2.140", "20 × je Ghost-, Starlight- oder Quarter-Century-Karte+1.000",
        "100 × je Erstauflage+300", "120 × je Karte+120", "2 × je begonnenes Set+40", "2 × je verschiedene Karte+8"])
    expect(pg.locator("#collectorRanks .badge.done .medal-name")).to_have_text(["Kartenneuling", "Sammler", "Ordnerhüter"])

    # Rang-Aufstieg (vorher Level 4) – gemeldet nach den anderen Meldungen
    app.js("saveCollection(getCollection())")
    expect(pg.locator("#toastText")).to_have_text("Neuer Sammler-Rang: 📒 Ordnerhüter (Level 10)", timeout=10_000)
    assert app.js("load('ygo.collectorLevel')") == 10

    # Sammler-Orden in Stufen: erreichte + die nächste offene
    assert app.js("collectorMedals().filter(m => m.key.startsWith('col:cards')).map(m => [m.label, m.done, m.need])") == [
        ["Erste Karte", True, "Erste Karte"], ["100 Karten", True, "100 Karten"], ["500 Karten", False, "120 von 500"]]
    assert app.js("[...document.querySelectorAll('#badges .medal-group-title')].map(h => h.textContent.split(' · ')[0])") == ["Sammlung", "Kartenspiel"]
    assert app.js("[0, 4, 9].map(t => { const d = tierDesign('round', 'blue', 'royal', t, 10); return d.metal + '/' + d.shape })") == [
        "bronze/round", "gold/round", "obsidian/laurel"]

    # Spielränge und Sammler-Titel
    assert app.js("RANKS.slice(-4).map(r => r.name + ' ' + r.xp)") == [
        "Himmelsdrache 15000", "Duellgott 22000", "Millenniums-Hüter 32000", "Ewiger Pharao 50000"]
    assert app.js("TITLES.filter(t => ['archivist', 'ghost', 'cardgod'].includes(t.id)).map(t => [t.id, t.ok(getProfile())])") == [
        ["archivist", False], ["ghost", True], ["cardgod", False]]
    assert app.js("Boolean(MEDAL_DESIGNS['t:archivist'] && MEDAL_DESIGNS['t:cardgod'] && RANK_DESIGNS.length >= RANKS.length)")
    assert app.js("collectorBox.scrollWidth <= collectorBox.clientWidth + 1"), "nichts ragt seitlich heraus"
