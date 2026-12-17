"""Ruhigere Oberfläche beim Scannen und Prüfen: Ergebnisbereich erst, wenn es etwas zu sagen gibt;
Echtheits-Check Schritt für Schritt; Grading-Check mit nummerierten Schritten; ruhige Hinweiskarten."""
import io
import re

from PIL import Image
from playwright.sync_api import expect

STEP = "#authList li:not([hidden])"
DRAW = re.search(r'DRAW = """(.*?)"""', open(__file__.replace("test_pruefen.py", "test_centering.py"), encoding="utf-8").read(), re.S).group(1)


def png():
    buf = io.BytesIO()
    Image.new("RGB", (300, 420), (120, 90, 40)).save(buf, "PNG")
    return buf.getvalue()


def test_ergebnisbereich_erst_wenn_es_etwas_zu_sagen_gibt(app):
    pg = app.page
    section = pg.locator("#resultSection")
    expect(section).to_be_hidden()
    # Kamera-Meldung: schlichte Statuskarte, ohne leeren Ring und ohne „Analyseergebnis“
    pg.set_input_files("#imageInput", files=[{"name": "notiz.txt", "mimeType": "text/plain", "buffer": b"hallo"}])
    expect(section).to_be_visible()
    expect(pg.locator("#statusText")).to_have_text("Ungültige Datei")
    expect(pg.locator("#scoreCircle")).to_be_hidden()
    expect(pg.locator("#resultTitle")).to_be_hidden()
    # nach einem Scan: mit Ring und Überschrift
    pg.set_input_files("#imageInput", files=[{"name": "karte.png", "mimeType": "image/png", "buffer": png()}])
    expect(pg.locator("#scoreCircle")).to_be_visible()
    expect(pg.locator("#resultTitle")).to_have_text("Analyseergebnis")


def answer(pg, option, label_after):
    pg.locator(f"{STEP} .opt-{option}").click()
    expect(pg.locator("#authStepLabel")).to_have_text(label_after)


def test_echtheit_schritt_fuer_schritt(app):
    pg = app.page
    app.tab("scan")
    pg.click("#sub-echtheit")
    label = pg.locator("#authStepLabel")
    expect(label).to_have_text("Frage 1 von 10")
    expect(pg.locator(STEP)).to_have_count(1)
    expect(pg.locator(f"{STEP} legend strong")).to_have_text("Lichttest")
    expect(pg.locator(f"{STEP} details p")).to_be_visible()  # Anleitung gleich offen
    expect(pg.locator("#authSteps button")).to_have_count(11)  # 10 Fragen + Auswertung
    expect(pg.locator("#authPrev")).to_be_disabled()
    expect(pg.locator("#authResult")).to_be_hidden()

    # Antwort → kurz danach die nächste Frage; die Leiste zeigt die Antwort
    answer(pg, "ok", "Frage 2 von 10")
    first = pg.locator("#authSteps button").first
    expect(first).to_have_class(re.compile(r"\bis-ok\b"))
    expect(first).to_have_attribute("aria-label", "Frage 1: Lichttest – Passt")
    expect(pg.locator("#authSteps button").nth(1)).to_have_attribute("aria-current", "step")
    # überspringen und zurück
    pg.click("#authNext")
    expect(label).to_have_text("Frage 3 von 10")
    pg.click("#authPrev")
    expect(label).to_have_text("Frage 2 von 10")
    # direkt zur letzten Frage springen, von dort zur Auswertung
    pg.locator("#authSteps button").nth(9).click()
    expect(label).to_have_text("Frage 10 von 10")
    expect(pg.locator("#authNext")).to_have_text("Zur Auswertung →")
    answer(pg, "ok", "Auswertung")
    expect(pg.locator("#authNext")).to_be_hidden()
    expect(pg.locator("#authResult .auth-verdict")).to_have_text("Bisher unauffällig – prüfe weitere Punkte")
    rows = pg.locator("#authOverview button")
    expect(rows).to_have_count(10)
    expect(rows.nth(0)).to_have_text("LichttestPasst")
    expect(rows.nth(1)).to_have_text("Hologrammnicht beantwortet")
    # Antwort aus der Auswertung heraus ändern → danach wieder in der Auswertung
    rows.nth(1).click()
    expect(label).to_have_text("Frage 2 von 10")
    answer(pg, "bad", "Auswertung")
    expect(pg.locator("#authResult .auth-verdict")).to_have_text("Starker Fälschungsverdacht")
    expect(rows.nth(1)).to_have_text("HologrammAuffällig")
    # neu beginnen
    pg.click("#authReset")
    expect(label).to_have_text("Frage 1 von 10")
    expect(pg.locator("#authSteps button.is-ok, #authSteps button.is-bad")).to_have_count(0)


