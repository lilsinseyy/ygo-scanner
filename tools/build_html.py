"""Setzt index.html aus den Bausteinen in html/ zusammen.

html/seite.html ist das Gerüst (Kopf, Kopfzeile, Hauptbereich). Jede Zeile
„<!-- @include name.html -->“ wird durch die Datei html/name.html ersetzt –
ein Baustein je App-Bereich (scannen, sammlung, decks, handel, spielen,
einstellungen) plus Startanimation, Menüleiste und Dialoge.

index.html bleibt im Projekt (GitHub Pages und die Android-App laden sie direkt),
wird aber nur noch hier erzeugt – Änderungen immer in html/ machen.

  python3 tools/build_html.py           index.html neu schreiben
  python3 tools/build_html.py --check   nur prüfen, ob index.html aktuell ist
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS = os.path.join(ROOT, "html")
TARGET = os.path.join(ROOT, "index.html")
INCLUDE = re.compile(r"^[ \t]*<!-- @include ([\w-]+\.html) -->\n", re.M)
NOTE = "<!-- Erzeugt von tools/build_html.py aus html/ – bitte dort ändern. -->\n"


def build():
    used = []

    def insert(match):
        name = match.group(1)
        used.append(name)
        return open(os.path.join(PARTS, name), encoding="utf-8").read()

    page = open(os.path.join(PARTS, "seite.html"), encoding="utf-8").read()
    html = INCLUDE.sub(insert, page)
    unused = sorted(set(os.listdir(PARTS)) - set(used) - {"seite.html"})
    if unused:
        sys.exit(f"Bausteine werden nicht eingebunden: {', '.join(unused)}")
    doctype, rest = html.split("\n", 1)
    return f"{doctype}\n{NOTE}{rest}"


if __name__ == "__main__":
    html = build()
    if "--check" in sys.argv:
        current = open(TARGET, encoding="utf-8").read()
        if current != html:
            sys.exit("index.html ist nicht aktuell – bitte python3 tools/build_html.py ausführen.")
        print(f"index.html aktuell ({html.count(chr(10))} Zeilen aus {len(INCLUDE.findall(open(os.path.join(PARTS, 'seite.html'), encoding='utf-8').read()))} Bausteinen)")
    else:
        open(TARGET, "w", encoding="utf-8").write(html)
        print(f"index.html geschrieben ({html.count(chr(10))} Zeilen)")
