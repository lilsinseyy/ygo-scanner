"""Preisalarm im Hintergrund (Android-App, Plugin nachgebildet): Schalter nur in der App,
Erlaubnis abgelehnt/erteilt, Alarme ans Handy, „schon erreicht“ wird mitgegeben, Status, Test."""
from playwright.sync_api import expect

from app import SMALL_PHONE

NATIVE = """
window.__calls = [];
window.__grant = sessionStorage.getItem('__grant') === '1';
window.Capacitor = { isNativePlatform: () => true, Plugins: {
  Filesystem: { writeFile: async () => ({}), readFile: async () => { throw new Error('missing'); } },
  YgoWidget: { update: async () => {} },
  YgoAlarms: {
    configure: async (o) => { window.__calls.push(['configure', o]); return { granted: window.__grant, enabled: o.enabled && o.alarms.length > 0, lastRun: 0, lastChecked: 0 }; },
    requestPermission: async () => { window.__calls.push(['permission']); return { granted: window.__grant }; },
    status: async () => ({ granted: window.__grant, enabled: true, lastRun: Date.parse('2026-12-03T08:15:00'), lastChecked: 2 }),
    testNow: async () => { window.__calls.push(['test']); return {}; },
  },
} };
"""
STORAGE = {
    "ygo.collection": [
        {"id": "w1", "name": "Dunkler Magier", "cardId": 46986414, "language": "DE", "collectionId": "wishlist", "quantity": 1, "target": 15, "price": 20, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "w2", "name": "Raigeki", "language": "EN", "collectionId": "wishlist", "quantity": 1, "target": 5, "price": 4, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "w3", "name": "Kuriboh", "collectionId": "wishlist", "quantity": 1, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "m", "name": "Exodia", "quantity": 1, "price": 9, "added": "2026-11-01T10:00:00.000Z"},
    ],
    "ygo.lastBackup": "2026-12-01T00:00:00.000Z",
    "ygo.alarmCheck": "2099-01-01T00:00:00.000Z",  # Prüfung beim Öffnen ist schon erledigt
}
LAST_CONFIGURE = "__calls.filter(c => c[0] === 'configure').at(-1)[1]"


def test_browser_version_ohne_schalter(new_app):
    app = new_app().open()
    expect(app.page.locator("#bgAlarmBox")).to_be_hidden()


def test_preisalarm_im_hintergrund(new_app):
    app = new_app(init=NATIVE, viewport=SMALL_PHONE).open(STORAGE)
    pg = app.page
    status = pg.locator("#bgAlarmStatus")
    toast = pg.locator("#toastText")
    app.tab("sammlung")
    pg.click("#viewValue")
    expect(pg.locator("#bgAlarmBox")).to_be_visible()
    expect(pg.locator("#bgAlarm")).not_to_be_checked()
    expect(pg.locator("#bgAlarmTest")).to_be_hidden()

    # nur Karten mit Wunschpreis gehen ans Handy, „schon erreicht“ wird mitgegeben
    first = app.wait("__calls.find(c => c[0] === 'configure')?.[1]")
    assert first["enabled"] is False
    assert [(a["id"], a["cardId"], a["lang"], a["target"], a["hit"]) for a in first["alarms"]] == [
        ("w1", 46986414, "de", 15, False), ("w2", 0, "", 5, True)]
    assert first["locale"].startswith("de")
    assert (first["texts"]["one"], first["texts"]["channel"]) == ("{0} jetzt {1} (Ziel {2})", "Preisalarme")
    expect(status).to_have_text("Aus – Alarme werden nur beim Öffnen der App geprüft.")

    # Erlaubnis abgelehnt → Schalter bleibt aus
    pg.click("#bgAlarm")
    expect(toast).to_contain_text("Ohne Erlaubnis für Benachrichtigungen")
    expect(pg.locator("#bgAlarm")).not_to_be_checked()
    assert app.js("load('ygo.bgAlarm', false)") is False

    # Erlaubnis erteilt
    app.js("window.__grant = true; sessionStorage.setItem('__grant', '1')")
    pg.click("#bgAlarm")
    expect(toast).to_have_text("Preisalarm im Hintergrund ist an.")
    expect(pg.locator("#bgAlarm")).to_be_checked()
    assert app.js("load('ygo.bgAlarm', false)") is True
    assert app.js(LAST_CONFIGURE + ".enabled") is True
    expect(status).to_have_text("An · die erste Prüfung im Hintergrund kommt in etwa einer Stunde.")
    expect(pg.locator("#alarmHint")).to_have_text("Die App prüft zusätzlich einmal am Tag beim Öffnen.")

    # Preis ändert sich → Alarme werden neu übergeben
    app.js("(() => { const l = getCollection(); l.find(e => e.id === 'w1').price = 12; saveCollection(l) })()")
    app.wait(LAST_CONFIGURE + ".alarms[0].hit === true", timeout=5_000)
    assert [(a["id"], a["hit"]) for a in app.js(LAST_CONFIGURE + ".alarms")] == [("w1", True), ("w2", True)]

    pg.click("#bgAlarmTest")
    expect(toast).to_have_text("Prüfung läuft – in ein bis zwei Minuten kommt eine Benachrichtigung.")
    expect(pg.locator("#bgAlarmTest")).to_be_disabled()
    assert app.js("__calls.some(c => c[0] === 'test')")

    # zurück in die App: Zeitpunkt der letzten Hintergrund-Prüfung
    app.js("Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
    expect(status).to_have_text("An · zuletzt im Hintergrund geprüft: 03.12.26, 08:15 (2 Karten)")

    pg.click("#bgAlarm")
    app.wait(LAST_CONFIGURE + ".enabled === false")
    expect(pg.locator("#bgAlarmTest")).to_be_hidden()
