"""Kamera: Rückkamera mit Licht beim ersten Start suchen, Licht, Belichtung (normal und „extra dunkel“
über die Belichtungszeit), Kamera wechseln, Aufnahme als Foto in voller Auflösung, Fehlerfälle.
Die Kameras sind nachgebildet: ein Canvas als Videobild, Fähigkeiten wie bei Chrome auf Android."""
import json

from playwright.sync_api import expect

from app import SMALL_PHONE

# zwei Rückkameras: A ohne Licht (vom Browser zuerst gewählt), B mit Licht und Belichtungsreglern
CAMERAS = """
window.__constraints = []; window.__opened = [];
const DEVICES = [
  { deviceId: 'camA', kind: 'videoinput', label: 'camera 0, facing back', groupId: 'g' },
  { deviceId: 'camB', kind: 'videoinput', label: 'camera 2, facing back', groupId: 'g' },
];
const CAPS = {
  camA: {},
  camB: { torch: true, exposureCompensation: { min: -2, max: 2, step: 0.5 }, exposureMode: ['continuous', 'manual'],
          exposureTime: { min: 1, max: 1000 } },
};
const FAIL = %s;
navigator.mediaDevices.enumerateDevices = async () => DEVICES;
navigator.mediaDevices.getUserMedia = async ({ video }) => {
  if (FAIL) throw new DOMException('nein', FAIL);
  const id = video.deviceId?.exact ?? 'camA';
  window.__opened.push(id);
  const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
  const g = c.getContext('2d');
  const draw = () => { g.fillStyle = '#334'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#c8a050'; g.fillRect(500, 120, 280, 410); };
  draw(); setInterval(draw, 100);
  const stream = c.captureStream(10);
  const track = stream.getVideoTracks()[0];
  track.getCapabilities = () => CAPS[id];
  track.getSettings = () => ({ deviceId: id, exposureTime: 160, iso: 200 });
  track.applyConstraints = async (c) => { window.__constraints.push(c.advanced[0]); };
  return stream;
};
// Foto in voller Auflösung (doppelt so groß wie das Videobild)
window.ImageCapture = class { constructor(track) { this.track = track; }
  async getPhotoCapabilities() { return { fillLightMode: ['off', 'flash'] }; }
  async takePhoto(settings) { window.__photoSettings = settings; const c = new OffscreenCanvas(2560, 1440); const g = c.getContext('2d');
    g.fillStyle = '#334'; g.fillRect(0, 0, 2560, 1440); g.fillStyle = '#c8a050'; g.fillRect(1000, 240, 560, 820);
    return c.convertToBlob({ type: 'image/jpeg' }); } };
"""


def camera_app(new_app, fail=None):
    return new_app(init=CAMERAS % json.dumps(fail), viewport=SMALL_PHONE).open({"ygo.lastBackup": "2026-12-01T00:00:00.000Z"})


def last_constraint(app):
    return app.wait("window.__constraints.length && window.__constraints.at(-1)")


def test_kamera_mit_licht_belichtung_und_aufnahme(new_app):
    app = camera_app(new_app)
    pg = app.page
    status = pg.locator("#statusText")
    pg.click("#startCamera")

    # erste Kamera hat kein Licht → die mit Licht wird gesucht und gemerkt
    expect(pg.locator("#startCamera")).to_have_attribute("aria-pressed", "true")
    expect(pg.locator("#torchButton")).to_be_visible()
    assert app.js("window.__opened") == ["camA", "camB"]
    assert app.js("load('ygo.camera')") == "camB"
    expect(pg.locator("#cameraSelect option")).to_have_count(2)
    expect(pg.locator("#cameraSelect")).to_have_value("camB")
    expect(status).to_have_text("Kamera aktiv")

    pg.click("#torchButton")
    assert last_constraint(app) == {"torch": True}
    expect(pg.locator("#torchButton")).to_have_text("Licht aus")

    # Belichtung: Kamerabereich −2…+2 und dank Belichtungszeit 4 Stufen extra dunkel
    expect(pg.locator("#exposureBox")).to_be_visible()
    assert app.js("[exposureSlider.min, exposureSlider.max, exposureSlider.step]") == ["-6", "2", "0.5"]

    def slide(value):
        app.js(f"exposureSlider.value = '{value}'; exposureSlider.dispatchEvent(new Event('input'))")

    slide(-1)
    expect(pg.locator("#exposureValue")).to_have_text("−1")
    app.wait("window.__constraints.at(-1).exposureCompensation === -1")
    slide(-4)
    expect(pg.locator("#exposureValue")).to_have_text("−4 extra")
    app.wait("window.__constraints.at(-1).exposureMode === 'manual'")
    assert last_constraint(app) == {"exposureMode": "manual", "exposureTime": 10, "iso": 200}  # 160 / 2⁴
    assert app.js("load('ygo.exposure')") == {"camB": -4}
    pg.click("#exposureAuto")
    expect(pg.locator("#exposureValue")).to_have_text("0 (Auto)")

    # Aufnahme: Foto in voller Auflösung, ohne Blitz
    pg.click("#scanButton")
    app.wait("session.lastCaptureInfo")
    assert app.js("session.lastCaptureInfo").startswith("Foto ")
    assert app.js("window.__photoSettings") == {"fillLightMode": "off"}
    app.wait("!session.busy")

    # andere Kamera wählen
    pg.select_option("#cameraSelect", "camA")
    expect(status).to_have_text("Kamera gewechselt")
    assert app.js("load('ygo.camera')") == "camA"

    # anderer Bereich → Kamera aus
    app.tab("sammlung")
    app.tab("scan")
    expect(pg.locator("#startCamera")).to_have_attribute("aria-pressed", "false")
    expect(pg.locator("#scanButton")).to_be_disabled()


def test_gespeicherte_kamera_wird_direkt_genommen(new_app):
    app = new_app(init=CAMERAS % "null").open({"ygo.camera": "camB", "ygo.exposure": {"camB": -1.5}})
    app.page.click("#startCamera")
    expect(app.page.locator("#exposureValue")).to_have_text("−1,5")  # pro Kamera gemerkt
    assert app.js("window.__opened") == ["camB"]


def test_kamera_verweigert(new_app):
    app = camera_app(new_app, fail="NotAllowedError")
    app.page.click("#startCamera")
    expect(app.page.locator("#statusText")).to_have_text("Kamerafehler")
    expect(app.page.locator("#details")).to_have_text("Zugriff verweigert. Erlaube die Kamera in den Browser-Einstellungen.")


def test_keine_kamera(new_app):
    app = camera_app(new_app, fail="NotFoundError")
    app.page.click("#startCamera")
    expect(app.page.locator("#details")).to_have_text("Keine Kamera gefunden.")


def test_upload_nur_bilder(app):
    app.page.set_input_files("#imageInput", files=[{"name": "notiz.txt", "mimeType": "text/plain", "buffer": b"hallo"}])
    expect(app.page.locator("#statusText")).to_have_text("Ungültige Datei")
