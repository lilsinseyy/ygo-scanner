"""Die Android-App lädt die App gebündelt (Vite, vite.config.js).
Prüft, dass die gebaute Fassung genauso startet und funktioniert."""
import glob
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

import pytest
from playwright.sync_api import expect

from app import ROOT

VITE = os.path.join(ROOT, "node_modules", ".bin", "vite")


@pytest.fixture(scope="module")
def bundle():
    """Gebaute Fassung in einem Temp-Ordner, mit eigenem Webserver: (Ordner, Adresse)."""
    if not os.path.exists(VITE):
        pytest.skip("Vite nicht installiert (npm install)")
    www = tempfile.mkdtemp()
    build = subprocess.run([VITE, "build", "--outDir", www, "--emptyOutDir"], cwd=ROOT, capture_output=True, text=True)
    assert build.returncode == 0, (build.stdout + build.stderr)[-3000:]
    port = 8799
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port)], cwd=www,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://localhost:{port}"
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(f"{url}/index.html", timeout=1)
                break
            except OSError:
                time.sleep(0.2)
        yield www, url
    finally:
        server.terminate()
        shutil.rmtree(www, ignore_errors=True)


def test_gebuendelt_statt_einzeldateien(bundle):
    www, _ = bundle
    html = open(os.path.join(www, "index.html"), encoding="utf-8").read()
    assert html.count("js/") + html.count("css/") == 0, "keine Einzeldateien mehr im HTML"
    assert len(glob.glob(os.path.join(www, "assets", "*.js"))) >= 1
    assert len(glob.glob(os.path.join(www, "assets", "*.css"))) == 1


def test_gebaute_fassung_startet(bundle, new_app):
    _, url = bundle
    app = new_app()
    app.base_url = url
    # Daten wie aus einer älteren App-Version: werden beim Start übernommen
    app.open({"ygo.collection": [{"id": "x", "name": "Kuriboh", "quantity": 2, "price": 1, "added": "2026-12-01T10:00:00.000Z"}]})
    pg = app.page
    assert app.js("performance.getEntriesByName('ygo-ready').length") == 1
    app.tab("sammlung")
    expect(pg.locator("#collectionList .card-entry")).to_have_count(1)
    app.tab("spielen")
    pg.click("#viewGame")
    assert app.js("getComputedStyle(document.querySelector('.tabbar')).position") in ("fixed", "sticky"), "Stile geladen"