def test_echtheit_mit_der_tastatur(app):
    pg = app.page
    app.tab("scan")
    pg.click("#sub-echtheit")
    pg.locator(f"{STEP} input").first.focus()
    pg.keyboard.press("Space")
    expect(pg.locator("#authStepLabel")).to_have_text("Frage 2 von 10")
    # der Fokus wandert mit in die nächste Frage
    assert app.js("document.activeElement.dataset.check") == "holo"


def test_grading_nummerierte_schritte(app):
    pg = app.page
    app.tab("scan")
    pg.click("#sub-echtheit")
    pg.click("#viewGrading")
    steps = pg.locator("#gradingSection .g-step")
    expect(steps).to_have_text(["Foto", "Ränder messen", "Ecken unter der Lupe", "Zustand", "Ergebnis"])
    # Nummern per CSS-Zähler (der Browser verrät nur die Formel, nicht die gezeichnete Ziffer)
    assert app.js("getComputedStyle(document.querySelector('#gradingSection')).counterReset") == "g-step 0"
    assert app.js("[...document.querySelectorAll('#gradingSection .g-step')].map((h) => [getComputedStyle(h).counterIncrement, getComputedStyle(h, '::before').content])") == [["g-step 1", "counter(g-step)"]] * 5
    later = pg.locator("#gradingSection .g-later")
    expect(later).to_have_count(2)
    expect(later.first).to_be_visible()  # noch kein Foto: was kommt, statt leerer Überschrift
    muted = app.js("getComputedStyle(document.querySelector('.g-step-measure')).color")
    assert muted != app.js("getComputedStyle(document.querySelector('.g-step')).color")
    # mit Foto: Schritte 2 und 3 aktiv, die Vorschau-Zeilen verschwinden
    app.js(DRAW, [0, 0])
    pg.click("#gradingUseScan")
    app.wait("grading.sides.front?.mode === 'lines'")
    expect(later.first).to_be_hidden()
    expect(later.nth(1)).to_be_hidden()
    expect(pg.locator("#cornerZoom figure")).to_have_count(4)
    assert app.js("getComputedStyle(document.querySelector('.g-step-measure')).color") == app.js("getComputedStyle(document.querySelector('.g-step')).color")


def test_hinweiskarten_ruhig_im_stil_der_app(app):
    """Kein bunter Verlauf mehr: Grund aus den Flächenfarben, Akzentstreifen Gold (Bannliste rot)."""
    pg = app.page
    style = """(id) => { const b = document.getElementById(id), cs = getComputedStyle(b), root = getComputedStyle(document.documentElement);
      const probe = document.createElement('i'); document.body.append(probe);
      const color = (v) => { probe.style.color = root.getPropertyValue(v); return getComputedStyle(probe).color; };
      probe.style.backgroundImage = 'linear-gradient(180deg, var(--surface-2), var(--surface))';
      const r = { edge: cs.borderLeftColor, accent: color('--accent'), bad: color('--bad'), text: getComputedStyle(b.querySelector('strong')).color, textVar: color('--text'),
        bg: cs.backgroundImage, surfaces: getComputedStyle(probe).backgroundImage, openBg: getComputedStyle(b.querySelector('.recap-banner-open')).backgroundImage };
      probe.remove(); return r; }"""
    app.tab("sammlung")
    app.js("document.getElementById('recapBanner').hidden = false")
    recap = app.js(style, "recapBanner")
    assert recap["edge"] == recap["accent"] and recap["text"] == recap["textVar"], recap
    assert recap["bg"] == recap["surfaces"] and recap["openBg"] == "none", recap
    app.tab("decks")
    app.js("document.getElementById('banWatchBanner').hidden = false")
    ban = app.js(style, "banWatchBanner")
    assert ban["edge"] == ban["bad"] and ban["bg"] == ban["surfaces"] and ban["openBg"] == "none", ban
