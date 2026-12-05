"""Seltenheiten und alternative Artworks bleiben erhalten: eigene Einträge statt Zusammenlegen,
das erkannte oder gewählte Artwork in Ordner und Großansicht, Folie nach Seltenheit,
und ein zweiter Scan überschreibt nicht das Foto des ersten."""
import io

from PIL import Image
from playwright.sync_api import expect

from app import card_api

DM, DM_ALT, DM_ALT2 = 46986414, 46986415, 46986416  # Dunkler Magier: Standard und zwei alternative Artworks
POT = 55144522  # Topf der Gier: nur ein Artwork
CARDS = [
    {"id": DM, "name": "Dark Magician", "type": "Normal Monster", "card_images": [{"id": DM}, {"id": DM_ALT}, {"id": DM_ALT2}],
     "card_sets": [{"set_name": "Rarity Collection", "set_code": "RA01-EN001", "set_rarity": "Super Rare"},
                   {"set_name": "Rarity Collection", "set_code": "RA01-EN001", "set_rarity": "Secret Rare"}],
     "card_prices": [{"cardmarket_price": "1.00", "tcgplayer_price": "1.00"}]},
    {"id": POT, "name": "Pot of Greed", "type": "Spell Card", "card_images": [{"id": POT}]},
]
PHOTO_A = "data:image/jpeg;base64,/9j/ERSTES"
PHOTO_B = "data:image/jpeg;base64,/9j/ZWEITES"
CARD = "{ name: 'Dark Magician', cardId: 46986414, code: 'RA01-DE001', language: 'DE', edition: 'first', collectionId: 'main' }"
ENTRIES = "getCollection().map(e => [e.rarity, e.imageId, e.quantity])"


def photo_of(app, entry_id):
    """Foto eines Eintrags. Kein Warten nötig: IndexedDB beantwortet ein Lesen erst nach allen Schreib-
    vorgängen, die vorher angelegt wurden – genau darauf verlässt sich auch der Ordner."""
    return app.js(f"PhotoDB.get('{entry_id}')")


def jpeg(color):
    buf = io.BytesIO()
    Image.new("RGB", (59, 86), color).save(buf, "JPEG")
    return buf.getvalue()


def image_server(requests):
    """Kartenbilder: jede Bild-ID bekommt eine eigene Farbe; merkt sich, welche angefragt wurden."""
    def handle(route):
        image_id = int(route.request.url.rsplit("/", 1)[-1].split(".")[0])
        requests.append(image_id)
        route.fulfill(status=200, body=jpeg((image_id % 256, 80, 160)), headers={"Content-Type": "image/jpeg", "Access-Control-Allow-Origin": "*"})
    return handle


def test_seltenheiten_bekommen_eigene_eintraege(app):
    app.js(f"addToCollection({{ ...{CARD}, rarity: 'Super Rare' }})")
    app.js(f"addToCollection({{ ...{CARD}, rarity: 'Secret Rare' }})")
    assert app.js(ENTRIES) == [["Secret Rare", None, 1], ["Super Rare", None, 1]]
    # dieselbe Seltenheit (Groß-/Kleinschreibung egal) zählt weiter hoch
    app.js(f"addToCollection({{ ...{CARD}, rarity: 'super rare' }})")
    assert app.js(ENTRIES) == [["Secret Rare", None, 1], ["Super Rare", None, 2]]


def test_foto_des_ersten_scans_bleibt(app):
    # früher gescannt, Foto längst gespeichert – derselbe Druck noch einmal
    first = app.js(f"addToCollection({{ ...{CARD}, rarity: 'Super Rare', photo: '{PHOTO_A}' }})")
    assert photo_of(app, first["entryId"]) == PHOTO_A
    second = app.js(f"addToCollection({{ ...{CARD}, rarity: 'Super Rare', photo: '{PHOTO_B}' }})")
    assert second["entryId"] == first["entryId"]
    assert photo_of(app, first["entryId"]) == PHOTO_A
    # zwei Scans direkt hintereinander (Serien-Scan): auch dann bleibt das erste Foto
    quick = app.js(f"""[addToCollection({{ ...{CARD}, rarity: 'Ultra Rare', photo: '{PHOTO_A}' }}),
                         addToCollection({{ ...{CARD}, rarity: 'Ultra Rare', photo: '{PHOTO_B}' }})].map(r => r.entryId)""")
    assert quick[0] == quick[1]
    assert photo_of(app, quick[0]) == PHOTO_A
    # eine andere Seltenheit ist ein eigener Eintrag mit eigenem Foto
    other = app.js(f"addToCollection({{ ...{CARD}, rarity: 'Secret Rare', photo: '{PHOTO_B}' }})")
    assert photo_of(app, other["entryId"]) == PHOTO_B


