"""Gestaltung: Ordner-Taschen ohne Foto, Übergang beim Ansichtswechsel, einheitliche Leerzustände,
Design-Umschalter Hell | Dunkel | Wie Handy."""
import pytest
from playwright.sync_api import expect

POCKETS = {"ygo.collection": [
    {"id": "a", "name": "Rotäugiger schwarzer Drache", "code": "LOB-DE070", "quantity": 2, "added": "2026-11-01T10:00:00.000Z"},
    {"id": "b", "name": "Topf der Gier", "code": "LOB-DE119", "quantity": 3, "added": "2026-11-02T10:00:00.000Z"},
    {"id": "c", "name": "Exodia, die Verbotene", "code": "LOB-DE124", "quantity": 1, "added": "2026-11-03T10:00:00.000Z"},
    # sehr lang: mehr als drei Zeilen in der Tasche
    {"id": "d", "name": "Der Geflügelte Drache des Ra – Phönixmodus", "code": "LC01-DE003", "quantity": 1, "added": "2026-11-04T10:00:00.000Z"},
], "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}
# je Tasche: ragt der Name oben/unten heraus, ist er lesbar (ganz oder volle drei Zeilen, nicht
# zusammengequetscht), ist der Code gekürzt oder rutscht er in die untere Zeile (Kamera, „×n“),
# berühren sich Kamera und „×n“?
POCKET_CHECK = """[...document.querySelectorAll('#binderGrid .pocket.no-photo')].map((p) => {
  const box = p.getBoundingClientRect(), name = p.querySelector('strong'), code = p.querySelector('small'), cam = p.querySelector('.add-photo'), qty = p.querySelector('.pocket-qty');
  const text = document.createRange(); text.selectNodeContents(name); const t = text.getBoundingClientRect(), n = name.getBoundingClientRect();
  const c = cam.getBoundingClientRect(), q = qty?.getBoundingClientRect();
  const line = parseFloat(getComputedStyle(name).lineHeight);
  return { id: p.dataset.id, nameInside: t.top >= box.top - 0.5 && n.bottom <= box.bottom + 0.5,
    nameReadable: name.scrollHeight <= name.clientHeight + 1 || name.clientHeight >= 3 * line - 1,
    codeFull: code.scrollWidth <= code.clientWidth + 0.5 && code.getBoundingClientRect().bottom <= c.top + 0.5,
    apart: !q || c.right + 2 <= q.left, label: cam.getAttribute('aria-label') };
})"""
ZOOM = """new MutationObserver((_, watch) => {
  if (!document.documentElement) return;
  document.documentElement.style.fontSize = '%spx';
  watch.disconnect();
}).observe(document, { childList: true })"""


@pytest.mark.parametrize("width, zoom", [(360, 1), (360, 1.5), (412, 1)])
def test_taschen_ohne_foto_zeigen_alles_lesbar(new_app, width, zoom):
    app = new_app(init=ZOOM % (16 * zoom), viewport={"width": width, "height": 800}).open(POCKETS)
    app.tab("sammlung")
    app.page.click("#viewBinder")
    app.wait("document.querySelectorAll('#binderGrid .pocket.no-photo').length === 4")
    for pocket in app.js(POCKET_CHECK):
        assert pocket == {**pocket, "nameInside": True, "nameReadable": True, "codeFull": True, "apart": True, "label": "Foto hinzufügen"}, pocket


def test_ansichten_blenden_ein_ausser_bei_reduzierter_bewegung(new_app):
    app = new_app().open()
    name = "getComputedStyle(document.querySelector('#panel-sammlung')).animationName"
    app.tab("sammlung")
    assert app.js(name) == "view-in"
    assert app.js("getComputedStyle(document.querySelector('#binderView')).animationName") == "view-in"
    app.page.emulate_media(reduced_motion="reduce")
    assert app.js(name) == "none"


def test_leerzustaende_einheitlich_mit_symbol_und_knopf(app):
    pg = app.page
    app.tab("sammlung")
    empty = pg.locator("#collectionList li.empty-state")
    expect(empty).to_contain_text("Noch keine Karten")
    expect(empty.locator("svg.ico")).to_have_count(1)
    # der Knopf führt zum nächsten Schritt
    empty.get_by_role("button", name="Karte scannen").click()
    expect(pg.locator("#panel-scan")).to_be_visible()
    # alle Leerzustände gleich gestaltet, auch in Listen mit eigenen Zeilenregeln (Einkauf, Verlauf, Alarme)
    for tab, sub in [("decks", None), ("handel", "viewShop"), ("sammlung", "viewValue"), ("einstellungen", None)]:
        if pg.locator(f"#panel-{tab}").is_hidden():
            app.tab(tab)
        if sub:
            pg.click(f"#{sub}")
    looks = app.js("""[...document.querySelectorAll('li.empty-state')].map((li) => { const cs = getComputedStyle(li);
      return [li.parentElement.id, cs.display, cs.borderTopStyle, cs.textAlign, cs.paddingLeft]; })""")
    ids = {row[0] for row in looks}
    assert {"collectionList", "deckList", "shopList", "alarmList", "snapshotList", "history"} <= ids, ids
    assert all(row[1:] == ["grid", "dashed", "center", "14px"] for row in looks), looks


def test_design_hell_dunkel_wie_handy(new_app):
    app = new_app(color_scheme="dark").open()
    pg = app.page
    theme = lambda: app.js("document.documentElement.dataset.theme")
    pressed = lambda: app.js("[...document.querySelectorAll('[data-theme-choice][aria-pressed=true]')].map((b) => b.dataset.themeChoice)")
    assert theme() == "dark" and pressed() == ["system"]  # nichts gewählt: wie das Handy
    app.tab("einstellungen")
    pg.click("[data-theme-choice=light]")
    assert theme() == "light" and pressed() == ["light"]
    pg.emulate_media(color_scheme="dark")
    assert theme() == "light", "fest gewählt: Handy-Wechsel ändert nichts"
    # zurück zu „Wie Handy“ – und es folgt dem Handy live
    pg.click("[data-theme-choice=system]")
    assert theme() == "dark" and pressed() == ["system"]
    pg.emulate_media(color_scheme="light")
    app.wait("document.documentElement.dataset.theme === 'light'")
    app.reload()  # gespeichert: nach dem Neustart weiter „Wie Handy“
    assert theme() == "light" and pressed() == ["system"]
