"""Soundeffekte: Klänge werden erzeugt (hörbar, nicht übersteuert, passende Länge),
an den richtigen Stellen ausgelöst und lassen sich abschalten."""
from playwright.sync_api import expect


def test_soundeffekte(new_app):
    entries = [{"id": f"c{i}", "name": f"Karte {i}", "quantity": 1, "added": "2026-12-01T10:00:00.000Z"} for i in range(12)]
    app = new_app().open({"ygo.collection": entries})
    pg = app.page
    for name, (low, high) in {"scan": (250, 450), "sort": (150, 300)}.items():
        r = app.js(f"Sounds.render('{name}')")
        assert 0.05 <= r["peak"] <= 1.0, f"{name}: hörbar, aber nicht übersteuert"
        assert low <= r["ms"] <= high, name

    pg.mouse.click(5, 5)  # erste Berührung schaltet Audio frei
    app.js("Events.emit('scan:recognized', { name: 'Kuriboh' }); Events.emit('card:added', { entry: {}, qty: 1 })")
    app.tab("sammlung")
    pg.click("#viewBinder")
    pg.click("#binderNext")  # Umblättern: absichtlich ohne Ton
    pg.wait_for_timeout(900)  # Blätter-Animation abwarten – es darf danach nichts mehr kommen
    assert app.js("Sounds.played") == ["scan", "sort"]

    app.tab("einstellungen")
    expect(pg.locator("#soundPreview button")).to_have_count(2)
    pg.click("#soundPreview [data-sound='sort']")
    app.wait("Sounds.played.length === 3")
    assert app.js("Sounds.played.at(-1)") == "sort"
    pg.select_option("#soundVolume", "leise")
    assert app.js("load('ygo.soundVolume')") == "leise"
    assert app.js("Sounds.played.at(-1)") == "scan"  # neue Lautstärke zum Anhören

    pg.click("#soundToggle")
    assert app.js("load('ygo.sound')") is False
    app.js("Events.emit('scan:recognized', { name: 'X' })")
    assert app.js("Sounds.played.length") == 4, "abgeschaltet = still"
