"""Fasst für die Android-App alle Skripte und Stylesheets zu je einer Datei zusammen
(weniger Dateien = schnellerer Start). Reihenfolge wie in index.html, damit sich
nichts ändert. Die Einzeldateien bleiben zusätzlich erhalten (Offline-Liste im sw.js).

  python3 tools/bundle.py <Zielordner>     (Zielordner enthält index.html, js/, css/)
"""
import os, re, sys

out = sys.argv[1]
html_path = os.path.join(out, "index.html")
html = open(html_path, encoding="utf-8").read()
scripts = re.findall(r'  <script src="(js/[^"]+)" defer></script>\n', html)
styles = re.findall(r'  <link rel="stylesheet" href="(css/[^"]+)">\n', html)
if not scripts or not styles:
    sys.exit("Keine Skripte/Stylesheets in index.html gefunden.")

js = "\n;\n".join(f"/* ---- {s} ---- */\n" + open(os.path.join(out, s), encoding="utf-8").read() for s in scripts)
css = "\n".join(f"/* ---- {c} ---- */\n" + open(os.path.join(out, c), encoding="utf-8").read() for c in styles)
open(os.path.join(out, "app.js"), "w", encoding="utf-8").write(js)
open(os.path.join(out, "app.css"), "w", encoding="utf-8").write(css)

first_style = f'  <link rel="stylesheet" href="{styles[0]}">\n'
html = html.replace(first_style, '  <link rel="stylesheet" href="app.css">\n', 1)
for c in styles[1:]:
    html = html.replace(f'  <link rel="stylesheet" href="{c}">\n', "", 1)
first_script = f'  <script src="{scripts[0]}" defer></script>\n'
html = html.replace(first_script, '  <script src="app.js" defer></script>\n', 1)
for s in scripts[1:]:
    html = html.replace(f'  <script src="{s}" defer></script>\n', "", 1)
open(html_path, "w", encoding="utf-8").write(html)
print(f"app.js: {len(scripts)} Skripte, {len(js) // 1024} KB · app.css: {len(styles)} Stylesheets, {len(css) // 1024} KB")
