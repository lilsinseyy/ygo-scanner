"""Soundeffekte: Klänge werden erzeugt (hörbar, nicht übersteuert, passende Länge),
an den richtigen Stellen ausgelöst und lassen sich abschalten."""
import os, json
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH, args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [{"id": f"c{i}", "name": f"Karte {i}", "quantity": 1, "added": "2026-12-01T10:00:00.000Z"} for i in range(12)]
    pg.evaluate(f"localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)}))")
    pg.reload(); pg.wait_for_timeout(700)

    for name in ["scan", "sort"]:
        r = pg.evaluate(f"Sounds.render('{name}')")
        print(f"Klang {name}: hörbar {r['peak'] >= 0.05}, nicht übersteuert {r['peak'] <= 1.0}, Länge {r['ms']} ms")

    pg.mouse.click(5, 5)  # erste Berührung schaltet Audio frei
    pg.evaluate("Events.emit('scan:recognized', {name: 'Kuriboh'}); Events.emit('card:added', {entry: {}, qty: 1})")
    pg.click("#tab-sammlung"); pg.click("#viewBinder"); pg.wait_for_timeout(300)
    pg.click("#binderNext"); pg.wait_for_timeout(900)  # Umblättern: absichtlich ohne Ton
    print("Ausgelöst:", pg.evaluate("Sounds.played"))

    pg.click("#tab-mehr"); pg.click("#viewData"); pg.wait_for_timeout(200)
    pg.click("#soundPreview [data-sound='sort']"); pg.wait_for_timeout(100)
    print("Probehören:", pg.evaluate("Sounds.played.at(-1)"), "| Knöpfe:", pg.locator("#soundPreview button").count())
    pg.select_option("#soundVolume", "leise")
    print("Lautstärke gespeichert:", pg.evaluate("load('ygo.soundVolume')"))
    pg.click("#soundToggle"); pg.wait_for_timeout(100)
    n = pg.evaluate("Sounds.played.length")
    pg.evaluate("Events.emit('scan:recognized', {name: 'X'})")
    print("Aus = still:", pg.evaluate(f"Sounds.played.length === {n}"), "| gespeichert:", pg.evaluate("load('ygo.sound')"))
    print("errors:", errs)
    b.close()
