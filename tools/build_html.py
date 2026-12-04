"""Setzt index.html aus den Bausteinen in html/ zusammen.

html/seite.html ist das Gerüst (Kopf, Kopfzeile, Hauptbereich). Jede Zeile
„<!-- @include name.html -->“ wird durch die Datei html/name.html ersetzt –
ein Baustein je App-Bereich (scannen, sammlung, decks, handel, spielen,
einstellungen) plus Startanimation, Menüleiste und Dialoge.

index.html bleibt im Projekt (GitHub Pages und die Android-App laden sie direkt),
wird aber nur noch hier erzeugt – Änderungen immer in html/ machen.

Nebenbei entsteht types/elements.d.ts: für jede id der Elementtyp (Eingabefeld,
Dialog, Knopf …), damit TypeScript els.<id> prüfen kann.

  python3 tools/build_html.py           index.html und types/elements.d.ts neu schreiben
  python3 tools/build_html.py --check   nur prüfen, ob beide aktuell sind
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS = os.path.join(ROOT, "html")
TARGET = os.path.join(ROOT, "index.html")
TYPES = os.path.join(ROOT, "types", "elements.d.ts")
TAG_TYPES = {
    "a": "HTMLAnchorElement", "button": "HTMLButtonElement", "canvas": "HTMLCanvasElement",
    "details": "HTMLDetailsElement", "dialog": "HTMLDialogElement", "form": "HTMLFormElement",
    "img": "HTMLImageElement", "input": "HTMLInputElement", "ol": "HTMLOListElement",
    "output": "HTMLOutputElement", "progress": "HTMLProgressElement", "select": "HTMLSelectElement",
    "svg": "SVGSVGElement", "table": "HTMLTableElement", "textarea": "HTMLTextAreaElement",
    "ul": "HTMLUListElement", "video": "HTMLVideoElement", "summary": "HTMLElement",
}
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


def element_types(html):
    rows = []
    for tag, eid in re.findall(r"<([a-z][a-z0-9]*)\b[^>]*?\sid=\"([^\"]+)\"", html):
        key = eid if re.fullmatch(r"[A-Za-z_$][\w$]*", eid) else json.dumps(eid)
        rows.append(f"  {key}: {TAG_TYPES.get(tag, 'HTMLElement')};")
    return ("// Erzeugt von tools/build_html.py aus den ids in html/ – nicht von Hand ändern.\n"
            "export interface Elements {\n" + "\n".join(rows) + "\n}\n")


if __name__ == "__main__":
    html = build()
    types = element_types(html)
    if "--check" in sys.argv:
        current = open(TARGET, encoding="utf-8").read()
        current_types = open(TYPES, encoding="utf-8").read() if os.path.exists(TYPES) else ""
        if current != html or current_types != types:
            sys.exit("index.html oder types/elements.d.ts nicht aktuell – bitte python3 tools/build_html.py ausführen.")
        print(f"index.html aktuell ({html.count(chr(10))} Zeilen aus {len(INCLUDE.findall(open(os.path.join(PARTS, 'seite.html'), encoding='utf-8').read()))} Bausteinen)")
    else:
        open(TARGET, "w", encoding="utf-8").write(html)
        os.makedirs(os.path.dirname(TYPES), exist_ok=True)
        open(TYPES, "w", encoding="utf-8").write(types)
        print(f"index.html geschrieben ({html.count(chr(10))} Zeilen)")
