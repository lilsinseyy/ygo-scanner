"""Fasst für die Android-App alle Module und Stylesheets zu je einer Datei zusammen
(weniger Dateien = schnellerer Start). Die Einzeldateien bleiben zusätzlich erhalten
(Offline-Liste im sw.js).

Die Module kommen in genau der Reihenfolge hintereinander, in der der Browser sie
auswerten würde (Tiefensuche ab js/main.js, Importe in ihrer Reihenfolge). Danach
fallen import-Zeilen und das Wort „export“ weg: Weil jeder Name im Projekt nur
einmal vorkommt (tests/test_checks.py prüft das), entsteht daraus ein gleichwertiges,
normales Skript.

  python3 tools/bundle.py <Zielordner>     (Zielordner enthält index.html, js/, css/)
"""
import os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from module_order import IMPORT, EXPORT, module_order  # noqa: E402

out = sys.argv[1]
html_path = os.path.join(out, "index.html")
html = open(html_path, encoding="utf-8").read()
entry_tag = '  <script type="module" src="js/main.js"></script>\n'
styles = re.findall(r'  <link rel="stylesheet" href="(css/[^"]+)">\n', html)
if entry_tag not in html or not styles:
    sys.exit("Einstiegs-Modul oder Stylesheets in index.html nicht gefunden.")

modules = module_order(os.path.join(out, "js"))
parts = []
for name in modules:
    code = open(os.path.join(out, "js", name), encoding="utf-8").read()
    code = EXPORT.sub("", IMPORT.sub("", code))
    if re.search(r"^\s*(import|export)\b", code, re.M):
        sys.exit(f"{name}: import/export in unbekannter Form – bitte bundle.py anpassen.")
    parts.append(f"/* ---- js/{name} ---- */\n{code}")
js = "'use strict';\n\n" + "\n;\n".join(parts)
css = "\n".join(f"/* ---- {c} ---- */\n" + open(os.path.join(out, c), encoding="utf-8").read() for c in styles)
open(os.path.join(out, "app.js"), "w", encoding="utf-8").write(js)
open(os.path.join(out, "app.css"), "w", encoding="utf-8").write(css)

first_style = f'  <link rel="stylesheet" href="{styles[0]}">\n'
html = html.replace(first_style, '  <link rel="stylesheet" href="app.css">\n', 1)
for c in styles[1:]:
    html = html.replace(f'  <link rel="stylesheet" href="{c}">\n', "", 1)
html = html.replace(entry_tag, '  <script src="app.js" defer></script>\n', 1)
open(html_path, "w", encoding="utf-8").write(html)
print(f"app.js: {len(modules)} Module, {len(js) // 1024} KB · app.css: {len(styles)} Stylesheets, {len(css) // 1024} KB")
