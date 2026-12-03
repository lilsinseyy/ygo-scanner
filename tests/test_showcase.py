"""Vitrine: Kartenauswahl (wertvollste, seltenste, neueste, eigene), Freischaltungen,
Gestaltung wird gespeichert, Vorschau gezeichnet, Bild teilen."""
import os, json
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 360, "height": 780}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.route("https://**", lambda r: r.fulfill(status=404, body=""))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(300)
    entries = [
        {"id": "a", "name": "Blauäugiger w. Drache", "rarity": "Ultra Rare", "quantity": 30, "price": 24.5, "added": "2026-03-10T10:00:00.000Z"},
        {"id": "a2", "name": "Blauäugiger w. Drache", "rarity": "Common", "quantity": 1, "price": 2, "added": "2026-03-11T10:00:00.000Z"},
        {"id": "b", "name": "Dunkler Magier", "rarity": "Secret Rare", "quantity": 1, "price": 60, "added": "2026-11-10T10:00:00.000Z"},
        {"id": "c", "name": "Kuriboh", "rarity": "Common", "quantity": 2, "price": 30, "added": "2026-12-01T10:00:00.000Z"},
        {"id": "d", "name": "Exodia", "rarity": "Super Rare", "quantity": 1, "price": 8, "added": "2025-06-01T10:00:00.000Z"},
        {"id": "w", "name": "Wunsch", "collectionId": "wishlist", "quantity": 1, "price": 999, "added": "2026-12-02T10:00:00.000Z"},
    ]
    pg.evaluate(f"""localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)}));
      localStorage.setItem('ygo.intro', '1'); localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()))""")
    pg.reload(); pg.wait_for_timeout(700)

    names = "(pick) => showcaseCards({ ...showcaseSettings(), pick }).map(e => e.name)"
    print("Wertvollste:", pg.evaluate(f"({names})('value')"))
    print("Seltenste:", pg.evaluate(f"({names})('rare')"))
    print("Neueste:", pg.evaluate(f"({names})('newest')"))
    # 34 Karten, Wert über 250 €, eine Karte über 50 € – nur der Millennium-Rahmen (Rang) fehlt
    print("Rahmen frei:", pg.evaluate("SHOWCASE_FRAMES.filter(f => available(f, getProfile())).map(f => f.id)"))
    print("Gesperrt wird ersetzt:", pg.evaluate("save(SHOWCASE_KEY, { frame: 'millennium', layout: 'grid12', bg: 'velvet' }), [showcaseSettings().frame, showcaseSettings().layout]"))

    pg.click("#tab-sammlung"); pg.click("#viewValue"); pg.wait_for_timeout(300)
    pg.click("#showcaseOpen"); pg.wait_for_timeout(800)
    print("Dialog:", pg.evaluate("[showcaseDialog.open, showcasePreview.width, showcasePreview.height]"))
    print("Gesperrt angezeigt:", pg.evaluate("[...showcaseFrame.options].filter(o => o.disabled).map(o => o.textContent)"))
    print("Gehäuse:", pg.evaluate("[...showcaseCase.options].map(o => [o.value, o.disabled])"))
    print("Zähler:", pg.inner_text("#showcaseUnlocks"))
    painted = pg.evaluate("(() => { const d = showcasePreview.getContext('2d').getImageData(540, 60, 1, 1).data; return d[3] > 0 })()")
    print("Vorschau gemalt:", painted)

    pg.select_option("#showcaseFrame", "gold"); pg.select_option("#showcaseLayout", "grid4"); pg.select_option("#showcaseCase", "gold")
    pg.fill("#showcaseTitle", "Sinseyys Schätze"); pg.wait_for_timeout(200)
    pg.select_option("#showcasePick", "custom"); pg.wait_for_timeout(400)
    print("Eigene Auswahl:", pg.evaluate("!showcaseChoose.hidden"), pg.inner_text("#showcaseChooseInfo"))
    for cid in ["d", "c"]:
        pg.click(f'[data-showcase-card="{cid}"]'); pg.wait_for_timeout(150)
    print("Gewählt:", pg.evaluate("showcaseCards(showcaseSettings()).map(e => e.name)"), pg.inner_text("#showcaseChooseInfo"))
    for cid in ["a", "b", "a2"]:
        pg.click(f'[data-showcase-card="{cid}"]'); pg.wait_for_timeout(150)
    print("Voll:", pg.inner_text("#toast") if pg.locator("#toast").count() else "", pg.evaluate("showcaseSettings().custom.length"))
    pg.click('[data-showcase-card="c"]'); pg.wait_for_timeout(150)
    print("Abgewählt:", pg.evaluate("showcaseSettings().custom"))
    print("Gespeichert:", pg.evaluate("(({ pick, layout, frame, cabinet, title, prices }) => [pick, layout, frame, cabinet, title, prices])(load(SHOWCASE_KEY))"))

    pg.evaluate("""window.__shared = null; navigator.canShare = () => true;
      navigator.share = async (d) => { window.__shared = [d.files[0].name, d.files[0].type, d.files[0].size > 10000, d.title] }; 0""")
    pg.click("#showcaseShare"); pg.wait_for_timeout(1500)
    print("Geteilt:", pg.evaluate("window.__shared"))
    # 360 px breit: nichts ragt aus dem Dialog
    print("Passt:", pg.evaluate("showcaseDialog.scrollWidth <= showcaseDialog.clientWidth + 1"))
    b.close()
print("errors:", errs)
