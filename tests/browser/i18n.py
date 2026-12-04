"""Mehrsprachigkeit: Handysprache wird erkannt, Texte und Zahlenformat wechseln,
Sprachwahl in den Einstellungen, Kartensuche in der App-Sprache, kein deutscher Rest."""
import os, json, re
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

ENTRIES = [{"id": "a", "name": "Blue-Eyes White Dragon", "code": "LOB-EN001", "rarity": "Ultra Rare", "quantity": 2, "price": 24.5, "added": "2026-03-10T10:00:00.000Z"}]
GERMAN = re.compile(r"[äöüÄÖÜß]|\b(und|der|die|nicht|mit|Karte|Karten|Sammlung|noch|keine?|für|auf|wird)\b")
errs = []


def page_for(b, locale):
    ctx = b.new_context(locale=locale, viewport={"width": 390, "height": 844}, service_workers="block")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(ENTRIES)}));
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(900)
    return pg


def german_left(pg):
    texts = pg.evaluate("""() => { const out = new Set(); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement.closest('script, style, [data-no-i18n]')) continue;
        const t = n.nodeValue.trim(); if (t) out.add(t); }
      document.querySelectorAll('[placeholder], [title], [aria-label]').forEach((e) => ['placeholder', 'title', 'aria-label']
        .forEach((a) => { const v = e.getAttribute(a); if (v) out.add(v); }));
      return [...out]; }""")
    return [t for t in texts if GERMAN.search(t)]


with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)

    # Englisches Handy
    pg = page_for(b, "en-US")
    pg.evaluate("document.querySelector('#tour')?.close?.()")
    print("Sprache:", pg.evaluate("[LANG, document.documentElement.lang, LOCALE]"))
    print("Texte:", pg.evaluate("[document.querySelector('#viewBinder').textContent, _t('Karte hinzufügen'), pl(3, 'Karte', 'Karten'), pl(2, 'Booster', 'Booster')]"))
    print("Platzhalter:", pg.evaluate("[_t('„{0}“ zu „{1}“ hinzugefügt.', 'A', 'B'), _tn(1, '{0} Preis aktualisiert', '{0} Preise aktualisiert'), _tn(4, '{0} Preis aktualisiert', '{0} Preise aktualisiert')]"))
    print("Euro:", pg.evaluate("euro.format(1234.5)"))
    print("Kartensprache:", pg.evaluate("[document.getElementById('language').value, CONFIG.ocrLanguages.join('+')]"))
    pg.click("#tab-sammlung"); pg.wait_for_timeout(300)
    pg.click("#viewBinder"); pg.wait_for_timeout(500)
    pg.click("#tab-decks"); pg.wait_for_timeout(200)
    pg.click("#tab-handel"); pg.wait_for_timeout(200)
    pg.click("#tab-spielen"); pg.wait_for_timeout(200)
    pg.click("#tab-einstellungen"); pg.wait_for_timeout(200)
    left = german_left(pg)
    print("Deutsche Reste:", len(left), left[:5])

    # Umstellen in den Einstellungen → Französisch
    pg.evaluate("setAppLanguage('fr')"); pg.wait_for_timeout(1200)
    print("Umgestellt:", pg.evaluate("[LANG, document.getElementById('appLanguage').value, document.getElementById('language').value, euro.format(1234.5)]"))
    print("Französisch:", pg.evaluate("[document.querySelector('#viewBinder').textContent, pl(1, 'Karte', 'Karten'), pl(2, 'Karte', 'Karten')]"))
    pg.context.close()

    # Weitere Sprachen, Lëtzebuergesch und unbekannte Sprache
    for loc in ["it-IT", "es-ES", "pt-PT", "lb-LU", "nl-NL"]:
        pg = page_for(b, loc)
        left = german_left(pg) if loc[:2] in ('it', 'es', 'pt') else []
        print(loc + ":", pg.evaluate("[LANG, document.querySelector('#viewBinder').textContent, _t('Karte hinzufügen')]"), "| deutsche Reste:", len(left) if loc[:2] in ('it', 'es', 'pt') else '-', left[:5])
        pg.context.close()

    # Deutsch bleibt Deutsch
    pg = page_for(b, "de-DE")
    print("Deutsch:", pg.evaluate("[LANG, document.querySelector('#viewBinder').textContent, pl(2, 'Booster', 'Booster'), euro.format(1234.5)]"))
    b.close()
print("errors:", errs)
