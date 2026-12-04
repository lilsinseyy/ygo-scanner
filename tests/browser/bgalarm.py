"""Preisalarm im Hintergrund (Android-App, Plugin nachgebildet): Schalter nur in der App,
Erlaubnis abgelehnt/erteilt, Alarme ans Handy, „schon erreicht“ wird mitgegeben, Status, Test."""
import os, json
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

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

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    # Browser-Version: kein Schalter
    web = b.new_context(locale="de-DE", service_workers="block").new_page()
    web.route("https://**", lambda r: r.fulfill(status=404, body=""))
    web.goto(BASE + "/index.html"); web.wait_for_timeout(500)
    print("Browser ohne Schalter:", web.evaluate("bgAlarmBox.hidden"))

    ctx = b.new_context(locale="de-DE", viewport={"width": 360, "height": 780}, service_workers="block")
    ctx.add_init_script(NATIVE)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [
        {"id": "w1", "name": "Dunkler Magier", "cardId": 46986414, "language": "DE", "collectionId": "wishlist", "quantity": 1, "target": 15, "price": 20, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "w2", "name": "Raigeki", "language": "EN", "collectionId": "wishlist", "quantity": 1, "target": 5, "price": 4, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "w3", "name": "Kuriboh", "collectionId": "wishlist", "quantity": 1, "added": "2026-11-01T10:00:00.000Z"},
        {"id": "m", "name": "Exodia", "quantity": 1, "price": 9, "added": "2026-11-01T10:00:00.000Z"},
    ]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)}));
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()));
      localStorage.setItem('ygo.alarmCheck', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(900)
    pg.click("#tab-sammlung"); pg.click("#viewValue"); pg.wait_for_timeout(300)
    print("App mit Schalter:", pg.evaluate("[!bgAlarmBox.hidden, bgAlarm.checked, bgAlarmTest.hidden]"))
    first = pg.evaluate("__calls.find(c => c[0] === 'configure')[1]")
    print("Übergeben:", first["enabled"], [(a["id"], a["cardId"], a["lang"], a["target"], a["hit"]) for a in first["alarms"]], first["locale"])
    print("Texte:", first["texts"]["one"], "|", first["texts"]["channel"])
    print("Status aus:", pg.inner_text("#bgAlarmStatus"))

    # Erlaubnis abgelehnt
    pg.click("#bgAlarm"); pg.wait_for_timeout(300)
    print("Abgelehnt:", pg.evaluate("[bgAlarm.checked, load('ygo.bgAlarm', false)]"), pg.inner_text("#toastText")[:40])

    # Erlaubnis erteilt
    pg.evaluate("window.__grant = true; sessionStorage.setItem('__grant', '1')")
    pg.click("#bgAlarm"); pg.wait_for_timeout(400)
    last = pg.evaluate("__calls.filter(c => c[0] === 'configure').at(-1)[1].enabled")
    print("An:", pg.evaluate("[bgAlarm.checked, load('ygo.bgAlarm', false)]"), last, pg.inner_text("#toastText"))
    print("Status an:", pg.inner_text("#bgAlarmStatus"))
    print("Hinweis:", pg.inner_text("#alarmHint"))

    # Wunschpreis ändern → neu übergeben
    pg.evaluate("const l = getCollection(); l.find(e => e.id === 'w1').price = 12; saveCollection(l)"); pg.wait_for_timeout(2200)
    alarms = pg.evaluate("__calls.filter(c => c[0] === 'configure').at(-1)[1].alarms")
    print("Neu übergeben:", [(a["id"], a["hit"]) for a in alarms])

    # Test-Benachrichtigung
    pg.click("#bgAlarmTest"); pg.wait_for_timeout(400)
    print("Test:", pg.evaluate("__calls.some(c => c[0] === 'test')"), pg.evaluate("bgAlarmTest.disabled"), pg.inner_text("#toastText"))

    # Zurück in die App: Zeitpunkt der letzten Hintergrund-Prüfung
    pg.evaluate("Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
    pg.wait_for_timeout(300)
    print("Zuletzt:", pg.inner_text("#bgAlarmStatus"))

    # Ausschalten
    pg.click("#bgAlarm"); pg.wait_for_timeout(400)
    print("Aus:", pg.evaluate("__calls.filter(c => c[0] === 'configure').at(-1)[1].enabled"), pg.evaluate("bgAlarmTest.hidden"))
    b.close()
print("errors:", errs)
