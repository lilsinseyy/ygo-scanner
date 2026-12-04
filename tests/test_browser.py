"""Browser-Tests: jeder Ablauf in tests/browser/ steuert die App per Playwright.

Der Ablauf läuft als eigener Prozess und schreibt Zwischenergebnisse als Zeilen
„Beschriftung: Wert“. Jede Erwartung aus tests/expectations.py ist ein eigener
Unter-Test – schlägt einer fehl, steht genau diese Aussage im Bericht.
"""
import os
import re
import subprocess
import sys

import pytest

from conftest import ROOT
from expectations import EXPECT

pytest.importorskip("playwright")

# tests/support/sitecustomize.py macht die Modul-Exporte im Browser für die Abläufe sichtbar
SUPPORT = os.path.join(ROOT, "tests", "support")
VITE = os.path.join(ROOT, "node_modules", ".bin", "vite")


@pytest.mark.parametrize("name", list(EXPECT))
def test_browser(name, base_url, subtests):
    if name == "bundle" and not os.path.exists(VITE):
        pytest.skip("Vite nicht installiert (npm install)")
    env = {**os.environ, "BASE_URL": base_url,
           "PYTHONPATH": os.pathsep.join(filter(None, [SUPPORT, os.environ.get("PYTHONPATH")]))}
    proc = subprocess.run([sys.executable, os.path.join(ROOT, "tests", "browser", f"{name}.py")],
                          cwd=ROOT, env=env, capture_output=True, text=True, timeout=600)
    out = proc.stdout
    assert proc.returncode == 0, f"Ablauf abgebrochen:\n{proc.stderr[-2000:]}\n--- Ausgabe ---\n{out[-2000:]}"
    for pattern in EXPECT[name]:
        with subtests.test(msg=pattern):
            assert re.search(pattern, out), f"nicht gefunden: {pattern}\n--- Ausgabe ---\n{out[-3000:]}"
    assert "errors: []" in out, f"JavaScript-Fehler in der App:\n{out[-2000:]}"
