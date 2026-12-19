"""Android-App: große Dateien stückweise schreiben, Absturzbericht ins Fehlerprotokoll.

Hintergrund (v2.47): Die automatische Sicherung nach „Dokumente“ schickte die ganze Sicherung samt Fotos in einem
einzigen Aufruf über die Brücke zu Android. Mit vielen Fotos (Dutzende MB) reichte dort der Arbeitsspeicher nicht,
und Android beendete die App kurz nach dem Start – bei jedem Start wieder, weil die Sicherung nie fertig wurde.
Das nachgebildete Filesystem unten „stürzt ab“ wie das Handy, sobald ein einzelner Aufruf zu viel Text bringt.
"""
import json

# Zeichen je Aufruf, ab denen das nachgebildete Android „abstürzt“ (das echte Limit hängt vom Handy ab)
CRASH_LIMIT = 2_000_000

NATIVE = """
window.__files = {};
window.__calls = [];
window.__crashed = false;
window.__crashFile = sessionStorage.getItem('__crashFile');
const bridge = (method, o) => {
  const size = String(o.data ?? '').length;
  window.__calls.push([method, o.directory, o.path, size]);
  if (size > %d) { window.__crashed = true; throw new Error('App abgestürzt (zu viel auf einmal)'); }
};
const key = (o) => `${o.directory}/${o.path}`;
window.Capacitor = { isNativePlatform: () => true, Plugins: {
  Filesystem: {
    writeFile: async (o) => { bridge('writeFile', o); window.__files[key(o)] = o.data; return { uri: 'file:///' + key(o) }; },
    appendFile: async (o) => {
      bridge('appendFile', o);
      if (!(key(o) in window.__files)) throw new Error('Datei fehlt');
      window.__files[key(o)] += o.data;
    },
    readFile: async (o) => {
      if (o.path === 'letzter-absturz.txt' && o.directory === 'DATA' && window.__crashFile) return { data: window.__crashFile };
      throw new Error('missing');
    },
    deleteFile: async (o) => {
      window.__calls.push(['deleteFile', o.directory, o.path, 0]);
      if (o.path === 'letzter-absturz.txt') { window.__crashFile = null; sessionStorage.removeItem('__crashFile'); }
    },
  },
  YgoWidget: { update: async () => {} },
} };
""" % CRASH_LIMIT

# ein echtes, verrauschtes JPEG (Rauschen lässt sich kaum packen → groß wie ein Kartenfoto)
NOISY_PHOTO = """() => {
  const c = document.createElement('canvas');
  c.width = 700; c.height = 1000;
  const g = c.getContext('2d');
  const img = g.createImageData(c.width, c.height);
  let x = 12345;
  for (let i = 0; i < img.data.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; img.data[i] = x & 255; }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.9);
}"""

PHOTOS = 24


def big_collection(app):
    """24 Karten mit je einem Foto – zusammen rund 7 MB Sicherung, weit über CRASH_LIMIT."""
    photo = app.js(NOISY_PHOTO)
    assert len(photo) > 200_000
    cards = [{"id": f"k{i}", "name": f"Drache 🐉 {i}", "quantity": 1, "price": 1, "added": "2026-12-01T10:00:00.000Z"}
             for i in range(PHOTOS)]
    app.js("(cards) => saveCollection(cards)", cards)
    app.js("async (photo) => { for (let i = 0; i < %d; i++) await PhotoDB.set('k' + i, photo); }" % PHOTOS, photo)
    return photo


def test_sicherung_mit_vielen_fotos_stuerzt_nicht_ab(new_app):
    app = new_app(init=NATIVE).open()
    photo = big_collection(app)
    app.reload()  # Start mit großer Sammlung: hier schrieb v2.46 alles auf einmal und die App stürzte ab
    docs = ["DOCUMENTS/YGO Scanner/ygo-backup-aktuell.json"]
    app.wait("() => window.__crashed || load('ygo.lastDocsHash', null) !== null", timeout=60_000)
    assert app.js("window.__crashed") is False, "ein einzelner Aufruf war zu groß – auf dem Handy wäre die App abgestürzt"

    calls = app.js("window.__calls")
    biggest = max(size for _, _, _, size in calls)
    assert 0 < biggest <= 1_000_000
    day = app.js("localDay()")
    docs.append(f"DOCUMENTS/YGO Scanner/ygo-backup-{day}.json")
    files = app.js("window.__files")
    for path in docs:
        assert path in files, f"{path} fehlt"
        pieces = [c for c in calls if f"{c[1]}/{c[2]}" == path]
        assert len(pieces) >= 5, "große Sicherung kommt in mehreren Stücken"
        assert [m for m, *_ in pieces][0] == "writeFile" and {m for m, *_ in pieces[1:]} == {"appendFile"}
        # zusammengesetzt wieder eine vollständige, gültige Sicherung samt aller Fotos und Emojis
        data = json.loads(files[path])
        assert len(data["collection"]) == PHOTOS
        assert data["collection"][3]["name"] == "Drache 🐉 3"
        assert len(data["photos"]) == PHOTOS and data["photos"]["k0"] == photo
    assert files[docs[0]] == files[docs[1]]


