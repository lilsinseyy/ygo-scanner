"""Fotoqualität: Kamera in 4K, Fotos je nach Einstellung verkleinert, Ordnerfoto in voller
Qualität, Backups mit kleineren Fotos, Einstellung."""
import base64

from playwright.sync_api import expect

# Bildgröße eines Data-URLs
SIZE = "(u) => new Promise((r) => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = u })"
# großes Testbild (3000×4000) mit vielen Details, damit das JPEG realistisch groß wird
BIG = """(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 4000; const g = c.getContext('2d');
  for (let i = 0; i < 4000; i++) { g.fillStyle = `hsl(${i % 360},70%,${30 + (i * 7) % 40}%)`; g.fillRect((i * 97) % 3000, (i * 131) % 4000, 60, 60); }
  window.__big = c; return c.toDataURL('image/jpeg', 0.9).split(',')[1] })()"""


def test_fotoqualitaet(new_app):
    app = new_app().open({"ygo.lastBackup": "2026-12-01T00:00:00.000Z", "ygo.collection": [{"id": "a", "name": "Testkarte", "quantity": 1}]})
    pg = app.page
    assert app.js("[CAMERA_SIZE.width.ideal, CAMERA_SIZE.height.ideal]") == [3840, 2160]
    big = base64.b64decode(app.js(BIG))
    for quality, size in [("standard", [540, 720]), ("high", [1200, 1600]), ("max", [2880, 3840])]:
        app.js(f"save(PHOTO_QUALITY_KEY, '{quality}')")
        assert app.js(f"({SIZE})(encodePhoto(window.__big))") == size, quality
        assert app.js("isPhoto(encodePhoto(window.__big))")

    # Ordnerfoto in höchster Qualität
    app.js("save(PHOTO_QUALITY_KEY, 'max')")
    app.tab("sammlung")
    pg.click("#viewBinder")
    with pg.expect_file_chooser() as chooser:
        app.js("startBinderPhoto('a')")
    chooser.value.set_files(files=[{"name": "big.jpg", "mimeType": "image/jpeg", "buffer": big}])
    app.wait("PhotoDB.get('a').then(Boolean)")
    assert app.js(f"PhotoDB.get('a').then({SIZE})") == [2880, 3840]

    # Backups verkleinern: Datei 1200 px, interne Android-Sicherung 600 px
    assert app.js(f"""(async () => {{ const b = await withPhotos(buildBackup()); const i = await withPhotos(buildBackup(), INTERNAL_PHOTO_SIDE);
      return [await ({SIZE})(b.photos.a), await ({SIZE})(i.photos.a)] }})()""") == [[1200, 1600], [450, 600]]

    app.tab("einstellungen")
    expect(pg.locator("#photoQuality")).to_have_value("max")
    expect(pg.locator("#photoQualityInfo")).to_contain_text("Gilt für neue Fotos")
    pg.select_option("#photoQuality", "standard")
    assert app.js("photoQuality().id") == "standard"
