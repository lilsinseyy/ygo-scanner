"""Speicher (IndexedDB + Umzug aus localStorage), seitenweise Sammlungsliste, Umblättern,
Abgleich zwischen Tabs, Warnung bei vollem Speicher, Fehlerprotokoll, Umzug alter großer
Einträge, Einführung."""
from playwright.sync_api import expect

ENTRIES = [{"id": f"c{i}", "name": f"Karte {i:03d}", "quantity": 1, "price": i / 10} for i in range(150)]
STORAGE = {"ygo.collection": ENTRIES, "ygo.lastBackup": "2026-12-01T00:00:00.000Z", "ygo.theme": "light"}


def test_umzug_aus_localstorage(new_app):
    # alte Daten aus localStorage werden übernommen (wie beim Update von 1.44)
    app = new_app().open(STORAGE)
    assert app.js("Store.mode") == "idb"
    assert len(app.collection()) == 150
    assert app.js("localStorage.getItem('ygo.collection')") is None
    assert app.js("document.documentElement.dataset.theme") == "light"
    app.reload()
    assert len(app.collection()) == 150


def test_liste_seitenweise_und_umblaettern(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    entries = pg.locator("#collectionList .card-entry")
    more = pg.locator("#collectionList .load-more button")
    app.tab("sammlung")
    expect(entries).to_have_count(60)
    expect(more).to_have_text("Weitere 60 anzeigen (90 übrig)")
    more.click()
    app.wait("document.querySelectorAll('#collectionList .card-entry').length >= 120")
    shown = entries.count()  # je nach Tempo lädt das Nachladen beim Scrollen gleich noch eine Seite mit
    pg.click("#collectionList .card-entry:nth-child(100) button[data-action='inc']")
    expect(entries).to_have_count(shown)  # Ändern springt nicht zurück auf Seite 1
    app.js("window.scrollTo(0, document.body.scrollHeight)")
    expect(entries).to_have_count(150)
    expect(pg.locator("#collectionList .load-more")).to_have_count(0)
    pg.fill("#collectionSearch", "Karte 1")
    expect(entries).to_have_count(50)
    pg.fill("#collectionSearch", "")
    expect(entries).to_have_count(60)

    # Ordner: Umblättern mit Animation, die Seite ist dabei nie leer
    pg.click("#viewBinder")
    middle, leaves, flipping, label = app.js("""(async () => { window.__empty = 0;
      new MutationObserver(() => { if (!els.binderGrid.children.length) window.__empty++ }).observe(els.binderGrid, { childList: true });
      turnBinderPage(1); await new Promise((r) => setTimeout(r, 150));
      const mid = [document.querySelectorAll('.binder-leaf').length, binderFlipping];
      await new Promise((r) => setTimeout(r, 800));
      return [mid, document.querySelectorAll('.binder-leaf').length, binderFlipping, els.binderPageLabel.textContent] })()""")
    assert middle == [1, True], "während des Blätterns: ein Blatt in Bewegung"
    assert (leaves, flipping, label) == (0, False, "Seite 2 / 17")
    assert app.js("window.__empty") == 0
    app.js("turnBinderPage(-1)")
    expect(pg.locator("#binderPageLabel")).to_have_text("Seite 1 / 17")


def test_abgleich_zwischen_tabs(new_app):
    app = new_app().open(STORAGE)
    other = app.another_tab().open()
    app.js("saveCollection(getCollection().slice(0, 5))")
    other.wait("getCollection().length === 5")


def test_speicher_voll(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    app.js("""(() => { window.__put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () { throw new DOMException('voll', 'QuotaExceededError') } })()""")
    app.js("save('ygo.testvoll', { a: 1 })")
    expect(pg.locator("#saveWarning")).to_be_visible()
    assert app.js("load('ygo.testvoll')") == {"a": 1}, "bleibt im Arbeitsspeicher"
    assert app.js("[getErrorLog()[0].where, getErrorLog()[0].msg]") == ["Speichern fehlgeschlagen", "QuotaExceededError: voll"]
    app.js("void (IDBObjectStore.prototype.put = window.__put)")
    pg.click("#saveWarningClose")
    # nächster Speicherversuch schreibt auch das Ausstehende
    app.js("save('ygo.other', 1); Store.flush().then(() => Store.flush())")
    app.reload()
    assert app.js("load('ygo.testvoll')") == {"a": 1}
    expect(pg.locator("#saveWarning")).to_be_hidden()


def test_fehlerprotokoll_und_umzug_grosser_eintraege(new_app):
    app = new_app().open({"ygo.lastBackup": "2026-12-01T00:00:00.000Z", "ygo.collection": ENTRIES[:5]})
    pg = app.page
    app.js("logError('Testbereich', new Error('Testfehler')); logError('Testbereich', new Error('Testfehler'))")
    app.tab("einstellungen")
    expect(pg.locator("#errorLogList li").first).to_contain_text("2×Testbereich: Error: Testfehler")
    expect(pg.locator("#storageInfo")).to_contain_text("Gespeichert in der App-Datenbank – Platz für sehr große Sammlungen.")
    text = app.js("errorLogText()")
    assert "Testfehler (×2)" in text and "YGO Scanner" in text
    pg.click("#errorLogTitle")
    pg.click("#errorLogClear")
    expect(pg.locator("#errorLogInfo")).to_have_text("Keine Fehler – alles läuft rund. ✓")

    # Schnappschüsse und Preisverlauf ziehen in eigene Datenbanken um
    app.js("""(() => { const data = { app: 'ygo-scanner', version: 2, collection: [{ id: 'old1', name: 'Alte Karte', quantity: 4 }], collections: [], decks: [] };
      localStorage.setItem('ygo.snapshots', JSON.stringify([{ date: '2026-11-20T10:00:00.000Z', reason: 'täglich', hash: 'h1', cards: 4, decks: 0, data }]));
      localStorage.setItem('ygo.priceHistory', JSON.stringify({ 'id:7': [['2026-11-01', 2.5], ['2026-11-10', 3.0]] })) })()""")
    app.reload()
    app.wait("getSnapshots().some(s => s.date.startsWith('2026-11-20'))")
    # beide Umzüge laufen nach dem Start im Hintergrund
    app.wait("Store.get('ygo.snapshots') === null && Store.get('ygo.priceHistory') === null")
    assert app.js("priceList('id:7').then(l => l.length)") == 2
    assert app.js("getSnapshots().every(s => !s.data)"), "Schnappschuss-Daten liegen nicht mehr in den Start-Daten"
    app.js("saveCollection(getCollection().slice(0, 3))")  # geändert seit dem täglichen Schnappschuss
    index = app.js("getSnapshots().findIndex(s => s.date.startsWith('2026-11-20'))")
    app.js(f"restoreSnapshot({index})")
    app.wait("getCollection().length === 1")
    assert app.js("getCollection().map(e => e.name + ' ' + e.quantity)") == ["Alte Karte 4"]
    assert app.js("getSnapshots()[0].reason") == "vor Wiederherstellen"  # der jetzige Stand wurde vorher gesichert


def test_einfuehrung(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    title = pg.locator("#tourTitle")
    app.tab("einstellungen")
    pg.click("#tourButton")
    expect(pg.locator("#tourDialog")).to_be_visible()
    expect(title).to_have_text("Willkommen beim YGO Scanner")
    for _ in range(5):
        pg.click("#tourNext")
    expect(title).to_have_text("Einstellungen & Sicherung")
    expect(pg.locator("#tourNext")).to_have_text("Los geht’s")
    pg.click("#tourNext")
    expect(pg.locator("#tourDialog")).to_be_hidden()
    assert app.js("load('ygo.tourDone')") is True


def test_erster_start_zeigt_einfuehrung(new_app):
    # ohne Testmodus-Sperre (navigator.webdriver): erst Startanimation, dann Rundgang
    app = new_app(init="Object.defineProperty(navigator, 'webdriver', { get: () => false })").open()
    expect(app.page.locator("#tourDialog")).to_be_visible(timeout=8_000)