def test_teilen_einer_grossen_sicherung_stueckweise(new_app):
    """„Jetzt sichern“ in der App legt die Datei zum Teilen im Cache ab – ebenfalls stückweise."""
    app = new_app(init=NATIVE).open()
    app.js("() => { window.Capacitor.Plugins.Share = { share: async (o) => { window.__shared = o; } }; }")
    app.js("async () => { const { downloadFile } = await import('./js/files.js'); "
           "await downloadFile('gross.json', JSON.stringify({ x: 'ä'.repeat(2_500_000) }), 'application/json'); }")
    app.wait("Boolean(window.__shared)")
    assert app.js("window.__crashed") is False
    assert app.js("window.__shared.files") == ["file:///CACHE/gross.json"]
    assert json.loads(app.js("window.__files['CACHE/gross.json']"))["x"] == "ä" * 2_500_000


def test_stuecke_zerteilen_keine_emojis(app):
    """Gegenprobe im Kleinen: Stückgrenze mitten in einem Emoji (zwei UTF-16-Hälften) darf es nicht zerteilen."""
    result = app.js("""async () => {
      const files = {}; const pieces = [];
      const fs = {
        writeFile: async (o) => { pieces.push(o.data); files[o.path] = o.data; return { uri: 'u' }; },
        appendFile: async (o) => { pieces.push(o.data); files[o.path] += o.data; },
      };
      const text = 'ab🐉cd🐉🐉e';
      const out = await writeTextInChunks(fs, { path: 'p', directory: 'DATA', text }, 3);
      const lone = (s) => /[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?:^|[^\\uD800-\\uDBFF])[\\uDC00-\\uDFFF]/.test(s);
      const one = await writeTextInChunks(fs, { path: 'q', directory: 'DATA', text: '' }, 3);
      return { same: files.p === text, pieces, broken: pieces.some(lone), uri: out.uri, empty: files.q, one };
    }""")
    assert result["same"] and result["uri"] == "u"
    assert result["broken"] is False, f"Emoji zerteilt: {result['pieces']}"
    assert all(len(p) <= 3 for p in result["pieces"])
    assert result["empty"] == ""  # leerer Text: Datei wird trotzdem angelegt


def test_absturzbericht_landet_im_fehlerprotokoll(new_app):
    crash = ("2026-12-19T13:35:12+0100\njava.lang.OutOfMemoryError: Failed to allocate 134217744 byte allocation\n"
             "at java.lang.StringFactory.newStringFromChars(StringFactory.java)\nat org.json.JSONTokener.nextString(JSONTokener.java:209)\n"
             "at org.json.JSONTokener.nextValue(JSONTokener.java:111)\nat com.getcapacitor.MessageHandler.postMessage(MessageHandler.java:40)\n"
             "Ursache: java.lang.OutOfMemoryError: Failed to allocate\nThread: JavaBridge\n")
    app = new_app(init=f"sessionStorage.setItem('__crashFile', {json.dumps(crash)});" + NATIVE).open()
    app.wait("getErrorLog().some(e => e.where.startsWith('Android-Absturz'))")
    entry = app.js("getErrorLog().find(e => e.where.startsWith('Android-Absturz'))")
    assert entry["where"] == "Android-Absturz 2026-12-19T13:35:12+0100"
    assert entry["msg"].startswith("Absturz: java.lang.OutOfMemoryError: Failed to allocate 134217744")
    assert entry["stack"].startswith("Ursache: java.lang.OutOfMemoryError")
    assert "StringFactory" in entry["stack"]
    assert ["deleteFile", "DATA", "letzter-absturz.txt", 0] in app.js("window.__calls")
    # nach dem Löschen: nächster Start trägt nichts Neues ein
    app.reload()
    app.page.wait_for_timeout(500)
    assert len([e for e in app.js("getErrorLog()") if e["where"].startswith("Android-Absturz")]) == 1


def test_ohne_absturz_kein_eintrag(new_app):
    app = new_app(init=NATIVE).open()
    app.page.wait_for_timeout(500)
    assert not [e for e in app.js("getErrorLog()") if e["where"].startswith("Android-Absturz")]
    assert not [c for c in app.js("window.__calls") if c[0] == "deleteFile"]
