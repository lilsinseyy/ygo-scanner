"""Prüfungen ohne Browser: Seitengerüst, Namen, ids, Code-Prüfung, Typen, Übersetzungen, Einzeltests."""
import collections
import glob
import os
import re
import shutil
import subprocess
import sys

import pytest

from conftest import ROOT

JS_FILES = sorted(glob.glob(os.path.join(ROOT, "js", "*.js")))


def run(*cmd):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)


def test_index_html_is_built():
    """index.html und types/elements.d.ts entsprechen den Bausteinen in html/."""
    r = run(sys.executable, "tools/build_html.py", "--check")
    assert r.returncode == 0, r.stdout + r.stderr


def test_top_level_names_unique():
    """Das Android-Bündel setzt alle Module zu einem Skript zusammen – jeder Name nur einmal."""
    seen = collections.defaultdict(list)
    for path in JS_FILES:
        for line in open(path, encoding="utf-8"):
            m = re.match(r"^(?:export )?(?:const|let|var|function|async function|class)\s+([A-Za-z_$][\w$]*)", line)
            if m:
                seen[m.group(1)].append(os.path.basename(path))
    assert {k: v for k, v in seen.items() if len(v) > 1} == {}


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


@pytest.mark.skipif(not shutil.which("node"), reason="Node nicht installiert")
def test_unit_tests():
    """Einzeltests der Rechenlogik (tests/unit/, Test-Runner von Node)."""
    r = run("node", "--import", "./tests/unit/setup.js", "--test", *sorted(glob.glob(os.path.join(ROOT, "tests", "unit", "*.test.js"))))
    assert r.returncode == 0, r.stdout[-4000:]
