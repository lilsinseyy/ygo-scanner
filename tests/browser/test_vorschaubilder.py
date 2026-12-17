"""Vorschaubilder in der Sammlungsliste: dasselbe Bild wie im Ordner, erst geladen, wenn die Zeile
ins Bild kommt, kein Flackern beim Neuzeichnen, Antippen öffnet die Großansicht."""
import io

from PIL import Image
from playwright.sync_api import expect

COUNT = 40


def jpeg(shade):
    buf = io.BytesIO()
    Image.new("RGB", (421, 614), (shade, 60, 120)).save(buf, "JPEG", quality=80)
    return buf.getvalue()


# 40 Karten mit offiziellem Bild (IDs 1000 …) und eine ohne – nach Namen sortiert steht sie zuletzt
STORAGE = {"ygo.collection": [{"id": f"k{i:02d}", "name": f"Karte {i:02d}", "cardId": 1000 + i, "quantity": 1, "added": f"2026-11-{1 + i % 28:02d}T10:00:00.000Z"}
                              for i in range(COUNT)] + [{"id": "ohne", "name": "Zz ohne Bild", "quantity": 1, "added": "2026-10-01T10:00:00.000Z"}],
           "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}
# welche Zeile zeigt welches Bild: offiziell (Bild-ID), eigen oder keins
THUMBS = """[...document.querySelectorAll('#collectionList .entry-thumb')].map((t) => {
  const img = t.querySelector('img'); return [t.dataset.id, !img ? 'keins' : img.src.includes('EIGENES') ? 'eigen' : 'offiziell']; })"""


def open_list(new_app, requests):
    def images(route):
        cid = int(route.request.url.rsplit("/", 1)[-1].split(".")[0])
        requests.append(cid)
        route.fulfill(status=200, body=jpeg(cid % 200), headers={"Content-Type": "image/jpeg", "Access-Control-Allow-Origin": "*"})

    app = new_app()
    app.context.route("https://images.ygoprodeck.com/**", images)
    app.open(STORAGE)
    app.tab("sammlung")
    app.page.click("#filterToggle")
    app.page.select_option("#sortCollection", "name")
    app.page.click("#filterToggle")
    return app


def test_bilder_kommen_erst_wenn_die_zeile_ins_bild_kommt(new_app):
    requests = []
    app = open_list(new_app, requests)
    pg = app.page
    first = pg.locator("#collectionList .entry-thumb").first
    expect(first.locator("img")).to_be_visible()
    loaded = len(set(requests))
    assert 0 < loaded < COUNT, f"nur Zeilen in Bildschirmnähe laden ({loaded} von {COUNT})"
    # Zeile für Zeile nach unten scrollen: die übrigen kommen nach, die Karte ohne Bild bleibt beim Platzhalter
    pg.mouse.move(180, 400)
    while not app.js("document.querySelector('#collectionList .entry-thumb[data-id=ohne]').getBoundingClientRect().bottom < innerHeight"):
        pg.mouse.wheel(0, 300)
        pg.wait_for_timeout(80)
    app.wait(f"document.querySelectorAll('#collectionList .entry-thumb img').length === {COUNT}", timeout=30_000)
    assert sorted(set(requests)) == [1000 + i for i in range(COUNT)]
    assert dict(app.js(THUMBS))["ohne"] == "keins"
    # Vorschaubild links, Text und Knopfzeile daneben
    row = pg.locator("#collectionList .card-entry").first
    thumb, info, actions = (row.locator(s).bounding_box() for s in [".entry-thumb", ".card-info", ".card-actions"])
    assert thumb["x"] + thumb["width"] <= info["x"] and thumb["x"] + thumb["width"] <= actions["x"]
    assert abs(thumb["height"] / thumb["width"] - 86 / 59) < 0.03, "Kartenformat"


def test_eigenes_foto_je_nach_einstellung(new_app):
    app = open_list(new_app, [])
    pg = app.page
    app.js("PhotoDB.set('k00', 'data:image/jpeg;base64,/9j/EIGENES')")
    expect(pg.locator("#collectionList .entry-thumb").first.locator("img")).to_be_visible()
    assert dict(app.js(THUMBS))["k00"] == "offiziell"
    pg.click("#viewBinder")
    pg.click("#binderImageSwitch [data-img='own']")
    pg.click("#viewList")
    app.wait("document.querySelector('#collectionList .entry-thumb img')?.src.includes('EIGENES')")
    # die zweite Karte hat kein eigenes Foto: ihr offizielles Bild (Downloads sind gedrosselt, also warten)
    app.wait("document.querySelector('#collectionList .entry-thumb[data-id=k01] img')")
    assert dict(app.js(THUMBS))["k01"] == "offiziell", "ohne eigenes Foto bleibt das offizielle"


def test_kein_flackern_beim_neuzeichnen(new_app):
    app = open_list(new_app, [])
    pg = app.page
    app.wait("[...document.querySelectorAll('#collectionList .entry-thumb')].slice(0, 5).every((t) => t.querySelector('img'))")
    # jede Änderung, die der Browser zeichnen könnte, mitschreiben: wie viele der ersten fünf Zeilen ohne Bild
    app.js("""window.__empty = []; new MutationObserver(() => window.__empty.push(
      [...document.querySelectorAll('#collectionList .entry-thumb')].slice(0, 5).filter((t) => !t.querySelector('img')).length))
      .observe(document.querySelector('#collectionList'), { childList: true, subtree: true })""")
    pg.locator("#collectionList .card-entry").first.locator("button[data-action='inc']").click()
    app.wait("getCollection().find((e) => e.id === 'k00').quantity === 2")
    pg.wait_for_timeout(300)
    assert app.js("window.__empty.length") > 0, "die Liste wurde neu gezeichnet"
    assert set(app.js("window.__empty")) == {0}


def test_antippen_oeffnet_die_grossansicht(new_app):
    app = open_list(new_app, [])
    pg = app.page
    pg.locator("#collectionList .entry-thumb[data-id='k03']").click()
    expect(pg.locator("#cardViewer")).to_be_visible()
    expect(pg.locator("#cardViewerName")).to_have_text("Karte 03")
    # blättern geht durch die Liste in ihrer Reihenfolge
    pg.click("#cardViewerNext")
    expect(pg.locator("#cardViewerName")).to_have_text("Karte 04")
    expect(pg.locator("#collectionList .entry-thumb").first).to_have_attribute("aria-label", "„Karte 00“ groß ansehen")
