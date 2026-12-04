"""Speicher (IndexedDB + Umzug aus localStorage), Warnung bei vollem Speicher,
seitenweise Sammlungsliste, Fehlerprotokoll, Einführung, Abgleich zwischen Tabs."""
import os, json
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    ctx = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)

    # 1) Alte Daten aus localStorage werden übernommen (wie beim Update von 1.44)
    entries = [{"id": f"c{i}", "name": f"Karte {i:03d}", "quantity": 1, "price": i / 10} for i in range(150)]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)}));
      localStorage.setItem('ygo.lastBackup', new Date().toISOString());
      localStorage.setItem('ygo.theme', JSON.stringify('light'))""")
    pg.reload(); pg.wait_for_timeout(600)
    print("Modus:", pg.evaluate("Store.mode"))
    print("Übernommen:", pg.evaluate("getCollection().length"), "localStorage leer:", pg.evaluate("localStorage.getItem('ygo.collection') === null"),
          "Theme:", pg.evaluate("document.documentElement.dataset.theme"))
    pg.reload(); pg.wait_for_timeout(600)
    print("Nach Neustart:", pg.evaluate("getCollection().length"))

    # 2) Sammlungsliste seitenweise
    pg.click("#tab-sammlung"); pg.wait_for_timeout(200)
    count = lambda: pg.evaluate("document.querySelectorAll('#collectionList .card-entry').length")
    print("Seite 1:", count(), "Knopf:", pg.text_content("#collectionList .load-more button"))
    pg.click("#collectionList .load-more button"); pg.wait_for_timeout(200)
    # je nach Tempo lädt das Nachladen beim Scrollen gleich noch eine Seite mit
    shown = count()
    print("Seite 2 (mindestens 120):", shown >= 120)
    pg.click("#collectionList .card-entry:nth-child(100) button[data-action='inc']"); pg.wait_for_timeout(200)
    print("Nach + bleibt gleich lang:", count() == shown)
    pg.evaluate("window.scrollTo(0, document.body.scrollHeight)"); pg.wait_for_timeout(500)
    print("Nach Scrollen:", count(), "Knopf weg:", pg.evaluate("!document.querySelector('#collectionList .load-more')"))
    pg.fill("#collectionSearch", "Karte 1"); pg.wait_for_timeout(200)
    print("Suche:", count())
    pg.fill("#collectionSearch", ""); pg.wait_for_timeout(200)
    print("Suche leer → wieder Seite 1:", count())

    # Ordner: Umblättern mit Animation
    pg.click("#viewBinder"); pg.wait_for_timeout(300)
    flip = pg.evaluate("""(async()=>{window.__empty=0;new MutationObserver(()=>{if(!els.binderGrid.children.length)window.__empty++}).observe(els.binderGrid,{childList:true});
      turnBinderPage(1);await new Promise(r=>setTimeout(r,150));
      const mid=[document.querySelectorAll('.binder-leaf').length, binderFlipping];
      await new Promise(r=>setTimeout(r,800));
      return [mid, document.querySelectorAll('.binder-leaf').length, binderFlipping, els.binderPageLabel.textContent]})()""")
    print("Umblättern:", flip, "| Seite nie leer:", pg.evaluate("window.__empty === 0"))
    pg.evaluate("turnBinderPage(-1)"); pg.wait_for_timeout(900)
    print("Zurückblättern:", pg.text_content("#binderPageLabel"))
    pg.click("#viewList"); pg.wait_for_timeout(200)

    # 3) Abgleich zwischen zwei offenen Tabs
    pg2 = ctx.new_page(); pg2.on("pageerror", lambda e: errs.append(str(e)))
    pg2.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg2.goto(BASE + "/index.html"); pg2.wait_for_timeout(600)
    pg.evaluate("saveCollection(getCollection().slice(0, 5))"); pg.wait_for_timeout(400)
    print("Anderer Tab:", pg2.evaluate("getCollection().length"))
    pg2.close()

    # 4) Speicher voll → Warnung, nichts geht verloren
    pg.evaluate("""(()=>{window.__put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(){throw new DOMException('voll','QuotaExceededError')}})()""")
    pg.evaluate("save('ygo.testvoll', {a: 1})"); pg.wait_for_timeout(400)
    print("Warnung sichtbar:", pg.is_visible("#saveWarning"), "Im Speicher:", pg.evaluate("load('ygo.testvoll')"))
    print("Protokoll:", pg.evaluate("getErrorLog()[0].where"), "|", pg.evaluate("getErrorLog()[0].msg"))
    pg.evaluate("void (IDBObjectStore.prototype.put=window.__put)")
    pg.click("#saveWarningClose")
    pg.evaluate("save('ygo.other', 1)"); pg.wait_for_timeout(2600)  # erneuter Versuch
    pg.reload(); pg.wait_for_timeout(600)
    print("Nach Neustart gerettet:", pg.evaluate("load('ygo.testvoll')"), "Warnung weg:", not pg.is_visible("#saveWarning"))

    # 5) Fehlerprotokoll unter Mehr → Daten
    pg.evaluate("logError('Testbereich', new Error('Testfehler')); logError('Testbereich', new Error('Testfehler'))")
    pg.click("#tab-einstellungen"); pg.wait_for_timeout(300)
    print("Protokoll-Liste:", pg.evaluate("[...document.querySelectorAll('#errorLogList li')].map(l=>l.textContent)")[0])
    print("Speicher-Info:", pg.text_content("#storageInfo"))
    text = pg.evaluate("errorLogText()")
    print("Protokolltext:", "Testfehler (×2)" in text, "YGO Scanner" in text)
    pg.click("#errorLogTitle")
    pg.click("#errorLogClear"); pg.wait_for_timeout(200)
    print("Geleert:", pg.text_content("#errorLogInfo"))

    # 5b) Umzug alter großer Einträge: Schnappschüsse und Preisverlauf in eigene Datenbanken
    pg.on("dialog", lambda d: d.accept())
    pg.evaluate("""(()=>{const snapData={app:'ygo-scanner',version:2,collection:[{id:'old1',name:'Alte Karte',quantity:4}],collections:[],decks:[]};
      localStorage.setItem('ygo.snapshots', JSON.stringify([{date:'2026-11-20T10:00:00.000Z',reason:'täglich',hash:'h1',cards:4,decks:0,data:snapData}]));
      localStorage.setItem('ygo.priceHistory', JSON.stringify({'id:7':[['2026-11-01',2.5],['2026-11-10',3.0]]}));})()""")
    pg.reload(); pg.wait_for_timeout(1200)
    print("Umzug:", pg.evaluate("[Store.get('ygo.snapshots') === null, Store.get('ygo.priceHistory') === null, getSnapshots().some(s => s.date.startsWith('2026-11-20'))]"),
          "| Preise:", pg.evaluate("priceList('id:7').then(l => l.length)"), "| Start-Daten:", pg.evaluate("Math.round(Store.size()/1024)"), "KB")
    idx = pg.evaluate("getSnapshots().findIndex(s => s.date.startsWith('2026-11-20'))")
    pg.evaluate(f"restoreSnapshot({idx})"); pg.wait_for_timeout(800)
    print("Wiederhergestellt:", pg.evaluate("getCollection().map(e => e.name + ' ' + e.quantity)"), "| neuer Schnappschuss davor:", pg.evaluate("getSnapshots()[0].reason"))

    # 6) Einführung
    pg.click("#tourButton"); pg.wait_for_timeout(200)
    print("Tour offen:", pg.evaluate("tourDialog.open"), pg.text_content("#tourTitle"))
    for _ in range(5):
        pg.click("#tourNext"); pg.wait_for_timeout(120)
    print("Letzte Seite:", pg.text_content("#tourTitle"), "|", pg.text_content("#tourNext"))
    pg.click("#tourNext"); pg.wait_for_timeout(200)
    print("Tour zu:", not pg.evaluate("tourDialog.open"), "gemerkt:", pg.evaluate("load('ygo.tourDone')"))
    pg.screenshot(path="/tmp/storage.png")

    # 7) Erster Start ohne Daten zeigt die Einführung (ohne Testmodus-Sperre)
    fresh = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page()
    fresh.on("pageerror", lambda e: errs.append(str(e)))
    fresh.add_init_script("Object.defineProperty(navigator, 'webdriver', {get: () => false})")
    fresh.route("https://**", lambda r: r.fulfill(status=404, body=""))
    fresh.goto(BASE + "/index.html"); fresh.wait_for_timeout(3200)  # nach der Startanimation
    print("Erster Start Tour:", fresh.evaluate("tourDialog.open"))
    fresh.screenshot(path="/tmp/tour.png")
    print("errors:", errs)
    b.close()
