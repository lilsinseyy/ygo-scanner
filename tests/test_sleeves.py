"""Ordner-Sammelobjekte: Hüllen & Einbände, Freischalten durch Sammeln, pro Ordner einstellbar."""
import os, json, datetime
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [{"id": f"c{i}", "name": f"Karte {i}", "code": f"LOB-DE{i:03d}", "quantity": 3, "price": 1} for i in range(10)]
    pg.evaluate(f"localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)})); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))")
    pg.reload(); pg.wait_for_timeout(1500)
    ok = lambda kind, id: pg.evaluate(f"available({kind}.find(x=>x.id==='{id}'), getProfile())")
    print("30 Karten: matt", ok("SLEEVES", "matte"), "gold", ok("SLEEVES", "gold"), "schwarz", ok("COVERS", "black"))
    print("Erststart still:", pg.evaluate("els.toast.hidden"), pg.evaluate("load('ygo.unlocksSeen')"))

    # 50 Karten → neuer Einband wird gemeldet
    pg.evaluate("saveCollection([...getCollection(), {id:'x', name:'Neu', quantity:20, price:1, added:new Date().toISOString()}].map(sanitizeEntry))")
    pg.wait_for_timeout(1500)
    print("Meldung:", pg.text_content("#toastText"))

    # 7 Tage am Stück gescannt → Sternenhimmel
    days = [(datetime.date(2026, 11, 20) + datetime.timedelta(days=i)).isoformat() for i in range(7)]
    pg.evaluate(f"save('ygo.scanDays', {json.dumps(days)})"); pg.wait_for_timeout(1700)
    print("Serie:", pg.evaluate("longestScanStreak()"), "Sterne:", ok("SLEEVES", "stars"))

    # Ordner gestalten
    pg.click("#tab-sammlung"); pg.click("#viewBinder"); pg.wait_for_timeout(300)
    pg.click("#binderStyleBox summary"); pg.wait_for_timeout(200)
    print("Gesperrt:", pg.evaluate("[...els.binderSleeve.options].filter(o=>o.disabled).map(o=>o.value)"))
    pg.select_option("#binderSleeve", "matte"); pg.select_option("#binderCover", "black"); pg.wait_for_timeout(400)
    print("Ordner:", pg.evaluate("[els.binderGrid.className, els.binderView.dataset.cover]"), "| Deckel:", pg.evaluate("document.querySelectorAll('.binder-lid').length"))
    pg.wait_for_timeout(1300)
    print("Deckel weg:", pg.evaluate("document.querySelectorAll('.binder-lid').length"))
    print("Hinweis:", pg.text_content("#binderStyleHint")[:40])
    # anderer Ordner: eigener Stil
    pg.evaluate("session.activeCollection='wishlist'; renderBinder()"); pg.wait_for_timeout(300)
    print("Wunschliste:", pg.evaluate("[els.binderGrid.className, els.binderView.dataset.cover]"))
    pg.evaluate("session.activeCollection='main'; renderBinder()"); pg.wait_for_timeout(300)
    print("Zurück:", pg.evaluate("els.binderGrid.className"))
    # Testmodus zeigt alles; Übersicht enthält Hüllen und Einbände
    pg.click("#tab-spielen"); pg.click("#viewGame"); pg.wait_for_timeout(300)
    print("Übersicht:", pg.evaluate("[...document.querySelectorAll('#gameUnlocksBody h4')].map(h=>h.textContent).filter(t=>/Hüllen|Einbände/.test(t))"))

    # Startanimation (im Testmodus sonst aus)
    ctx2 = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    ctx2.add_init_script("Object.defineProperty(navigator, 'webdriver', {get: () => false})")
    p2 = ctx2.new_page(); p2.on("pageerror", lambda e: errs.append(str(e)))
    p2.route("https://**", lambda r: r.fulfill(status=404, body=""))
    # App-Start künstlich verlangsamen: Animation darf erst danach loslaufen
    p2.add_init_script("document.addEventListener('DOMContentLoaded', () => { const t = Date.now(); while (Date.now() - t < 1500) {} })")
    p2.goto(BASE + "/index.html"); p2.wait_for_timeout(300)
    print("Intro da:", p2.evaluate("!!document.getElementById('intro')"), "| läuft erst nach dem Laden:", p2.evaluate("document.getElementById('intro').classList.contains('play') && document.getAnimations().some(a => a.animationName === 'intro-open' && a.currentTime < 400)"))
    p2.wait_for_timeout(2600)
    print("Intro weg:", p2.evaluate("!document.getElementById('intro')"), "| Tour danach:", p2.evaluate("tourDialog.open"))
    p2.evaluate("localStorage.setItem('ygo.tourDone','true')")
    p2.reload(); p2.wait_for_timeout(300); p2.mouse.click(200, 400); p2.wait_for_timeout(500)
    print("Antippen überspringt:", p2.evaluate("!document.getElementById('intro')"))
    p2.evaluate("localStorage.setItem('ygo.intro','false')"); p2.reload(); p2.wait_for_timeout(200)
    print("Abgeschaltet:", p2.evaluate("!document.getElementById('intro')"))
    print("errors:", errs)
    b.close()
