"""Schmales Handy mit größerer Schrift (Android: Einstellungen → Schriftgröße): nichts ragt über den Rand,
keine Beschriftung wird abgeschnitten oder bricht im Knopf um, Aufklappmenüs bleiben auf dem Bildschirm."""
import re

import pytest
from playwright.sync_api import expect

STORAGE = {"ygo.collection": [{"id": f"c{i}", "name": f"Rotäugiger schwarzer Drache {i}", "code": f"LOB-DE{i:03d}", "quantity": 2,
                               "price": 1234.5, "added": "2026-11-01T10:00:00.000Z"} for i in range(4)]}
VIEWS = [("scan", None), ("scan", "sub-preis"), ("scan", "sub-echtheit"), ("sammlung", "viewList"), ("sammlung", "viewBinder"),
         ("sammlung", "viewProgress"), ("sammlung", "viewValue"), ("decks", None), ("handel", "viewTrade"), ("handel", "viewShop"),
         ("handel", "viewBooster"), ("spielen", "viewGame"), ("spielen", "viewDuel"), ("einstellungen", None)]
# sichtbare Elemente – und Texte, die über ihren eigenen Kasten hinauslaufen (ein einzelnes langes Wort) –,
# die rechts über den Bildschirm hinausragen (Menüleiste und Ordnerdeckel sind eigens begrenzt; Screenreader-
# Beschriftungen sind absichtlich abgeschnitten)
OVER = """(() => { const W = document.documentElement.clientWidth, name = (e) => e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0];
  const boxes = [...document.querySelectorAll('body *')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > W + 0.5 && !e.closest('.tabbar, #binderView')).map(name);
  const texts = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode());) {
    const e = node.parentElement;
    if (!e?.offsetParent || !node.textContent.trim() || e.closest('.tabbar, #binderView, .visually-hidden')) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    if (range.getBoundingClientRect().right > W + 0.5) texts.push(name(e) + ' „' + node.textContent.trim().slice(0, 20) + '“');
  }
  return [...boxes, ...texts]; })()"""
# Schriftgröße wie am Handy: steht schon, bevor die App startet (danach lädt Android die Seite neu)
ZOOM = """new MutationObserver((_, watch) => {
  if (!document.documentElement) return;
  document.documentElement.style.fontSize = '%spx';
  watch.disconnect();
}).observe(document, { childList: true })"""
# Texte in einem Bereich: wie viele Zeilen, und wie weit ragen sie aus ihrem Inhaltskasten (abgeschnitten
# oder über den Rand des Knopfs). Bei einer Auswahlliste zählt die gewählte Option, bei einem Eingabefeld der Inhalt
# (leer: der Platzhalter).
TEXTS = """(root) => {
  const canvas = document.createElement('canvas').getContext('2d');
  const found = [];
  for (const el of root.querySelectorAll('button, label, strong, small, span, select, input[type=text], input[type=search]')) {
    if (!el.offsetParent || el.closest('.pop-menu, .visually-hidden')) continue;
    const cs = getComputedStyle(el), box = el.getBoundingClientRect();
    const left = box.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const right = box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
    const name = el.id ? '#' + el.id : el.tagName.toLowerCase() + ' „' + (el.textContent.trim() || el.value || el.placeholder || '').slice(0, 20) + '“';
    if (el.matches('select, input')) {
      canvas.font = cs.font;
      const need = canvas.measureText(el.matches('select') ? el.selectedOptions[0].textContent : el.value || el.placeholder).width;
      found.push({ name, button: false, lines: 1, cut: Math.max(0, Math.round(need - (right - left))) });
      continue;
    }
    const text = document.createRange();
    text.selectNodeContents(el);
    const rects = [...text.getClientRects()].filter((r) => r.width > 0);
    if (!rects.length) continue;
    const cut = Math.max(0, left - Math.min(...rects.map((r) => r.left)), Math.max(...rects.map((r) => r.right)) - right);
    found.push({ name, button: el.matches('button, label.upload'), lines: new Set(rects.map((r) => Math.round(r.top / 4))).size, cut: Math.round(cut) });
  }
  return found;
}"""


# andere Schrift fürs ganze Gerät (Handys und Testumgebungen haben verschiedene; DejaVu ist breit)
FONT = """document.addEventListener('DOMContentLoaded', () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("* { font-family: %s !important }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
})"""


def open_phone(new_app, zoom, width=360, font=None, storage=STORAGE):
    init = ZOOM % (16 * zoom) + (";\n" + FONT % font if font else "")
    app = new_app(init=init, viewport={"width": width, "height": 800}).open(storage)
    app.wait("document.fonts.status === 'loaded'")
    return app


def settle(app):
    """zwei Bildaufbauten abwarten: Größenanpassungen (ResizeObserver) sind dann sicher gelaufen"""
    app.js("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))")


