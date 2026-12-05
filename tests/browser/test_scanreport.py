"""„Falsch erkannt?“-Bericht: erscheint nach dem Scan, enthält Foto, gelesene Texte,
Set-Code, Bilderkennung und die richtige Karte; wird als Datei geteilt (nichts automatisch)."""
import base64
import json

from playwright.sync_api import expect

from app import SMALL_PHONE

# Texterkennung liefert einen unsicheren Code (O statt 0), Teilen und Datei nachgestellt
NATIVE = """window.Capacitor = { isNativePlatform: () => true, Plugins: {
  CardOcr: { recognize: async () => ({ width: 815, height: 1157, text: 'BLAUÄUGIGER\\nSGX1-DE5O1',
    lines: [{ text: 'BLAUÄUGIGER W. DRACHE', x: 60, y: 80, w: 560, h: 40 }, { text: 'SGX1-DE5O1', x: 600, y: 1000, w: 130, h: 20 }] }) },
  Share: { share: async (o) => { window.__shared = o } },
  Filesystem: { writeFile: async (o) => { window.__file = o; return { uri: 'file://x' } } } } };"""
IMAGE = """(() => { const c = document.createElement('canvas'); c.width = 815; c.height = 1157; const g = c.getContext('2d');
  g.fillStyle = '#c8a050'; g.fillRect(0, 0, 815, 1157); g.fillStyle = '#2b5aa0'; g.fillRect(60, 200, 695, 620);
  return c.toDataURL('image/png').split(',')[1] })()"""


def test_falsch_erkannt_bericht(new_app):
    app = new_app(init=NATIVE, viewport=SMALL_PHONE).open({"ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    pg = app.page
    report_button = pg.locator("#scanReport")
    expect(report_button).to_be_hidden()  # erst nach einem Scan

    pg.set_input_files("#imageInput", files=[{"name": "scan.png", "mimeType": "image/png", "buffer": base64.b64decode(app.js(IMAGE))}])
    expect(report_button).to_be_visible(timeout=15_000)
    report_button.click()
    expect(pg.locator("#scanReportDialog")).to_be_visible()
    expect(pg.locator("#scanReportSummary")).to_have_text("Erkannt: BLAUÄUGIGER W. DRACHE (über Texterkennung, unsicher)")
    pg.fill("#scanReportName", "SGX1-DES01")
    pg.fill("#scanReportNote", "Skill-Karte, Holo")
    pg.click("#scanReportSend")
    file = app.wait("window.__file")
    assert file["path"].startswith("ygo-scanbericht-") and file["path"].endswith(".json")
    report = json.loads(file["data"])
    assert report["app"] == app.js("APP_VERSION")
    assert report["native"] is True
    assert (report["recognized"]["setCode"]["full"], report["recognized"]["setCode"]["alt"]) == ("SGX1-DE501", None)
    assert (report["correct"], report["comment"]) == ("SGX1-DES01", "Skill-Karte, Holo")
    assert report["ocr"]["engine"] == "mlkit"
    assert [line["text"] for line in report["ocr"]["lines"]] == ["BLAUÄUGIGER W. DRACHE", "SGX1-DE5O1"]
    assert report["photo"].startswith("data:image/jpeg;base64,") and len(report["photo"]) > 1000
    app.wait("window.__shared")  # zum Teilen angeboten, nicht automatisch verschickt
    expect(pg.locator("#scanReportDialog")).to_be_hidden()

    # ohne Foto
    app.js("window.__file = null")
    report_button.click()
    pg.uncheck("#scanReportPhoto")
    pg.click("#scanReportSend")
    assert json.loads(app.wait("window.__file")["data"])["photo"] is None
