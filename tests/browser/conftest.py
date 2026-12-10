"""Fixtures für die Browser-Tests: ein Chromium für alle Tests, je Test frische Seiten."""
import os

import pytest

from app import PHONE, EXPOSE, App

playwright = pytest.importorskip("playwright.sync_api")

LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
# Kein Test erreicht das Internet: außer localhost lässt sich kein Rechnername auflösen. Das greift auch dort,
# wo das Abfangen der Anfragen (context.route) nicht hinkommt – Service Worker, Vorab-Verbindungen,
# Chromiums eigene Dienste. Abgefangene Anfragen bekommen ihre nachgestellte Antwort weiterhin.
OFFLINE_HOSTS = "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"


@pytest.fixture(scope="session")
def browser():
    with playwright.sync_playwright() as p:
        # Töne ohne vorheriges Tippen erlauben (Soundeffekt-Test)
        b = p.chromium.launch(**LAUNCH, args=["--autoplay-policy=no-user-gesture-required", OFFLINE_HOSTS])
        yield b
        b.close()


@pytest.fixture
def new_app(browser, base_url):
    """new_app(init=…, api=…, viewport=…, …) → App in einem eigenen Browser-Kontext.
    init: Skript, das vor der App läuft (z. B. nachgestellte Android-Plugins);
    api: Handler für die Kartendatenbank (sonst antwortet sie mit Fehlern).
    Alle anderen Internet-Anfragen werden abgewiesen. Am Ende darf kein JavaScript-Fehler aufgetreten sein."""
    apps = []

    def make(init=None, api=None, viewport=PHONE, **options):
        context = browser.new_context(locale=options.pop("locale", "de-DE"), viewport=viewport,
                                      service_workers=options.pop("service_workers", "block"), **options)
        context.add_init_script(EXPOSE)
        if init:
            context.add_init_script(init)
        # nichts verlässt den Rechner: Kartendatenbank nachgestellt, alles andere abgewiesen
        context.route("https://**", lambda r: r.fulfill(status=404, body=""))
        context.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=""))
        if api:
            context.route("https://db.ygoprodeck.com/**", api)
        app = App(context, base_url)
        apps.append(app)
        return app

    yield make
    errors = [e for app in apps for e in app.errors]
    for app in apps:
        app.save_coverage()
        app.context.close()
    assert errors == [], f"JavaScript-Fehler in der App: {errors}"


@pytest.fixture
def app(new_app):
    """Die App mit Standard-Einstellungen, schon geöffnet."""
    return new_app().open()