def problems(app, selector):
    """abgeschnittene Texte und Knöpfe, deren Beschriftung umbricht"""
    settle(app)
    return [f"{t['name']}: " + (f"{t['cut']} px abgeschnitten" if t["cut"] else f"{t['lines']} Zeilen")
            for root in app.page.locator(selector).all() if root.is_visible()
            for t in root.evaluate(TEXTS) if t["cut"] or (t["button"] and t["lines"] > 1)]


# 200 % ist die größte Schrift, die Android erlaubt
@pytest.mark.parametrize("zoom, font", [(1.25, None), (1.5, None), (2, None), (2, "'DejaVu Sans'")])
def test_nichts_ragt_ueber_den_rand(new_app, zoom, font):
    app = open_phone(new_app, zoom, font=font)
    pg = app.page
    found = {}
    for tab, sub in VIEWS:
        app.tab(tab)
        if sub:
            pg.click(f"#{sub}")
        settle(app)  # Anordnungen (z. B. Duell) werden beim Erscheinen gewählt – vor dem ersten Bild, aber nach dem Klick
        over = app.js(OVER)
        if over or app.js("document.documentElement.scrollWidth") > 360:
            found[f"{tab}/{sub or '-'}"] = over[:4]
    assert found == {}


@pytest.mark.parametrize("zoom, font", [(1, None), (1.25, None), (1.5, None), (1.25, "'DejaVu Sans'"), (1.5, "'DejaVu Sans'")])
def test_nichts_abgeschnitten_kein_knopf_umbrochen(new_app, zoom, font):
    app = open_phone(new_app, zoom, font=font)
    pg = app.page
    if font:
        assert font.strip("'") in app.js("getComputedStyle(document.querySelector('#tab-sammlung')).fontFamily")
    found = {}
    app.tab("sammlung")
    assert app.js("els.statValue.textContent") == "9.876,00\xa0€"
    found["Sammlung"] = problems(app, "#panel-sammlung .coll-picker, #panel-sammlung .stats, .segmented, #backupReminder button")
    # Sicherungshinweis: der Knopf rutscht unter den Text, statt ihn auf fünf, sechs Zeilen zusammenzudrücken
    expect(pg.locator("#backupReminder")).to_be_visible()
    assert app.js("""(() => { const text = document.createRange(); text.selectNodeContents(document.querySelector('#backupReminderText'));
      return new Set([...text.getClientRects()].map(r => Math.round(r.top / 4))).size; })()""") <= 3
    app.tab("decks")
    found["Decks"] = problems(app, ".deck-new, .segmented")
    app.menu("#deckNewMenu", "#newDeck")
    found["Deck-Editor"] = problems(app, ".deck-head, .deck-search")
    app.tab("spielen")
    for view in ["viewGame", "viewDuel"]:
        pg.click(f"#{view}")
        found[view] = problems(app, "#panel-spielen .sub-switch, .lp-grid")
    app.tab("handel")
    found["Handel"] = problems(app, "#panel-handel .sub-switch")
    # Prüfen: Echtheits-Frage, Navigation, Auswertung; Grading-Schritte
    app.tab("scan")
    pg.click("#sub-echtheit")
    found["Echtheit"] = problems(app, "#authList li:not([hidden]), .auth-nav, .check-switch")
    pg.locator("#authSteps button").last.click()
    # Auswertung: die Antwort darf unter den Titel rutschen (zweizeilig gewollt), abgeschnitten wird nichts
    found["Auswertung"] = [p for p in problems(app, ".auth-overview") if "abgeschnitten" in p] + problems(app, ".auth-nav")
    pg.click("#viewGrading")
    found["Grading"] = problems(app, "#gradingSection .g-step, #gradingSides, .grading-source")
    assert {k: v for k, v in found.items() if v} == {}


# Leben: so großzügig wie möglich – nebeneinander, sonst kompakt untereinander (Punkte links, Knöpfe
# rechts), sonst ganz untereinander. Die App misst mit der Schrift des Geräts; der Test prüft deshalb
# keine feste Zuordnung, sondern: alles passt, und die nächstgroßzügigere Anordnung hätte nicht gepasst.
LAYOUTS = ["wide", "compact", "stacked"]


def test_duell_waehlt_die_grosszuegigste_anordnung_die_passt(new_app):
    chosen = []
    for zoom in [1, 1.25, 1.5]:
        app = open_phone(new_app, zoom)
        app.tab("spielen")
        app.page.click("#viewDuel")
        layout = app.wait("document.querySelector('#lpGrid').dataset.layout")
        chosen.append(layout)
        assert problems(app, ".lp-grid") == [], (zoom, layout)
        if layout != LAYOUTS[0]:
            roomier = LAYOUTS[LAYOUTS.index(layout) - 1]
            app.js(f"document.querySelector('#lpGrid').dataset.layout = '{roomier}'")
            assert problems(app, ".lp-grid") != [], f"bei {zoom}: „{roomier}“ hätte gepasst, gewählt wurde „{layout}“"
    assert [LAYOUTS.index(c) for c in chosen] == sorted(LAYOUTS.index(c) for c in chosen), chosen
    assert chosen[-1] != "wide", "bei 150 % passen auf 360 px nie beide Spieler nebeneinander"
    # neue, breitere Zahl: es wird neu gewählt
    app.js("changeLp(0, 8000)")
    assert app.js("els.lp1.textContent") == "16000"
    assert problems(app, ".lp-grid") == []


