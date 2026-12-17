"""Hilfen für die Browser-Tests: die App in einer frischen Browser-Seite öffnen,
Kartendatenbank nachstellen, auf Zustände warten.

Die App besteht aus ES-Modulen – ihre Funktionen sind keine globalen Namen.
Damit Tests z. B. getCollection() im Browser aufrufen können, hängt EXPOSE an jede
Seite ein kleines Skript: Es importiert nach dem Start alle Module und macht ihre
Exporte unter window sichtbar (als Getter, damit z. B. currentDeckId immer den
aktuellen Wert liefert). Die App selbst bleibt unberührt.
"""
import json
import os
import uuid
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# ohne die Sprachdateien: die lädt die App selbst, und nur die gewählte
MODULES = sorted(f for f in os.listdir(os.path.join(ROOT, "js")) if f.endswith(".js") and not f.startswith("lang-"))
PHONE = {"width": 390, "height": 844}
SMALL_PHONE = {"width": 360, "height": 780}
# Kein Test erreicht das Internet: außer localhost lässt sich kein Rechnername auflösen. Das greift auch dort,
# wo das Abfangen der Anfragen (context.route) nicht hinkommt – Service Worker, Vorab-Verbindungen,
# Chromiums eigene Dienste. Abgefangene Anfragen bekommen ihre nachgestellte Antwort weiterhin.
OFFLINE_HOSTS = "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"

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


class App:
    """Eine Browser-Seite mit der App. page ist die Playwright-Seite, errors sammelt
    JavaScript-Fehler (der Test schlägt am Ende fehl, wenn welche auftraten),
    dialogs die Texte von alert/confirm (werden bestätigt)."""

    def __init__(self, context, base_url):
        self.context = context
        self.base_url = base_url
        self.page = context.new_page()
        self.errors = []
        self.dialogs = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("dialog", lambda d: (self.dialogs.append(d.message), d.accept()))
        self.coverage = None
        if os.environ.get("YGO_COVERAGE"):  # tools/coverage.py: welche Codezeilen die Tests ausführen
            self.coverage = context.new_cdp_session(self.page)
            self.coverage.send("Profiler.enable")
            self.coverage.send("Profiler.startPreciseCoverage", {"callCount": True, "detailed": True})

    def save_coverage(self):
        """Zählerstände der aktuellen Seite sichern (vor jedem Neuladen, sonst gehen sie verloren)."""
        if not self.coverage:
            return
        result = self.coverage.send("Profiler.takePreciseCoverage")["result"]
        scripts = [r for r in result if "/js/" in r["url"] and r["url"].startswith(self.base_url)]
        if scripts:
            path = os.path.join(os.environ["YGO_COVERAGE"], f"browser-{uuid.uuid4().hex}.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"result": scripts}, f)

    def another_tab(self):
        """Zweiter Tab im selben Browser (gemeinsamer Speicher, gemeinsame Fehlerliste)."""
        tab = App(self.context, self.base_url)
        tab.errors = self.errors
        return tab

    def open(self, storage=None, path="/index.html"):
        """App laden; storage = {Schlüssel: Wert} wird vorher in localStorage gelegt."""
        self.save_coverage()
        self.page.goto(self.base_url + path)
        if storage:
            # erst fertig starten lassen: sonst übernimmt die erste Seite die Testdaten noch selbst (zieht sie aus
            # localStorage um, meldet z. B. den Rang-Aufstieg) – und nach dem Neuladen gibt es nichts mehr zu melden
            self.ready()
            self.page.evaluate("typeof Store === 'undefined' ? null : Store.flush()")  # gebaute Fassung: kein Store sichtbar
            self.page.evaluate("(items) => { for (const [k, v] of Object.entries(items)) localStorage.setItem(k, JSON.stringify(v)) }", storage)
            self.save_coverage()
            self.page.reload()
        self.ready()
        return self

    def reload(self):
        # erst fertig speichern (die App schreibt kurz verzögert) – wie ein Mensch, der nicht in derselben Millisekunde neu lädt
        self.page.evaluate("typeof Store === 'undefined' ? null : Store.flush()")
        self.save_coverage()
        self.page.reload()
        self.ready()

    def ready(self):
        """Warten, bis die Modul-Exporte sichtbar sind und die App gestartet ist."""
        self.page.evaluate("window.__appExposed ?? false")
        self.wait("performance.getEntriesByName('ygo-ready').length > 0")

    def js(self, expression, arg=None):
        return self.page.evaluate(expression, arg) if arg is not None else self.page.evaluate(expression)

    def wait(self, expression, arg=None, timeout=10_000):
        """Warten, bis der JavaScript-Ausdruck wahr ist; liefert seinen Wert.
        (Als Funktion übergeben: ein bloßer Text würde per eval geprüft, das verbietet die CSP der App.)"""
        body = expression if expression.lstrip().startswith(("(", "async")) and "=>" in expression else f"() => ({expression})"
        return self.page.wait_for_function(body, arg=arg, timeout=timeout).json_value()

    def until(self, check, timeout=10_000):
        """Warten, bis check() auf Python-Seite wahr ist (z. B. eine nachgestellte Anfrage kam an)."""
        for _ in range(timeout // 50):
            if check():
                return
            self.page.wait_for_timeout(50)
        assert check(), "Zustand nicht erreicht"

    def text(self, selector):
        return self.page.inner_text(selector)

    def collection(self):
        return self.js("getCollection()")

    def tab(self, name):
        """Hauptbereich öffnen (scan, sammlung, decks, handel, spielen, einstellungen)."""
        self.page.click(f"#tab-{name}")

    def menu(self, trigger, item):
        """Aufklappmenü öffnen und einen Eintrag wählen – wie ein Nutzer (beide sind Selektoren)."""
        self.page.click(trigger)
        self.page.click(item)

    def entry_action(self, entry, action):
        """Bei einer Karte der Sammlungsliste (Locator) „⋯“ öffnen und edit/move/delete wählen."""
        entry.locator("[aria-haspopup=menu]").click()
        entry.locator(f"button[data-action={action}]").click()


def json_route(route, data, status=200):
    route.fulfill(status=status, headers={"Access-Control-Allow-Origin": "*"},
                  content_type="application/json", body=json.dumps(data))


def query(route):
    """(Endpunkt, Parameter) einer API-Anfrage."""
    url = urlparse(route.request.url)
    return url.path.split("/")[-1], {k: v[0] for k, v in parse_qs(url.query).items()}


def card_api(cards=(), sets=(), extra=None):
    """Nachgestellte YGOPRODeck-API: findet Karten über fname, id und cardset.
    extra(endpunkt, parameter) kann für besondere Anfragen Daten liefern (None = weiter)."""
    by_id = {c["id"]: c for c in cards}

    def handle(route):
        ep, q = query(route)
        if extra:
            data = extra(ep, q)
            if data is not None:
                return json_route(route, data)
        if ep == "checkDBVer.php":
            return json_route(route, [{"last_update": "2026-11-28 09:12:00"}])
        if q.get("banlist"):
            return json_route(route, {"data": []})
        if ep == "cardsets.php":
            return json_route(route, list(sets))
        if "id" in q:
            found = [by_id[int(i)] for i in q["id"].split(",") if int(i) in by_id]
        elif "cardset" in q:
            found = [c for c in cards if any(s["set_name"] == q["cardset"] for s in c.get("card_sets", []))]
        else:
            name = q.get("fname", "").lower()
            found = [c for c in cards if name and name in c["name"].lower()]
        if found:
            return json_route(route, {"data": found})
        return json_route(route, {"error": "No card matching your query was found in the database."}, status=400)

    return handle
