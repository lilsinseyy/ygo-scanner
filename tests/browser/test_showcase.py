"""Vitrine: Kartenauswahl (wertvollste, seltenste, neueste, eigene), Freischaltungen,
Gestaltung wird gespeichert, Vorschau gezeichnet, Bild teilen."""
import pytest
from playwright.sync_api import expect

from app import SMALL_PHONE

STORAGE = {"ygo.collection": [
    {"id": "a", "name": "Blauäugiger w. Drache", "rarity": "Ultra Rare", "quantity": 30, "price": 24.5, "added": "2026-03-10T10:00:00.000Z"},
    {"id": "a2", "name": "Blauäugiger w. Drache", "rarity": "Common", "quantity": 1, "price": 2, "added": "2026-03-11T10:00:00.000Z"},
    {"id": "b", "name": "Dunkler Magier", "rarity": "Secret Rare", "quantity": 1, "price": 60, "added": "2026-11-10T10:00:00.000Z"},
    {"id": "c", "name": "Kuriboh", "rarity": "Common", "quantity": 2, "price": 30, "added": "2026-12-01T10:00:00.000Z"},
    {"id": "d", "name": "Exodia", "rarity": "Super Rare", "quantity": 1, "price": 8, "added": "2025-06-01T10:00:00.000Z"},
    {"id": "w", "name": "Wunsch", "collectionId": "wishlist", "quantity": 1, "price": 999, "added": "2026-12-02T10:00:00.000Z"},
], "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}


@pytest.fixture
def app(new_app):
    return new_app(viewport=SMALL_PHONE).open(STORAGE)


@pytest.mark.parametrize("pick, names", [
    ("value", ["Dunkler Magier", "Kuriboh", "Blauäugiger w. Drache", "Exodia"]),   # je Karte, Wunschliste zählt nicht
    ("rare", ["Dunkler Magier", "Blauäugiger w. Drache", "Exodia", "Kuriboh"]),
    ("newest", ["Kuriboh", "Dunkler Magier", "Blauäugiger w. Drache", "Exodia"]),
])
def test_kartenauswahl(app, pick, names):
    assert app.js(f"showcaseCards({{ ...showcaseSettings(), pick: '{pick}' }}).map(e => e.name)") == names


def test_freischaltungen(app):
    # 34 Karten, Wert über 250 €, eine Karte über 50 € – von den ersten acht fehlen die mit Rang, Boostern, Serie;
    # dazu Bronze (ab 10 Karten) und Amethyst (eine Karte über 30 €)
    assert app.js("SHOWCASE_FRAMES.filter(f => available(f, getProfile())).map(f => f.id)") == ["plain", "gold", "holo", "crystal", "bronze", "amethyst"]
    # gespeicherte, aber gesperrte Gestaltung fällt auf Erlaubtes zurück
    assert app.js("save(SHOWCASE_KEY, { frame: 'millennium', layout: 'grid12', bg: 'velvet' }), [showcaseSettings().frame, showcaseSettings().layout]") == ["plain", "grid9"]


def test_gestalten_waehlen_teilen(app):
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewValue")
    pg.click("#showcaseOpen")
    expect(pg.locator("#showcaseDialog")).to_be_visible()
    assert app.js("[showcasePreview.width, showcasePreview.height]") == [1080, 1350]
    locked = app.js("[...showcaseFrame.options].filter(o => o.disabled).map(o => o.textContent)")
    assert locked[:4] == ["Millennium – Quartett: Rang Duell-Meister", "Rubin – 25 Booster geöffnet", "Saphir – 30 Tage am Stück gescannt", "Obsidian – Quartett: Rang Legende"]
    assert "Silber – 100 Karten gesammelt" in locked and "Bronze – 10 Karten gesammelt" not in locked
    cases = app.js("[...showcaseCase.options].map(o => [o.value, o.disabled])")
    assert cases[:8] == [["oak", False], ["black", False], ["silver", True], ["gold", False], ["walnut", True], ["ivory", True], ["rosegold", True], ["platinum", True]]
    assert ["maple", False] in cases and ["cherry", True] in cases  # Ahorn ab 10 Karten, Kirschholz ab 50
    expect(pg.locator("#showcaseUnlocks")).to_have_text(
        "19 von 159 Gestaltungen freigeschaltet – mehr gibt es durchs Sammeln, Scannen, das Quiz und den Rang im Kartenspiel.")
    app.wait("showcasePreview.getContext('2d').getImageData(540, 60, 1, 1).data[3] > 0")  # Vorschau gemalt

    pg.select_option("#showcaseFrame", "gold")
    pg.select_option("#showcaseLayout", "grid4")
    pg.select_option("#showcaseCase", "gold")
    pg.fill("#showcaseTitle", "Sinseyys Schätze")
    pg.select_option("#showcasePick", "custom")
    info = pg.locator("#showcaseChooseInfo")
    expect(pg.locator("#showcaseChoose")).to_be_visible()
    expect(info).to_have_text("0 von 4 gewählt – tippe Karten an.")
    for cid in ["d", "c"]:
        pg.click(f'[data-showcase-card="{cid}"]')
    expect(info).to_have_text("2 von 4 gewählt – tippe Karten an.")
    assert app.js("showcaseCards(showcaseSettings()).map(e => e.name)") == ["Exodia", "Kuriboh"]
    for cid in ["a", "b", "a2"]:  # die fünfte passt nicht mehr
        pg.click(f'[data-showcase-card="{cid}"]')
    expect(pg.locator("#toastText")).to_have_text("Diese Anordnung hat Platz für 4 Karten.")
    assert app.js("showcaseSettings().custom.length") == 4
    pg.click('[data-showcase-card="c"]')
    assert app.js("showcaseSettings().custom") == ["d", "a", "b"]
    assert app.js("(({ pick, layout, frame, cabinet, title, prices }) => [pick, layout, frame, cabinet, title, prices])(load(SHOWCASE_KEY))") == [
        "custom", "grid4", "gold", "gold", "Sinseyys Schätze", True]

    app.js("""window.__shared = null; navigator.canShare = () => true;
      navigator.share = async (d) => { window.__shared = [d.files[0].name, d.files[0].type, d.files[0].size > 10000, d.title] }; null""")  # null: sonst ruft Playwright die zuletzt zugewiesene Funktion auf
    pg.click("#showcaseShare")
    assert app.wait("window.__shared") == ["ygo-vitrine.png", "image/png", True, "Sinseyys Schätze"]
    assert app.js("showcaseDialog.scrollWidth <= showcaseDialog.clientWidth + 1"), "nichts ragt seitlich heraus (360 px)"


# jede Gestaltung einmal zeichnen: Hintergründe, Rahmen, Anordnungen, Gehäuse – alle aus den Listen der App
LISTS = {"bg": "SHOWCASE_BACKGROUNDS", "frame": "SHOWCASE_FRAMES", "layout": "SHOWCASE_LAYOUTS", "cabinet": "SHOWCASE_CASES"}


def test_jede_gestaltung_wird_gezeichnet(app):
    # 16 Karten (so viele wie die größte Anordnung): mit weniger rücken sie zusammen, dann sähen Raster gleich aus
    app.js("saveCollection([...getCollection(), ...Array.from({ length: 12 }, (_, i) => sanitizeEntry({ name: 'Karte ' + i, quantity: 1, price: i + 1 }))])")
    assert app.js("Math.max(...SHOWCASE_LAYOUTS.map((l) => l.count))") == 16
    assert len(app.js("showcaseCards({ ...showcaseSettings(), layout: 'grid16' })")) == 16
    app.js("PhotoDB.set('b', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')")
    designs = [(key, value) for key, name in LISTS.items() for value in app.js(f"{name}.map((x) => x.id)")]
    assert len(designs) >= 4 * 30
    pictures = {}
    for key, value in designs:
        pictures[(key, value)] = app.js("""async ([key, value]) => {
          const settings = { ...showcaseSettings(), [key]: value, title: 'Test' };
          const c = await renderShowcaseCanvas(settings, showcaseCards(settings));
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let sum = 0; for (let i = 0; i < d.length; i += 4001) sum = (sum * 31 + d[i] + d[i + 1] + d[i + 2]) % 1e9;
          return [c.width, c.height, sum] }""", [key, value])
    assert {tuple(p[:2]) for p in pictures.values()} == {(1080, 1350)}
    for key in ["bg", "frame", "layout", "cabinet"]:
        sums = [p[2] for (k, _), p in pictures.items() if k == key]
        assert len(set(sums)) == len(sums), f"jede {key}-Variante sieht anders aus"