# knapp an den Schwellen (breitere Handys, Zwischengrößen): auch dort passen die Knöpfe
@pytest.mark.parametrize("width, zoom", [(393, 1.15), (412, 1.2), (360, 1.1), (393, 1.35)])
def test_duell_knoepfe_passen_an_den_schwellen(new_app, width, zoom):
    app = open_phone(new_app, zoom, width)
    app.tab("spielen")
    app.page.click("#viewDuel")
    assert problems(app, ".lp-grid") == []


def test_ansichten_brechen_gleichmaessig_um(new_app):
    """Vier Ansichten, die nicht in eine Reihe passen: zwei Reihen zu zweit, nicht drei und eine allein."""
    app = open_phone(new_app, 1.5)
    app.tab("sammlung")
    rows = app.js("[...document.querySelectorAll('.coll-views button')].map(b => Math.round(b.getBoundingClientRect().top))")
    assert len(set(rows)) == 2 and rows[0] == rows[1] and rows[2] == rows[3], rows
    # bei normaler Schrift eine Reihe
    app = open_phone(new_app, 1)
    app.tab("sammlung")
    assert len(set(app.js("[...document.querySelectorAll('.coll-views button')].map(b => Math.round(b.getBoundingClientRect().top))"))) == 1


def test_langer_sammlungsname_bekommt_eine_eigene_zeile(new_app):
    """Erst kleiner (nie unter 70 %), dann eigene Zeile für die Auswahl – erst danach „…“.
    „Meine Lieblingskarten“ ist bei 150 % in gängigen Schriften 176–210 px breit (bei 70 %): zu breit für
    die Zeile mit „+“ und „⋯“ (142 px), aber sicher passend über die ganze Breite (248 px)."""
    for zoom, name, font, wide in [(1, "Tauschordner", None, False), (1.5, "Meine Lieblingskarten", None, True),
                                   (1.5, "Meine Lieblingskarten", "'DejaVu Sans'", True)]:
        storage = {**STORAGE, "ygo.collections": [{"id": "eigen", "name": name}], "ygo.activeCollection": "eigen"}
        app = open_phone(new_app, zoom, font=font, storage=storage)
        app.tab("sammlung")
        assert app.js("els.collectionSelect.selectedOptions[0].textContent") == name
        picker = app.page.locator(".coll-picker")
        if wide:
            expect(picker).to_have_class(re.compile(r"\bpicker-wide\b"))
        else:
            settle(app)
            expect(picker).not_to_have_class(re.compile(r"\bpicker-wide\b"))
        assert problems(app, ".coll-picker") == [], zoom
        assert float(app.js("getComputedStyle(els.collectionSelect).getPropertyValue('--fit') || '1'")) >= 0.7
        if wide:  # „+“ und „⋯“ rechts unter der Auswahl
            select, add = picker.locator("select").bounding_box(), picker.locator("#addMenu").bounding_box()
            assert add["y"] >= select["y"] + select["height"] and add["x"] > select["x"] + select["width"] / 2


@pytest.mark.parametrize("width", [320, 360])
def test_menues_bleiben_auf_dem_bildschirm(new_app, width):
    app = open_phone(new_app, 1.5, width)
    pg = app.page
    edges = {}
    app.tab("sammlung")
    for trigger in ["#addMenu", "#collectionMenu"]:
        pg.click(trigger)
        edges[trigger] = pg.locator(trigger).locator("xpath=following-sibling::*[1]").evaluate(
            "(m) => { const r = m.getBoundingClientRect(); return [Math.round(r.left), Math.round(innerWidth - r.right)]; }")
        pg.keyboard.press("Escape")
    assert all(left >= 8 and right >= 8 for left, right in edges.values()), edges


def test_leere_listen_hinweis_bricht_lange_woerter(new_app):
    """„Lade Erscheinungstermine…“ steht im Test nur einen Augenblick (die Anfrage scheitert sofort) –
    deshalb gezielt gesetzt: bei 200 % und breiter Schrift bleibt er auf dem Bildschirm."""
    app = open_phone(new_app, 2, font="'DejaVu Sans'")
    app.tab("handel")
    app.page.click("#viewBooster")
    app.wait("!els.releaseList.textContent.includes('Lade')")  # erst das echte Laden abwarten, sonst überschreibt es den Hinweis
    app.js("els.releaseList.replaceChildren(Object.assign(document.createElement('li'), { className: 'empty', textContent: 'Lade Erscheinungstermine…' }))")
    settle(app)
    assert [o for o in app.js(OVER) if "Erscheinungs" in o] == []
