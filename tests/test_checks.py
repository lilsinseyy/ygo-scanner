"""Prüfungen ohne Browser: Seitengerüst, ids, Code-Prüfung, Typen, Übersetzungen, Einzeltests."""
import glob
import os
import re
import shutil
import subprocess
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

JS_FILES = sorted(glob.glob(os.path.join(ROOT, "js", "*.js")))


def run(*cmd):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)


def test_index_html_is_built():
    """index.html und types/elements.d.ts entsprechen den Bausteinen in html/."""
    r = run(sys.executable, "tools/build_html.py", "--check")
    assert r.returncode == 0, r.stdout + r.stderr


def test_used_element_ids_exist():
    """Jedes els.name / $('name') im Code hat ein Element mit dieser id."""
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    ids = set(re.findall(r'\bid="([^"]+)"', html))
    missing = {}
    for path in JS_FILES:
        if os.path.basename(path).startswith("lang-"):
            continue
        code = open(path, encoding="utf-8").read()
        for name in re.findall(r"\bels\.([A-Za-z_]\w*)", code) + re.findall(r"\$\('([\w-]+)'\)", code):
            if name not in ids:
                missing.setdefault(name, os.path.basename(path))
    assert missing == {}


def test_no_import_cycles():
    """Kein Modul darf über Umwege sich selbst importieren (Schichten: Grundlage → Daten → Anzeige).
    main.js zählt nicht – es lädt als Einstieg alle Module."""
    graph = {}
    for path in JS_FILES:
        name = os.path.basename(path)
        code = open(path, encoding="utf-8").read()
        graph[name] = [] if name == "main.js" else re.findall(r"from '\./([^']+)'", code)
    cycles = []
    state = {}

    def visit(node, stack):
        state[node] = "läuft"
        for dep in graph.get(node, []):
            if state.get(dep) == "läuft":
                cycles.append(" → ".join(stack[stack.index(dep):] + [dep]))
            elif dep not in state:
                visit(dep, stack + [dep])
        state[node] = "fertig"

    for node in graph:
        if node not in state:
            visit(node, [node])
    assert cycles == []


@pytest.mark.skipif(not shutil.which("eslint"), reason="ESLint nicht installiert (läuft in GitHub als eigener Schritt)")
def test_eslint():
    r = run("eslint", "js", "tests/unit")
    assert r.returncode == 0, r.stdout[-3000:]


@pytest.mark.skipif(not shutil.which("tsc"), reason="TypeScript nicht installiert (läuft in GitHub als eigener Schritt)")
def test_types():
    r = run("tsc", "-p", ".")
    assert r.returncode == 0, r.stdout[-3000:]


def test_translations_complete():
    r = run(sys.executable, "tools/i18n_check.py")
    assert r.returncode == 0, r.stdout


def test_css_without_leftovers():
    """Tote Regeln, ungenutzte Variablen und Animationen, Doppeltes im CSS (tools/css_check.py)."""
    r = run(sys.executable, "tools/css_check.py")
    assert r.returncode == 0, r.stdout


@pytest.mark.skipif(not shutil.which("node"), reason="Node nicht installiert")
def test_unit_tests():
    """Einzeltests der Rechenlogik (tests/unit/, Test-Runner von Node)."""
    r = run("node", "--import", "./tests/unit/setup.js", "--test", *sorted(glob.glob(os.path.join(ROOT, "tests", "unit", "*.test.js"))))
    assert r.returncode == 0, r.stdout[-4000:]


def test_datenschutz_nennt_jeden_fremden_server():
    """Jeder fremde Server, den die App laut Content-Security-Policy erreichen darf, steht in der
    Datenschutzerklärung – im deutschen und im englischen Teil. Kommt ein Dienst dazu, schlägt dieser Test an."""
    page = open(os.path.join(ROOT, "html", "seite.html"), encoding="utf-8").read()
    csp = re.search(r'http-equiv="Content-Security-Policy"\s+content="([^"]+)"', page).group(1)
    hosts = sorted(set(re.findall(r"https://([a-z0-9.-]+)", csp)))
    assert hosts, "keine fremden Server in der CSP gefunden – Muster prüfen"
    privacy = open(os.path.join(ROOT, "privacy.html"), encoding="utf-8").read()
    german, english = privacy.split("<hr>")
    missing = [f"{h} ({part})" for h in hosts for part, text in (("deutsch", german), ("englisch", english)) if h not in text]
    assert missing == [], "fehlt in privacy.html"


def test_css_werkzeug_kennt_nur_echte_varianten():
    """css_clean darf nur echte Varianten (eine je Karte) als unvereinbar ansehen – sonst hält es
    Regeln für getrennt, die dasselbe Element treffen (field-swatch field-forest, sleeve-gold sleeve-preview)."""
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    from css_clean import may_overlap
    assert may_overlap([".field-swatch"], [".field-swatch.field-forest"])
    assert may_overlap([".field-swatch"], [".field-forest"])
    assert may_overlap([".sleeve-preview .slot"], [".sleeve-gold .slot"])
    assert may_overlap([".back-to-matches"], [".back-eye"])
    assert not may_overlap([".gcard.frame-holo"], [".gcard.frame-gold"])
    assert not may_overlap([".gcard.frame-holo"], [".gcard.back-eye"])


@pytest.mark.parametrize("test, inline, marked", [(False, True, False), (True, False, True)])
def test_android_csp(tmp_path, monkeypatch, test, inline, marked):
    """Die normale APK erlaubt Inline-Skripte (Capacitor-Brücke); die Test-APK „CSP-Test“ nicht –
    dafür trägt sie die Markierung, an der js/csp-test.js den Hinweisbalken zeigt."""
    sys.path.insert(0, os.path.join(ROOT, "android-overlay"))
    import patch_android
    (tmp_path / "www").mkdir()
    shutil.copy(os.path.join(ROOT, "index.html"), tmp_path / "www" / "index.html")
    monkeypatch.setattr(patch_android, "ROOT", str(tmp_path))
    patch_android.patch_csp(test)
    html = (tmp_path / "www" / "index.html").read_text(encoding="utf-8")
    csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]*)"', html).group(1)
    assert ("'unsafe-inline'" in csp.split("script-src")[1].split(";")[0]) is inline
    assert ("<html data-csp-test" in html) is marked