def test_foto_ist_sofort_lesbar(app):
    # Der Ordner liest Fotos direkt nach dem Hinzufügen – das Speichern muss also vorher angelegt sein
    assert app.js(f"(() => {{ addPhotoIfMissing('neu', '{PHOTO_A}'); return PhotoDB.get('neu'); }})()") == PHOTO_A
    assert app.js(f"(() => {{ addPhotoIfMissing('neu', '{PHOTO_B}'); return PhotoDB.get('neu'); }})()") == PHOTO_A


def test_foto_bleibt_beim_hinzufuegen_ueber_den_dialog(app):
    first = app.js(f"addToCollection({{ ...{CARD}, rarity: 'Super Rare', photo: '{PHOTO_A}' }})")
    assert photo_of(app, first["entryId"]) == PHOTO_A
    app.js(f"openCardDialog({{ ...{CARD}, rarity: 'Super Rare', photo: '{PHOTO_B}' }})")
    app.page.click("#cardForm [type=submit]")
    assert app.js(ENTRIES) == [["Super Rare", None, 2]]
    assert photo_of(app, first["entryId"]) == PHOTO_A


def test_artwork_aus_der_bilderkennung(new_app):
    app = new_app(api=card_api(CARDS)).open()
    hints = "{ partial: null, extraText: '', edition: null, imageCandidates: [{ id: 46986414, imageId: %d, name: 'Dark Magician' }] }"
    for image_id in (DM_ALT, DM):  # erst ein alternatives Artwork, dann das Standard-Artwork
        app.js(f"session.scanHints = {hints % image_id}")
        app.js("lookupPrice('Dark Magician', 'EN')")
        app.wait("session.lastLookup?.name === 'Dark Magician'")
        assert app.js("session.lastLookup.imageId") == image_id
        app.js("addToCollection({ ...session.lastLookup, collectionId: 'main' })")
        app.js("session.lastLookup = null")
    # zwei Einträge; das Standard-Artwork wird als „kein alternatives“ (null) gespeichert
    # (Seltenheit leer: ohne Set-Code lässt sie sich nicht bestimmen)
    assert app.js(ENTRIES) == [["", None, 1], ["", DM_ALT, 1]]


