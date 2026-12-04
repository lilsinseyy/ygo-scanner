"""Die Android-App lädt alle Skripte/Stylesheets gebündelt (tools/bundle.py).
Prüft, dass die gebündelte Fassung genauso startet und funktioniert."""
import os, shutil, subprocess, sys, tempfile, time, glob
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from playwright.sync_api import sync_playwright

www = tempfile.mkdtemp()
for f in ["index.html", "manifest.json", "sw.js"] + [os.path.basename(x) for x in glob.glob(os.path.join(ROOT, "icon-*.png"))]:
    shutil.copy(os.path.join(ROOT, f), www)
shutil.copytree(os.path.join(ROOT, "js"), os.path.join(www, "js"))
shutil.copytree(os.path.join(ROOT, "css"), os.path.join(www, "css"))
print(subprocess.run([sys.executable, os.path.join(ROOT, "tools", "bundle.py"), www], capture_output=True, text=True).stdout.strip().split(" · ")[0].split(":")[0], "erstellt")
html = open(os.path.join(www, "index.html")).read()
print("Einzeldateien im HTML:", html.count('src="js/') + html.count('href="css/'))
port = 8799
server = subprocess.Popen([sys.executable, "-m", "http.server", str(port)], cwd=www, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(**LAUNCH)
        pg = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
        pg.goto(f"http://localhost:{port}/index.html"); pg.wait_for_timeout(1200)
        print("Bereit:", pg.evaluate("performance.getEntriesByName('ygo-ready').length === 1"), "| strikt:", pg.evaluate("(function(){ return this === undefined })()") is not None)
        pg.evaluate("saveCollection([{id:'x',name:'Kuriboh',quantity:2,price:1,added:'2026-12-01T10:00:00.000Z'}].map(sanitizeEntry))")
        pg.click("#tab-sammlung"); pg.wait_for_timeout(300)
        print("Sammlung:", pg.locator("#collectionList .card-entry").count())
        pg.click("#tab-spielen"); pg.click("#viewGame"); pg.wait_for_timeout(300)
        print("Stile aktiv:", pg.evaluate("getComputedStyle(document.querySelector('.tabbar')).position"))
        print("errors:", errs)
        b.close()
finally:
    server.terminate()
    shutil.rmtree(www, ignore_errors=True)
