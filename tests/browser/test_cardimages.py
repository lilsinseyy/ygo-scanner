"""Offizielle Kartenbilder (einmal laden, dann gespeichert), Umschalter im Ordner,
automatisch verbesserte eigene Fotos (freistellen, geraderücken, aufhellen)."""
import io
import json

from PIL import Image, ImageDraw
from playwright.sync_api import expect


def jpeg(color):
    im = Image.new("RGB", (421, 614), color)
    ImageDraw.Draw(im).rectangle((40, 100, 380, 400), fill=(240, 240, 240))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85)
    return buf.getvalue()


IMAGES = {46986414: jpeg((90, 40, 140)), 55144522: jpeg((20, 140, 120)), 89631139: jpeg((200, 120, 40))}
STORAGE = {"ygo.collection": [
    {"id": "a", "name": "Dunkler Magier", "cardId": 46986414, "quantity": 1},
    {"id": "b", "name": "Topf der Gier", "cardId": 55144522, "quantity": 2},
    {"id": "c", "name": "Blauäugiger w. Drache", "cardId": 89631139, "quantity": 1},
    {"id": "d", "name": "Ohne ID", "quantity": 1},
], "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}
# welches Bild steckt in welcher Ordnertasche: eigen, offiziell oder keins
POCKETS = """[...document.querySelectorAll('#binderGrid .pocket')].filter(p => p.dataset.id).map(p => {
  const i = p.querySelector('img'); return [p.dataset.id, i ? (i.src.includes('EIGENES') ? 'eigen' : 'offiziell') : 'keins'] })"""
OFFICIAL = [["a", "offiziell"], ["b", "offiziell"], ["c", "offiziell"], ["d", "keins"]]


def test_offizielle_bilder_einmal_laden(new_app):
    requests = []

    def images(route):
        cid = int(route.request.url.rsplit("/", 1)[-1].split(".")[0])
        requests.append(cid)
        if cid not in IMAGES:
            return route.fulfill(status=404, body="")
        route.fulfill(status=200, body=IMAGES[cid], headers={"Content-Type": "image/jpeg", "Access-Control-Allow-Origin": "*"})

    app = new_app()
    app.context.route("https://images.ygoprodeck.com/**", images)
    app.open(STORAGE)
    pg = app.page
    app.js("PhotoDB.set('a', 'data:image/jpeg;base64,/9j/EIGENES')")
    pockets = lambda: sorted(app.js(POCKETS))

    app.tab("sammlung")
    pg.click("#viewBinder")
    assert app.js("cardImageMode()") == "official"
    expect(pg.locator("#binderImageSwitch [data-img='official']")).to_have_attribute("aria-pressed", "true")
    # solange ein offizielles Bild noch lädt, steht vorübergehend das eigene Foto da – auf das Ende warten
    app.wait(f"JSON.stringify({POCKETS}.sort()) === {json.dumps(json.dumps(OFFICIAL, separators=(',', ':')))}", timeout=15_000)
    assert pockets() == OFFICIAL
    assert sorted(requests) == [46986414, 55144522, 89631139]
    assert app.js("CardImageDB.count()") == 3

    pg.click("#binderImageSwitch [data-img='own']")
    app.wait("[...document.querySelectorAll('#binderGrid .pocket img')].some(i => i.src.includes('EIGENES'))")
    assert pockets() == [["a", "eigen"], ["b", "offiziell"], ["c", "offiziell"], ["d", "keins"]]
    pg.click("#binderImageSwitch [data-img='official']")

    # Neustart: Bilder kommen aus dem Speicher, kein neuer Abruf
    before = len(requests)
    app.reload()
    app.tab("sammlung")
    pg.click("#viewBinder")
    app.wait("document.querySelectorAll('#binderGrid .pocket img').length === 3")
    assert pockets() == OFFICIAL
    assert len(requests) == before


def test_eigenes_foto_wird_verbessert(app):
    # schräge, dunkle Karte auf dunklem Tisch
    w, h, mean, corner = app.js("""(async () => {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 1600; const g = c.getContext('2d');
      g.fillStyle = 'rgb(14,12,10)'; g.fillRect(0, 0, 1200, 1600);
      g.save(); g.translate(600, 800); g.rotate(4 * Math.PI / 180);
      g.fillStyle = 'rgb(70,60,48)'; g.fillRect(-412, -600, 824, 1200);
      g.fillStyle = 'rgb(40,35,30)'; g.fillRect(-340, -480, 680, 640);
      g.fillStyle = 'rgb(95,90,80)'; g.fillRect(-340, 240, 680, 300); g.restore();
      const url = enhanceCardPhoto(c, null, { side: 1600, q: 0.9 });
      const img = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = url; });
      const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const kc = k.getContext('2d'); kc.drawImage(img, 0, 0);
      const d = kc.getImageData(0, 0, k.width, k.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
      return [img.width, img.height, Math.round(s / (d.length / 4)), kc.getImageData(5, 5, 1, 1).data[0]] })()""")
    assert 0.68 <= w / h <= 0.70, "Kartenformat 59 × 86"
    assert mean >= 75, "aufgehellt"
    assert corner > 40, "Ecke ist Karte, nicht Tisch – also freigestellt"
