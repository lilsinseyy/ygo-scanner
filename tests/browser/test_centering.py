"""Grading-Check: Zentrierung auch bei schräg fotografierten Karten, Linien feinjustieren
(Lupe), Ecken-Modus zum Geradeziehen, unklare Bilder."""
import re

import pytest
from playwright.sync_api import expect

# Karte 590×860: Rand links 20, rechts 40 (= 67/33), oben und unten 25 (= 50/50)
DRAW = """([rot, skew]) => { const c = document.createElement('canvas'); c.width = 1200; c.height = 1500; const g = c.getContext('2d');
  g.fillStyle = '#151515'; g.fillRect(0, 0, 1200, 1500);
  g.translate(600, 750); g.rotate(rot * Math.PI / 180); g.transform(1, 0, skew, 1, 0, 0); g.translate(-295, -430);
  g.fillStyle = '#caa24e'; g.fillRect(0, 0, 590, 860); g.fillStyle = '#2b5aa0'; g.fillRect(20, 25, 530, 810);
  g.fillStyle = '#e8e0c8'; g.fillRect(60, 120, 450, 400);
  session.lastScanFull = c.toDataURL('image/jpeg', 0.95); }"""


def open_grading(app):
    app.tab("scan")
    app.page.click("#sub-echtheit")


def measure(app, rot, skew):
    app.js(DRAW, [rot, skew])
    app.js("grading.sides.front = null")
    app.page.click("#viewAuth")
    app.page.click("#viewGrading")
    assert app.wait("grading.sides.front?.mode") == "lines"
    text = app.text("#gradingResult").split("\n\n")[0]
    m = re.search(r"Vorderseite: Links/Rechts (\d+)/(\d+) · Oben/Unten (\d+)/(\d+)", text)
    assert m, text
    return [int(v) for v in m.groups()]


@pytest.mark.parametrize("rot, skew", [(0, 0), (4, 0), (-3, 0.03)])
def test_zentrierung_auch_schraeg(app, rot, skew):
    open_grading(app)
    left, right, top, bottom = measure(app, rot, skew)
    assert left in (66, 67) and left + right == 100
    assert top in (50, 51) and top + bottom == 100


def test_feinjustieren_und_ecken_modus(app):
    pg = app.page
    open_grading(app)
    measure(app, 0, 0)

    # Linie antippen, in kleinen Schritten verschieben, Lupe zeigt die Stelle
    pg.locator('[data-line="iR"]').click(force=True)
    expect(pg.locator("#gradingNudge")).to_be_visible()
    expect(pg.locator("#gradingNudgeLabel")).to_have_text("Bildrahmen rechts")
    before = app.js("grading.sides.front.lines.iR")
    pg.click('[data-nudge="1"]')
    pg.click('[data-nudge="1"]')
    moved = (app.js("grading.sides.front.lines.iR") - before) * app.js("grading.sides.front.warped.width")
    assert round(moved, 2) == 2.0  # zwei Schritte à 1 Pixel
    expect(pg.locator("#gradingLoupe")).to_be_visible()

    # Ecken-Modus: Ecken ziehen, Lupe beim Ziehen
    pg.click("#gradingWarp")
    app.wait("grading.sides.front.mode === 'corners'")
    expect(pg.locator("#gradingStage .gcorner").first).to_be_visible()
    expect(pg.locator("#gradingWarp")).to_have_text("✓ Geradeziehen")
    h = pg.locator('[data-corner="0"]').bounding_box()
    pg.mouse.move(h["x"] + 18, h["y"] + 18)
    pg.mouse.down()
    pg.mouse.move(h["x"] + 22, h["y"] + 20, steps=3)
    expect(pg.locator("#gradingLoupe")).to_be_visible()
    pg.mouse.up()
    pg.click("#gradingWarp")
    app.wait("grading.sides.front.mode === 'lines'")

    # kein Kartenrand erkennbar → gleich in den Ecken-Modus
    app.js("""(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 600; const g = c.getContext('2d');
      g.fillStyle = '#777'; g.fillRect(0, 0, 600, 600); session.lastScanFull = c.toDataURL(); grading.sides.front = null })()""")
    pg.click("#gradingUseScan")
    assert app.wait("grading.sides.front?.mode") == "corners"
