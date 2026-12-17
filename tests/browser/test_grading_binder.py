"""Grading-Check (Zentrierung messen, Linie ziehen, Einschätzung speichern) und Sammelordner,
Fortschritt je Set/Archetyp, fehlende Karten auf die Wunschliste, Backup mit Fotos."""
import json
import re

from playwright.sync_api import expect

from app import card_api

LOB_NAME = "Legend of Blue Eyes White Dragon"
LOB = [{"id": 1000 + i, "name": f"Karte {i}", "archetype": "Blue-Eyes" if i < 3 else None, "card_prices": [{"cardmarket_price": "1.50"}],
        "card_sets": [{"set_name": LOB_NAME, "set_code": f"LOB-EN{i:03d}", "set_rarity": "Common"}]} for i in range(1, 6)]
SETS = [{"set_name": LOB_NAME, "set_code": "LOB", "num_of_cards": 5, "tcg_date": "2002-03-08"}]
STORAGE = {"ygo.collection": [
    {"id": "a", "name": "Karte 1", "code": "LOB-DE001", "cardId": 1001, "quantity": 2, "price": 1},
    {"id": "b", "name": "Karte 2", "code": "LOB-DE002", "cardId": 1002, "quantity": 1, "price": 1},
    {"id": "c", "name": "Dunkler Magier", "quantity": 1}]}
# Karte 600×870 auf dunklem Grund, Bildrahmen links 30 px, rechts 60 px (→ 66/34)
CARD = """(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 1070; const g = c.getContext('2d');
  g.fillStyle = '#111'; g.fillRect(0, 0, 800, 1070); g.fillStyle = '#d9b45a'; g.fillRect(100, 100, 600, 870);
  g.fillStyle = '#3060a0'; g.fillRect(130, 140, 510, 770); session.lastScanFull = c.toDataURL('image/jpeg', 0.95); })()"""


def archetype(ep, q):
    # 2 eigene Blue-Eyes + 7 weitere = 9
    return {"data": [c for c in LOB if c["archetype"]] + [{"id": 9}] * 7} if q.get("archetype") else None


def test_grading_check(new_app):
    app = new_app(api=card_api(LOB, SETS, extra=archetype)).open(STORAGE)
    pg = app.page
    result = pg.locator("#gradingResult")
    estimate = pg.locator("#gradingEstimate")
    app.js(CARD)
    app.tab("scan")
    pg.click("#sub-echtheit")
    pg.click("#viewGrading")
    expect(result).to_contain_text("Vorderseite: Links/Rechts 66/34 · Oben/Unten 60/40 (PSA 10 braucht ≤ 55/45)")
    expect(result).to_contain_text("Rückseite: noch nicht gemessen")
    expect(estimate).to_contain_text("Einschätzung: höchstens PSA 7")
    expect(estimate).to_contain_text("Zentrierung vorne: max. 7")
    expect(estimate).to_contain_text("Tipp: Miss auch die Rückseite")
    lines = app.js("Object.fromEntries(Object.entries(grading.sides.front.lines).map(([k, v]) => [k, Math.round(v * 1000) / 1000]))")
    assert lines == {"oL": 0.037, "oR": 0.963, "oT": 0.026, "oB": 0.974, "iL": 0.084, "iR": 0.871, "iT": 0.07, "iB": 0.908}
    expect(pg.locator("#cornerZoom canvas")).to_have_count(4)

    # Linie verschieben → neue Werte
    box = pg.locator('[data-line="iR"]').bounding_box()
    pg.mouse.move(box["x"] + 14, box["y"] + 100)
    pg.mouse.down()
    pg.mouse.move(box["x"] + 34, box["y"] + 100, steps=4)
    pg.mouse.up()
    expect(result).to_contain_text("Vorderseite: Links/Rechts 61/39 · Oben/Unten 60/40")
    pg.select_option('select[data-cond="corners"]', "light")
    expect(estimate).to_contain_text("Einschätzung: höchstens PSA 8")

    app.js("session.lastLookup = { name: 'Karte 1', cardId: 1001 }")
    pg.click("#gradingSave")
    expect(pg.locator("#toastText")).to_have_text("Grading-Einschätzung bei „Karte 1“ gespeichert (max. PSA 8).")
    saved = app.js("getCollection().find(e => e.id === 'a').grading")
    assert {k: saved[k] for k in ["lr", "tb", "backLr", "backTb", "ceiling"]} == {"lr": 61, "tb": 60, "backLr": None, "backTb": None, "ceiling": 8}
    app.tab("sammlung")
    expect(pg.locator("#collectionList .auth-badge")).to_have_text(["Grading: max. PSA 8 · 61/39"])


def test_ordner_fortschritt_wunschliste_backup(new_app):
    app = new_app(api=card_api(LOB, SETS, extra=archetype), accept_downloads=True).open(STORAGE)
    pg = app.page
    toast = pg.locator("#toastText")
    app.js("PhotoDB.set('a', 'data:image/jpeg;base64,/9j/4AAQ')")
    app.tab("sammlung")
    pg.click("#viewBinder")
    # nur der Ordner selbst – „Alle Belohnungen“ zeigt Hüllen ebenfalls als Taschen
    expect(pg.locator("#binderGrid .pocket")).to_have_count(9)  # eine Seite: 3 Karten + 6 leere Taschen
    expect(pg.locator("#binderGrid .pocket img")).to_have_count(1)
    expect(pg.locator("#binderGrid .pocket.empty")).to_have_count(6)
    expect(pg.locator("#binderPageLabel")).to_have_text("Seite 1 / 1")

    pg.click("#viewProgress")
    expect(pg.locator(".badge.done").filter(has_text="Erste Karte")).to_have_count(1)
    expect(pg.locator("#setProgress")).to_contain_text(re.compile(r"LOB\s*Legend of Blue Eyes White Dragon\s*2/5"))
    expect(pg.locator("#archetypeProgress")).to_contain_text(re.compile(r"Blue-Eyes\s*2/9"))
    pg.click('[data-set="LOB"]')
    pg.click('[data-set-mode="missing"]')
    missing = pg.locator("#missingBox")
    expect(missing).to_contain_text("3 fehlen · ca. 4,50\xa0€")
    for code in ["LOB-EN003", "LOB-EN004", "LOB-EN005"]:
        expect(missing).to_contain_text(code)
    pg.click('[data-wish="003"]')
    expect(toast).to_have_text("★ 1 Karte auf die Wunschliste gesetzt")
    pg.click("[data-wish-all]")
    expect(toast).to_have_text("★ 2 Karten auf die Wunschliste gesetzt")
    assert app.js("getCollection().filter(e => e.collectionId === 'wishlist').map(e => e.code)") == ["LOB-EN005", "LOB-EN004", "LOB-EN003"]

    # Backup enthält die Fotos
    with pg.expect_download() as download:
        app.js("backupNow()")
    assert list(json.load(open(download.value.path(), encoding="utf-8")).get("photos", {})) == ["a"]

    # Karte löschen entfernt auch ihr Foto
    pg.click("#viewList")
    app.entry_action(pg.locator(".card-entry").filter(has=pg.locator('[data-id="a"]')), "delete")
    app.wait("PhotoDB.get('a').then(p => p == null)")