def test_ordner_und_grossansicht_zeigen_das_artwork(new_app):
    requests = []
    app = new_app()
    app.context.route("https://images.ygoprodeck.com/**", image_server(requests))
    app.open({"ygo.collection": [{"id": "x", "name": "Dark Magician", "cardId": DM, "imageId": DM_ALT, "rarity": "Secret Rare", "quantity": 1}],
              "ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    app.tab("sammlung")
    app.page.click("#viewBinder")
    app.wait("document.querySelector('#binderGrid .pocket[data-id=\"x\"] img')")
    assert requests == [DM_ALT]
    binder_src = app.js("document.querySelector('#binderGrid .pocket[data-id=\"x\"] img').src")
    app.page.click("#binderGrid .pocket[data-id='x']")
    expect(app.page.locator("#cardViewer")).to_be_visible()
    app.wait("document.getElementById('cardViewerImg').src.startsWith('data:')")
    assert app.js("document.getElementById('cardViewerImg').src") == binder_src
    assert requests == [DM_ALT]  # das Standard-Artwork wurde nie geladen


def test_artwork_auswahl_im_dialog(new_app):
    requests = []
    app = new_app(api=card_api(CARDS))
    app.context.route("https://images.ygoprodeck.com/**", image_server(requests))
    app.open({"ygo.collection": [{"id": "dm", "name": "Dark Magician", "cardId": DM, "quantity": 1},
                                 {"id": "pot", "name": "Pot of Greed", "cardId": POT, "quantity": 1}],
              "ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    pg = app.page
    buttons = pg.locator("#fArtworks button")
    pressed = "[...document.querySelectorAll('#fArtworks button')].map(b => [Number(b.dataset.image), b.getAttribute('aria-pressed')])"

    def edit(entry_id):
        app.js(f"openCardDialog(getCollection().find(e => e.id === '{entry_id}'), '{entry_id}')")

    edit("dm")
    expect(buttons).to_have_count(3)
    expect(pg.locator(".artwork-field")).to_be_visible()
    assert app.js(pressed) == [[DM, "true"], [DM_ALT, "false"], [DM_ALT2, "false"]]
    app.wait("[...document.querySelectorAll('#fArtworks img')].every(i => i.src.startsWith('data:'))")  # Vorschaubilder geladen
    pg.click(f"#fArtworks button[data-image='{DM_ALT2}']")
    assert app.js(pressed) == [[DM, "false"], [DM_ALT, "false"], [DM_ALT2, "true"]]
    pg.click("#cardForm [type=submit]")
    assert app.js("getCollection().find(e => e.id === 'dm').imageId") == DM_ALT2

    # wieder öffnen: die Wahl ist markiert; zurück auf Standard speichert null
    edit("dm")
    expect(buttons).to_have_count(3)
    assert app.js(pressed)[2] == [DM_ALT2, "true"]
    pg.click(f"#fArtworks button[data-image='{DM}']")
    pg.click("#cardForm [type=submit]")
    assert app.js("getCollection().find(e => e.id === 'dm').imageId") is None

    # Speichern und sofort wieder öffnen: das verzögerte close-Ereignis darf den neuen Dialog nicht zurücksetzen
    app.js("(() => { openCardDialog(getCollection().find(e => e.id === 'dm'), 'dm'); "
           "document.querySelector('#cardForm [type=submit]').click(); "
           "openCardDialog(getCollection().find(e => e.id === 'dm'), 'dm'); })()")
    expect(buttons).to_have_count(3)
    pg.click(f"#fArtworks button[data-image='{DM_ALT}']")
    pg.click("#cardForm [type=submit]")
    assert app.js("getCollection().map(e => [e.id, e.imageId])") == [["dm", DM_ALT], ["pot", None]]  # bearbeitet, kein neuer Eintrag

    # Karte mit nur einem Artwork: keine Auswahl
    with pg.expect_response(lambda r: f"id={POT}" in r.url):
        edit("pot")
    expect(buttons).to_have_count(0)
    expect(pg.locator(".artwork-field")).to_be_hidden()


def test_folie_nach_seltenheit(new_app):
    rarities = ["Common", "Rare", "Super Rare", "Ultra Rare", "Secret Rare", "Starlight Rare", "Quarter Century Secret Rare"]
    collection = [{"id": f"r{i}", "name": f"Karte {i}", "rarity": r, "quantity": 1} for i, r in enumerate(rarities)]
    collection.append({"id": "ohne-bild", "name": "Ohne Bild", "rarity": "Secret Rare", "quantity": 1})
    foils = """Object.fromEntries([...document.querySelectorAll('#binderGrid .pocket[data-id]')]
      .map(p => [p.dataset.id, p.querySelector('.pocket-foil')?.dataset.foil ?? 'keine']))"""
    for motion, animation in (("no-preference", "pocket-foil"), ("reduce", "none")):
        app = new_app(reduced_motion=motion).open({"ygo.collection": collection, "ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
        for i in range(len(rarities)):
            app.js(f"PhotoDB.set('r{i}', '{PHOTO_A}')")
        app.tab("sammlung")
        app.page.click("#viewBinder")
        app.wait("document.querySelectorAll('#binderGrid .pocket img').length === 7")
        assert app.js(foils) == {"r0": "keine", "r1": "keine", "r2": "holo", "r3": "holo", "r4": "secret", "r5": "secret", "r6": "secret",
                                 "ohne-bild": "keine"}
        assert app.js("getComputedStyle(document.querySelector('.pocket-foil'), '::before').animationName") == animation


def test_ordnerseiten_scan_behaelt_artwork_und_foto(app):
    first = app.js(f"addToCollection({{ ...{CARD}, code: '', rarity: 'Super Rare', imageId: {DM_ALT}, photo: '{PHOTO_A}' }})")
    assert photo_of(app, first["entryId"]) == PHOTO_A  # Foto ist gespeichert, bevor die Ordnerseite gescannt wird
    app.js(f"""pageScan.results = [{{ n: 1, photo: '{PHOTO_B}', name: 'Dark Magician', code: null, source: '', selected: true, empty: false,
      cardId: {DM}, imageId: {DM_ALT}, rarity: 'Super Rare', language: 'DE', edition: 'first', price: null, priceKind: '' }}];
      els.psTarget.value = 'main'; els.psAdd.click()""")
    app.wait("getCollection()[0].quantity === 2")
    assert app.js(ENTRIES) == [["Super Rare", DM_ALT, 2]]
    assert photo_of(app, first["entryId"]) == PHOTO_A
