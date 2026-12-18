"""Rund um die App: Hinweis auf eine neue Android-Version, Serien-Scan rückgängig machen,
Teilen mit Ersatzwegen (Zwischenablage, Download)."""
import json

import pytest
from playwright.sync_api import expect

NATIVE = ("window.Capacitor = { isNativePlatform: () => true, Plugins: { Filesystem: { writeFile: async () => ({ uri: 'x' }),"
          " readFile: async () => { throw new Error('x') } }, Share: { share: async () => {} } } };")


def release(version, asked):
    def handle(route):
        asked.append(route.request.url)
        route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*"}, content_type="application/json",
                      body=json.dumps({"name": f"Android-App v{version}"}))
    return handle


@pytest.mark.parametrize("latest, shown", [("99.0", True), ("1.0", False)])
def test_hinweis_auf_neue_version(new_app, latest, shown):
    asked = []
    app = new_app(init=NATIVE)
    app.context.route("https://api.github.com/**", release(latest, asked))
    app.open({"ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    banner = app.page.locator("#updateBanner")
    app.until(lambda: asked)
    if not shown:
        app.page.wait_for_timeout(200)  # Antwort auswerten lassen – es darf nichts erscheinen
        expect(banner).to_be_hidden()
        return
    expect(banner).to_be_visible()
    expect(app.page.locator("#updateText")).to_have_text(f"Neue Version 99.0 verfügbar (du hast {app.js('APP_VERSION')})")
    expect(app.page.locator("#updateLink")).to_have_attribute("href", "https://github.com/lilsinseyy/ygo-scanner/releases/download/android-latest/ygo-scanner.apk")
    app.page.click("#updateDismiss")
    expect(banner).to_be_hidden()
    app.reload()
    expect(banner).to_be_hidden()  # dieselbe Version wird nicht noch einmal gemeldet


def test_web_version_fragt_nicht_nach_updates(new_app):
    asked = []
    app = new_app()
    app.context.route("https://api.github.com/**", lambda r: (asked.append(r.request.url), r.fulfill(status=404, body="")))
    app.open()
    app.wait("performance.getEntriesByName('ygo-ready').length > 0")
    assert asked == []


def test_serien_scan_rueckgaengig(app):
    pg = app.page
    lookup = "session.lastLookup = { name: 'Kuriboh', cardId: 40640057, code: '', rarity: '', language: 'DE', price: 0.2, priceKind: '', edition: 'unlimited' }"
    app.js("seriesMode.checked = true; seriesMode.dispatchEvent(new Event('change'))")
    for expected in ["✓ Kuriboh → Meine Sammlung", "✓ Kuriboh → Meine Sammlung (jetzt 2×)"]:
        app.js(f"{lookup}; session.seriesArmed = true; seriesAdd()")
        expect(pg.locator("#toastText")).to_have_text(expected)
    expect(pg.locator("#seriesCount")).to_have_text("2")
    pg.click("#toastUndo")
    assert app.js("getCollection().map(e => e.quantity)") == [1]
    expect(pg.locator("#seriesCount")).to_have_text("1")
    # neue Karte rückgängig → Eintrag ganz weg
    app.js(f"{lookup.replace('Kuriboh', 'Dunkler Magier').replace('40640057', '46986414')}; session.seriesArmed = true; seriesAdd()")
    expect(pg.locator("#toastText")).to_have_text("✓ Dunkler Magier → Meine Sammlung")
    pg.click("#toastUndo")
    assert app.js("getCollection().map(e => [e.name, e.quantity])") == [["Kuriboh", 1]]


def test_teilen_ohne_teilen_menue(new_app):
    # Browser ohne navigator.share: Text in die Zwischenablage, Bilder als Download
    app = new_app(init="delete Navigator.prototype.share; delete Navigator.prototype.canShare;"
                       "window.__clip = null; navigator.clipboard.writeText = async (t) => { window.__clip = t };",
                  accept_downloads=True).open()
    pg = app.page
    app.js("shareText('Liste', 'Hallo')")
    expect(pg.locator("#toastText")).to_have_text("Liste in die Zwischenablage kopiert.")
    assert app.js("window.__clip") == "Hallo"
    with pg.expect_download() as download:
        app.js("(() => { const c = document.createElement('canvas'); c.width = c.height = 10; shareCanvas(c, 'bild.png', 'Bild') })()")
    assert download.value.suggested_filename == "bild.png"


def test_teilen_abgebrochen_oder_kaputt(new_app):
    app = new_app(init="navigator.share = async () => { throw new DOMException('weg', 'AbortError') };"
                       "navigator.clipboard.writeText = async () => { throw new Error('verboten') };").open()
    pg = app.page
    app.js("shareText('Liste', 'Hallo')")  # abgebrochen: keine Meldung
    expect(pg.locator("#toast")).to_be_hidden()
    app.js("navigator.share = async () => { throw new Error('kaputt') }; shareText('Liste', 'Hallo')")
    expect(pg.locator("#toastText")).to_have_text("Teilen nicht möglich.")


def mark_csp_test(route):
    """index.html so ausliefern, wie patch_android.py sie für die Test-APK „CSP-Test“ markiert."""
    html = route.fetch().text().replace("<html", "<html data-csp-test", 1)
    route.fulfill(status=200, content_type="text/html", body=html)


@pytest.mark.parametrize("init, marked, shown", [
    ("window.Capacitor = { isNativePlatform: () => true, isPluginAvailable: (n) => n === 'CardOcr', Plugins: {} };",
     True, "CSP-Test: Android-Verbindung OK"),
    (None, True, "CSP-Test: Android-Verbindung FEHLT"),  # Brücke blockiert: die App hält sich für die Web-Version
    (None, False, None),  # normale App: kein Balken
])
def test_csp_test_hinweis(new_app, init, marked, shown):
    app = new_app(init=init)
    if marked:
        app.context.route("**/index.html", mark_csp_test)
    app.open()
    app.ready()
    banner = app.page.locator(".csp-test-banner")
    if shown is None:
        expect(banner).to_have_count(0)
        return
    expect(banner).to_contain_text(shown)
    expect(banner).to_have_class("csp-test-banner " + ("csp-test-ok" if "OK" in shown else "csp-test-bad"))
    expect(banner).to_have_css("color", "rgb(255, 255, 255)")  # weiß auf Grün/Rot – keine fremde .ok-Regel
