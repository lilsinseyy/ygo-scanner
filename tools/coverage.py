"""Testabdeckung: welche Zeilen von js/ führen die Tests aus?

Misst die Einzeltests (Node) und die Browser-Tests (Chromium) und legt beides zusammen.
Eine Zeile zählt als abgedeckt, wenn ein Test sie mindestens einmal ausgeführt hat.

  python3 tools/coverage.py            Tabelle je Datei, schlechteste zuerst
  python3 tools/coverage.py camera.js  zusätzlich die nicht ausgeführten Zeilen dieser Datei
  python3 tools/coverage.py --reuse    letzte Messung erneut auswerten (ohne Tests)
  python3 tools/coverage.py --reuse --min 94   … und mit Fehler beenden, wenn es weniger als 94 % sind

In der CI laufen die Tests mit YGO_COVERAGE und NODE_V8_COVERAGE (siehe tests.yml), danach
wertet dieses Skript mit --reuse aus.

Grundlage sind die Zähler der JavaScript-Engine V8 (dieselben Daten wie in den
Chrome-Entwicklertools): je Codeabschnitt, wie oft er lief.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, ".coverage-data")


def run_tests():
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(os.path.join(OUT, "unit"))
    unit_files = sorted(glob.glob(os.path.join(ROOT, "tests", "unit", "*.test.js")))
    env = {**os.environ, "NODE_V8_COVERAGE": os.path.join(OUT, "unit")}
    subprocess.run(["node", "--import", "./tests/unit/setup.js", "--test", *unit_files], cwd=ROOT, env=env,
                   check=True, stdout=subprocess.DEVNULL)
    env = {**os.environ, "YGO_COVERAGE": OUT}
    result = subprocess.run([sys.executable, "-m", "pytest", "-q", "tests/browser"], cwd=ROOT, env=env)
    if result.returncode:
        print("Achtung: nicht alle Browser-Tests bestanden – die Zahlen sind unvollständig.\n")


def file_of(url):
    """js/…-Datei zu einer Skript-Adresse (file:// bei Node, http:// im Browser) – sonst None
    (z. B. Skripte von ESLint oder Vite, die in der CI mitgezählt werden)."""
    parsed = urlparse(url)
    if parsed.scheme == "file":
        folder, name = os.path.split(parsed.path)
        ok = folder == os.path.join(ROOT, "js")
    else:
        m = re.fullmatch(r"/js/([\w.-]+\.js)", parsed.path)
        ok, name = bool(m), m.group(1) if m else ""
    return name if ok and not name.startswith("lang-") else None


def executed_lines(source, functions):
    """Zeilen mit Code, der lief, und Zeilen mit Code, der nie lief."""
    count = [None] * len(source)
    # äußere Bereiche zuerst, innere überschreiben sie (V8 schachtelt Funktionen und Blöcke)
    ranges = sorted((r for f in functions for r in f["ranges"]), key=lambda r: (r["startOffset"], -r["endOffset"]))
    for r in ranges:
        for i in range(r["startOffset"], min(r["endOffset"], len(source))):
            count[i] = r["count"]
    ran, never = set(), set()
    line = 1
    for i, ch in enumerate(source):
        if ch == "\n":
            line += 1
        elif not ch.isspace() and count[i] is not None:
            (ran if count[i] > 0 else never).add(line)
    return ran, never - ran


def code_lines(source):
    """Zeilen, die Code enthalten (keine Leer- und reinen Kommentarzeilen)."""
    lines, in_block = set(), False
    for no, text in enumerate(source.split("\n"), 1):
        t = text.strip()
        if in_block:
            if "*/" in t:
                in_block = False
                t = t.split("*/", 1)[1].strip()
            else:
                continue
        if t.startswith("/*") and "*/" not in t:
            in_block = True
            continue
        if t and not t.startswith(("//", "/*", "*")):
            lines.add(no)
    return lines


def collect():
    covered = {}
    sources = {}
    for path in glob.glob(os.path.join(OUT, "**", "*.json"), recursive=True):
        for script in json.load(open(path, encoding="utf-8")).get("result", []):
            name = file_of(script["url"])
            if not name:
                continue
            if name not in sources:
                sources[name] = open(os.path.join(ROOT, "js", name), encoding="utf-8").read()
            ran, _ = executed_lines(sources[name], script["functions"])
            covered.setdefault(name, set()).update(ran)
    return covered


def ranges(numbers):
    """1 2 3 7 8 → „1–3, 7–8“"""
    out, start, prev = [], None, None
    for n in sorted(numbers):
        if start is None:
            start = prev = n
        elif n == prev + 1:
            prev = n
        else:
            out.append(f"{start}–{prev}" if prev > start else str(start))
            start = prev = n
    if start is not None:
        out.append(f"{start}–{prev}" if prev > start else str(start))
    return ", ".join(out)


def report(covered, details):
    """Tabelle ausgeben; liefert den Gesamtanteil."""
    rows = []
    total_code = total_hit = 0
    for path in sorted(glob.glob(os.path.join(ROOT, "js", "*.js"))):
        name = os.path.basename(path)
        if name.startswith("lang-"):
            continue
        source = open(path, encoding="utf-8").read()
        code = code_lines(source)
        hit = covered.get(name, set()) & code
        total_code += len(code)
        total_hit += len(hit)
        rows.append((len(hit) / max(len(code), 1), name, len(hit), len(code), code - hit))
    print(f"{'Datei':<22} {'abgedeckt':>9}  Zeilen")
    for share, name, hit, code, _ in sorted(rows):
        print(f"{name:<22} {share:>8.0%}  {hit}/{code}")
    print(f"\n{'insgesamt':<22} {total_hit / total_code:>8.0%}  {total_hit}/{total_code}")
    for share, name, hit, code, missing in rows:
        if name in details:
            print(f"\nNie ausgeführt in {name}: {ranges(missing) or '–'}")
    return total_hit / total_code


if __name__ == "__main__":
    argv = sys.argv[1:]
    minimum = float(argv[argv.index("--min") + 1]) if "--min" in argv else None
    files = [a for a in argv if a.endswith(".js")]
    if "--reuse" not in argv:
        run_tests()
    total = report(collect(), files)
    if minimum is not None and total * 100 < minimum:
        sys.exit(f"\nTestabdeckung {total:.1%} liegt unter dem Minimum von {minimum:g} %.")
