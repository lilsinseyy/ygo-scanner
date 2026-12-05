"""Starthand-Rechner, Widget-Daten, Abgleich zweier Handys über Google Drive."""
import json
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect

NATIVE = """
window.__fs = {};
window.Capacitor = { isNativePlatform: () => true, Plugins: {
  Filesystem: {
    writeFile: async (o) => { window.__fs[o.path] = o.data; return { uri: 'file://' + o.path }; },
    readFile: async (o) => { throw new Error('missing'); },
  },
  Share: { share: async () => {} },
  DriveAuth: { authorize: async () => ({ accessToken: 'tok' }) },
  YgoWidget: { update: async (d) => { window.__widget = d; } },
}};
"""
CARDS = "getCollection().map(e => [e.id, e.quantity]).sort()"


class SharedDrive:
    """Ein Google Drive für beide Handys; jede Änderung bekommt einen neuen Zeitstempel."""

    def __init__(self):
        self.files = {}
        self.modified = {}
        self.uploads = 0

    def stamp(self, fid):
        self.uploads += 1
        self.modified[fid] = f"2026-12-01T10:00:{self.uploads:02d}Z"
        return self.modified[fid]

    def __call__(self, route):
        req = route.request
        url = urlparse(req.url)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        reply = lambda data: route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"},
                                           body=data if isinstance(data, str) else json.dumps(data))
        if req.method == "POST" and url.path == "/upload/drive/v3/files":
            self.files["f1"] = (req.post_data or "").split("Content-Type: application/json\r\n\r\n")[-1].rsplit("\r\n--", 1)[0]
            return reply({"id": "f1", "modifiedTime": self.stamp("f1")})
        if req.method == "PATCH" and url.path.startswith("/upload/drive/v3/files/"):
            fid = url.path.split("/")[-1]
            self.files[fid] = req.post_data
            return reply({"id": fid, "modifiedTime": self.stamp(fid)})
        if req.method == "GET" and url.path == "/drive/v3/files":
            return reply({"files": [{"id": k, "modifiedTime": self.modified[k]} for k in self.files][:1]})
        if req.method == "GET" and q.get("alt") == "media":
            return reply(self.files[url.path.split("/")[-1]])
        return route.fulfill(status=400, body="{}")


def phone(new_app, drive, collection):
    app = new_app(init=NATIVE)
    app.context.route("https://www.googleapis.com/**", drive)
    return app.open({"ygo.collection": collection, "ygo.lastBackup": "2026-12-01T00:00:00.000Z"})


def test_starthand_rechner(new_app):
    app = new_app().open()
    main = [{"id": i, "name": f"Starter {i}", "qty": 3} for i in (1, 2, 3, 4)] + [{"id": 100 + i, "name": f"Füller {i}", "qty": 2} for i in range(14)]
    app.js("(main) => save('ygo.decks', [{ id: 'd1', name: 'Test', main, extra: [], side: [], starters: [1, 2, 3] }])", main)
    app.tab("decks")
    app.js("openDeck('d1')")
    pg = app.page
    rows = lambda: app.js("[...document.querySelectorAll('#deckOdds .odds-row')].map(r => r.textContent)")
    single = lambda: [r for r in rows() if r.startswith("3× Starter 1")]
    # 40 Karten, 9 Starter, 5 Karten auf der Hand
    assert rows()[:3] == ["mind. 1 Starter74 %", "mind. 2 Starter31 %", "kein Starter26 %"]
    assert single() == ["3× Starter 134 %"]
    pg.click("#deckOdds button[data-going='second']")  # als Zweiter: 6 Karten
    assert rows()[0] == "mind. 1 Starter81 %"
    assert single() == ["3× Starter 139 %"]
    pg.click("#deckMain button[data-act='starter'][data-id='4']")
    assert rows()[0] == "mind. 1 Starter90 %"
    assert app.js("getDecks()[0].starters") == [1, 2, 3, 4]


def test_widget_daten(new_app):
    app = new_app(init=NATIVE).open({"ygo.collection": [{"id": "a1", "name": "Dunkler Magier", "quantity": 2, "price": 5},
                                                        {"id": "a2", "name": "Kuriboh", "quantity": 1, "price": 1}]})
    app.js("updateWidget(0)")
    widget = app.wait("window.__widget")
    assert (widget["value"], widget["cards"]) == ("11,00\xa0€", "3 Karten")
    assert app.js("/^\\d\\/\\d · /.test(window.__widget.mission) && window.__widget.day === localDay()")


def test_abgleich_zweier_handys(new_app):
    drive = SharedDrive()
    a = phone(new_app, drive, [{"id": "a1", "name": "Dunkler Magier", "quantity": 2, "price": 5}, {"id": "a2", "name": "Kuriboh", "quantity": 1, "price": 1}])
    a.js("PhotoDB.set('a1', 'data:image/jpeg;base64,/9j/4AAQ')")
    a.js("syncWithDrive(true)")
    assert len(json.loads(drive.files["f1"])["collection"]) == 2

    # zweites Handy holt alles, inklusive Foto
    b = phone(new_app, drive, [{"id": "b1", "name": "Topf der Gier", "quantity": 1, "price": 0.5}])
    assert b.js("syncWithDrive(true).then(syncSummary)") == "Vom anderen Gerät: 2 neu."  # zwei Karten von A
    assert b.js(CARDS) == [["a1", 2], ["a2", 1], ["b1", 1]]
    assert b.js("PhotoDB.get('a1').then(Boolean)")
    a.js("syncWithDrive(false)")
    assert a.js(CARDS) == [["a1", 2], ["a2", 1], ["b1", 1]]

    # A löscht und ändert → kommt bei B an
    a.js("(() => { const c = getCollection().filter(e => e.id !== 'a2'); c.find(e => e.id === 'a1').quantity = 5; saveCollection(c) })()")
    a.js("syncWithDrive(false)")
    assert b.js("syncWithDrive(false).then(syncSummary)") == "Vom anderen Gerät: 1 geändert, 1 gelöscht."
    assert b.js(CARDS) == [["a1", 5], ["b1", 1]]

    # beide ändern dieselbe Karte → Konflikt, danach überall gleicher Stand
    a.js("(() => { const c = getCollection(); c.find(e => e.id === 'b1').quantity = 2; saveCollection(c) })()")
    b.js("(() => { const c = getCollection(); c.find(e => e.id === 'b1').quantity = 3; saveCollection(c) })()")
    a.js("syncWithDrive(false)")
    assert b.js("syncWithDrive(false).then(syncSummary)") == "Vom anderen Gerät: 1 auf beiden Geräten bearbeitet."
    a.js("syncWithDrive(false)")
    assert a.js(CARDS) == b.js(CARDS) == [["a1", 5], ["b1", 3]]

    # nichts geändert → nichts hochladen
    before = drive.uploads
    a.js("syncWithDrive(false)")
    assert drive.uploads == before
    a.tab("einstellungen")
    a.js("renderCloudStatus()")  # der Abgleich lief hier ohne die Knöpfe, die sonst die Anzeige erneuern
    expect(a.page.locator("#driveStatus")).to_contain_text("Verbunden. Letzter Abgleich:")
