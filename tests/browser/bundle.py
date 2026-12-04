"""Die Android-App lädt die App gebündelt (Vite, vite.config.js).
Prüft, dass die gebaute Fassung genauso startet und funktioniert."""
import glob, json, os, shutil, subprocess, sys, tempfile, time
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VITE = os.path.join(ROOT, "node_modules", ".bin", "vite")
from playwright.sync_api import sync_playwright

www = tempfile.mkdtemp()
r = subprocess.run([VITE, "build", "--outDir", www, "--emptyOutDir"], cwd=ROOT, capture_output=True, text=True)
print("Vite-Build:", "ok" if r.returncode == 0 else (r.stdout + r.stderr)[-3000:])
html = open(os.path.join(www, "index.html"), encoding="utf-8").read()
print("Einzeldateien im HTML:", html.count('js/') + html.count('css/'))
print("Bündel:", len(glob.glob(os.path.join(www, "assets", "*.js"))), "Skript,", len(glob.glob(os.path.join(www, "assets", "*.css"))), "Stylesheet")
port = 8799
server = subprocess.Popen([sys.executable, "-m", "http.server", str(port)], cwd=www, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
entry = {"id": "x", "name": "Kuriboh", "quantity": 2, "price": 1, "added": "2026-12-01T10:00:00.000Z"}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(**LAUNCH)
        pg = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
        pg.goto(f"http://localhost:{port}/index.html")
        # Daten wie aus einer älteren App-Version: werden beim Start übernommen
        pg.evaluate(f"localStorage.setItem('ygo.collection', JSON.stringify([{json.dumps(entry)}]))")
        pg.reload(); pg.wait_for_timeout(1500)
        print("Bereit:", pg.evaluate("performance.getEntriesByName('ygo-ready').length === 1"))
        pg.click("#tab-sammlung"); pg.wait_for_timeout(300)
        print("Sammlung:", pg.locator("#collectionList .card-entry").count())
        pg.click("#tab-spielen"); pg.click("#viewGame"); pg.wait_for_timeout(300)
        print("Stile aktiv:", pg.evaluate("getComputedStyle(document.querySelector('.tabbar')).position"))
        print("errors:", errs)
        b.close()
finally:
    server.terminate()
    shutil.rmtree(www, ignore_errors=True)
