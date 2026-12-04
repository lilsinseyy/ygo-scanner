"""Nur für die Tests (tests/test_browser.py setzt PYTHONPATH hierher, Python lädt die Datei
beim Start automatisch).

Die App besteht aus ES-Modulen – ihre Funktionen sind keine globalen Namen mehr.
Damit die Tests weiter z. B. saveCollection(...) im Browser aufrufen können, hängt
diese Datei an jede neue Browser-Seite ein kleines Skript: Es importiert nach dem
Start alle Module und macht ihre Exporte unter window sichtbar (als Getter, damit
z. B. currentDeckId immer den aktuellen Wert liefert). Die App selbst bleibt unberührt.
Die gebündelte Android-Fassung (tools/bundle.py) ist ein normales Skript – dort sind
die Namen ohnehin global, das Skript tut dann nichts.
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODULES = sorted(f for f in os.listdir(os.path.join(ROOT, "js")) if f.endswith(".js"))

EXPOSE = """(() => {
  const modules = %s;
  window.__appExposed = new Promise((done) => {
    document.addEventListener('DOMContentLoaded', async () => {
      if (!document.querySelector('script[type="module"][src$="js/main.js"]')) return done(false);
      for (const file of modules) {
        const ns = await import(new URL('js/' + file, location.href).href);
        for (const name of Object.keys(ns)) {
          Object.defineProperty(window, name, {
            get: () => ns[name],
            // Modul-Variablen lassen sich von außen nicht setzen – lieber laut scheitern als still nichts tun
            set: () => { throw new TypeError(`${name} ist ein Modul-Export und von außen nicht änderbar`); },
            configurable: true,
          });
        }
      }
      done(true);
    });
  });
})();""" % json.dumps(MODULES)

try:
    from playwright.sync_api._generated import Browser, Page
except ImportError:  # Playwright nicht installiert – nichts zu tun
    Browser = None

if Browser is not None:
    _new_context = Browser.new_context
    _new_page = Browser.new_page

    def new_context(self, *args, **kwargs):
        context = _new_context(self, *args, **kwargs)
        context.add_init_script(EXPOSE)
        return context

    def new_page(self, *args, **kwargs):
        page = _new_page(self, *args, **kwargs)
        page.context.add_init_script(EXPOSE)
        return page

    Browser.new_context = new_context
    Browser.new_page = new_page

    # Nach jedem Laden warten, bis die Exporte sichtbar sind – sonst kann ein Test
    # schneller sein als das Freigabe-Skript.
    def _wait_exposed(page):
        try:
            page.evaluate("window.__appExposed ?? false")
        except Exception:  # Seite ohne App (z. B. about:blank) oder schon wieder weg
            pass

    for _name in ("goto", "reload"):
        def _wrap(original):
            def wrapped(self, *args, **kwargs):
                result = original(self, *args, **kwargs)
                _wait_exposed(self)
                return result
            return wrapped
        setattr(Page, _name, _wrap(getattr(Page, _name)))
