"""Sicherungen: interne Android-Sicherung, Google Drive (verbinden, anlegen, aktualisieren,
wiederherstellen, fehlende Einrichtung), Wiederherstellung nach Neuinstallation."""
import json
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect

# Nachgestellte Android-Plugins: Dateispeicher (übersteht ein Neuladen) und Google-Anmeldung
NATIVE = """
window.__fs = JSON.parse(sessionStorage.getItem('__fs') || '{}');
const persist = () => sessionStorage.setItem('__fs', JSON.stringify(window.__fs));
window.__driveMode = sessionStorage.getItem('__driveMode') || 'ok';
window.Capacitor = { isNativePlatform: () => true, Plugins: {
  Filesystem: {
    writeFile: async (o) => { window.__fs[o.directory + '/' + o.path] = o.data; persist(); return { uri: 'file://' + o.path }; },
    readFile: async (o) => { const d = window.__fs[o.directory + '/' + o.path]; if (d == null) throw new Error('missing'); return { data: d }; },
  },
  Share: { share: async () => {} },
  DriveAuth: { authorize: async (o) => {
    if (window.__driveMode === 'setup') { const e = new Error('dev'); e.code = 'SETUP'; throw e; }
    if (!o.interactive && window.__driveMode === 'consent') { const e = new Error('c'); e.code = 'NEEDS_CONSENT'; throw e; }
    return { accessToken: 'tok123' };
  } },
}};
"""
INTERNAL = "DATA/backup/ygo-backup.json"


class FakeDrive:
    """Google Drive mit einer Datei, nur mit dem richtigen Zugangsschlüssel."""

    def __init__(self):
        self.files = {}
        self.calls = []

    def __call__(self, route):
        req = route.request
        url = urlparse(req.url)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        headers = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}
        reply = lambda status, data: route.fulfill(status=status, headers=headers, body=data if isinstance(data, str) else json.dumps(data))
        self.calls.append(f"{req.method} {url.path}")
        if req.headers.get("authorization") != "Bearer tok123":
            return reply(401, {})
        if req.method == "POST" and url.path == "/upload/drive/v3/files":
            body = req.post_data or ""
            self.files["f1"] = body.split("Content-Type: application/json\r\n\r\n")[-1].rsplit("\r\n--", 1)[0]
            return reply(200, {"id": "f1"})
        if req.method == "PATCH" and url.path.startswith("/upload/drive/v3/files/"):
            fid = url.path.split("/")[-1]
            if fid not in self.files:
                return reply(404, {})
            self.files[fid] = req.post_data
            return reply(200, {"id": fid})
        if req.method == "GET" and url.path == "/drive/v3/files":
            files = [{"id": k, "modifiedTime": "2026-12-01T09:00:00Z", "size": str(len(v))} for k, v in self.files.items()]
            return reply(200, {"files": files[:1]})
        if req.method == "GET" and url.path.startswith("/drive/v3/files/") and q.get("alt") == "media":
            return reply(200, self.files[url.path.split("/")[-1]])
        return reply(400, {})

    def backup(self):
        return json.loads(self.files["f1"])


def test_sicherungen(new_app):
    drive = FakeDrive()
    app = new_app(init=NATIVE)
    app.context.route("https://www.googleapis.com/**", drive)
    app.open({"ygo.collection": [{"id": "a", "name": "Dunkler Magier", "quantity": 3, "price": 5}, {"id": "b", "name": "Kuriboh", "quantity": 1}],
              "ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    app.js("PhotoDB.set('a', 'data:image/jpeg;base64,/9j/4AAQ')")
    app.reload()
    pg = app.page
    cards = lambda: sorted(app.js("getCollection().map(e => [e.name, e.quantity])"))

    # A) interne Android-Sicherung beim Start – auf die mit dem Foto warten: die Ablage überlebt das Neuladen,
    # und die Sicherung vom Start davor (noch ohne Foto) liegt dort, bis die neue fertig geschrieben ist
    with_photo = f"() => {{ const b = JSON.parse(window.__fs['{INTERNAL}'] ?? 'null'); return b && Object.keys(b.photos).length ? JSON.stringify(b) : null; }}"
    internal = json.loads(app.wait(with_photo))
    assert len(internal["collection"]) == 2
    assert len(internal["photos"]) == 1
    app.tab("einstellungen")
    expect(pg.locator("#cloudSection")).to_be_visible()
    expect(pg.locator("#internalStatus")).to_contain_text("Android-Sicherung: Stand vom")

    # B) Google Drive verbinden → Datei anlegen
    pg.click("#driveConnect")
    expect(pg.locator("#driveStatus")).to_contain_text("Verbunden")
    expect(pg.locator("#driveBackup")).to_be_visible()
    expect(pg.locator("#driveConnect")).to_be_hidden()
    assert len(drive.backup()["collection"]) == 2
    assert len(drive.backup()["photos"]) == 1

    # danach wird dieselbe Datei aktualisiert, nicht neu angelegt
    app.js("(() => { const c = getCollection(); c[0].quantity = 4; saveCollection(c) })()")
    pg.click("#driveBackup")
    app.until(lambda: any(c.startswith("PATCH") for c in drive.calls))
    assert drive.backup()["collection"][0]["quantity"] == 4

    # Wiederherstellen aus Drive in eine leere Sammlung
    app.js("saveCollection([])")
    pg.click("#driveRestore")
    app.wait("getCollection().length === 2")
    assert cards() == [["Dunkler Magier", 4], ["Kuriboh", 1]]

    # fehlende Google-Einrichtung → verständlicher Hinweis
    app.js("save('ygo.drive', { connected: false }); sessionStorage.setItem('__driveMode', 'setup'); window.__driveMode = 'setup'; renderCloudStatus()")
    pg.click("#driveConnect")
    expect(pg.locator("#driveError")).to_have_text(
        "Google-Drive ist für diese App noch nicht eingerichtet (Google-Cloud-Projekt fehlt oder ist unvollständig).")

    # Neuinstallation: App-Daten weg, Android-Sicherung bleibt → wird übernommen
    app.js("Store.clear().then(() => { localStorage.clear(); sessionStorage.setItem('__driveMode', 'ok') })")
    app.reload()
    app.wait("getCollection().length === 2")
    assert cards() == [["Dunkler Magier", 3], ["Kuriboh", 1]]  # Stand der Android-Sicherung
    assert app.js("PhotoDB.get('a').then(Boolean)")
