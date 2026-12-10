"""Prüft css/*.css auf typische Altlasten und Tippfehler.

  - Klassen und IDs in Selektoren, die weder im HTML noch im JavaScript vorkommen (tote Regeln)
  - CSS-Variablen, die benutzt, aber nirgends festgelegt werden – und umgekehrt
  - @keyframes, die keine Animation benutzt, und Animationen ohne @keyframes
  - dieselbe Eigenschaft zweimal in einer Regel, leere Regeln und leere @media-Blöcke
  - derselbe Selektor mehrfach im selben Zusammenhang (@media …) – gehört zusammengelegt
    (Ausnahmen mit Begründung in KEEP_APART)

  python3 tools/css_check.py        → Liste der Funde, Fehlercode 1 wenn es welche gibt

Ob Eigenschaften und Werte gültig sind, prüft der Browser selbst (tests/browser/test_smoke.py).
"""
import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Doppelte Blöcke, die getrennt bleiben MÜSSEN: dazwischen setzt eine Regel gleicher Spezifität
# dieselbe Eigenschaft für dieselben Elemente – zusammengelegt gewänne die jeweils andere Angabe.
KEEP_APART = {
    ("01-grundlagen.css", ".tabbar"): "@media (min-width: 720px) .tabbar setzt border, left und right",
    ("08-spiel.css", ".gcard.frame-holo"): ".preview-grid .gcard { box-shadow: none } – sonst kein Holo-Glanz in der Vorschau",
}


def strip_comments(css):
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


def parse(css, context=""):
    """Regeln als (Zusammenhang, Selektor, Deklarationen); @keyframes als ('@keyframes', Name, Inhalt),
    @font-face als ('@font-face', '', Deskriptoren) – Deskriptoren wie src sind keine CSS-Eigenschaften."""
    rules, i = [], 0
    while i < len(css):
        open_at = css.find("{", i)
        if open_at < 0:
            break
        head = css[i:open_at].strip()
        depth, j = 1, open_at + 1
        while depth and j < len(css):
            depth += {"{": 1, "}": -1}.get(css[j], 0)
            j += 1
        body = css[open_at + 1:j - 1]
        if head.startswith("@keyframes"):
            rules.append(("@keyframes", head.split()[1], body))
        elif head.startswith("@font-face"):
            rules.append(("@font-face", "", body))
        elif head.startswith("@"):
            rules.extend(parse(body, f"{context} {head}".strip()))
        else:
            rules.append((context, " ".join(head.split()), body))
        i = j
    return rules


def declarations(body):
    """[(Eigenschaft, Wert)] einer Regel."""
    out = []
    for part in re.split(r";(?![^(]*\))", body):
        if ":" in part:
            prop, value = part.split(":", 1)
            out.append((prop.strip().lower(), value.strip()))
    return out


def used_names():
    """Alle Wörter aus HTML und JavaScript, die Klassen oder IDs sein könnten, und
    Präfixe dynamischer Namen wie `tag-${mark}` oder 'frame-' + id."""
    texts = [open(p, encoding="utf-8").read() for p in
             glob.glob(os.path.join(ROOT, "html", "*.html")) + [os.path.join(ROOT, "index.html")]
             + glob.glob(os.path.join(ROOT, "js", "*.js"))]
    words, prefixes = set(), set()
    for text in texts:
        words.update(re.findall(r"[A-Za-z_][\w-]*", text))
        prefixes.update(re.findall(r"([A-Za-z][\w-]*-)\$\{", text))        # `tag-${…}`
        prefixes.update(re.findall(r"['\"]([A-Za-z][\w-]*-)['\"]\s*\+", text))  # 'frame-' + …
    return words, prefixes


def check(files):
    problems = []
    words, prefixes = used_names()
    js_and_html = " ".join(open(p, encoding="utf-8").read() for p in glob.glob(os.path.join(ROOT, "js", "*.js")))
    defined_vars, used_vars, keyframes, animations = {}, set(), {}, set()
    seen, kept_apart = {}, set()
    for path in files:
        name = os.path.basename(path)
        css = strip_comments(open(path, encoding="utf-8").read())
        for empty in re.findall(r"(@(?:media|supports)[^{]*)\{\s*\}", css):
            problems.append(f"{name}: {' '.join(empty.split())}: leerer Block")
        for context, selector, body in parse(css):
            if context == "@keyframes":
                keyframes[selector] = name
                used_vars.update(re.findall(r"var\(\s*(--[\w-]+)", body))
                continue
            if context == "@font-face":
                continue  # Deskriptoren (src, unicode-range …); ob die Schrift lädt, prüft test_schrift_kommt_aus_der_app
            decls = declarations(body)
            where = f"{name}: {selector}" + (f" ({context})" if context else "")
            if not decls and not body.strip():
                problems.append(f"{where}: leere Regel")
            # gleiche Eigenschaft mit anderem Wert ist meist Absicht (Ersatz für ältere Browser: 100vh, dann 100dvh)
            for prop, value in sorted({d for d in decls if decls.count(d) > 1}):
                problems.append(f"{where}: „{prop}: {value}“ doppelt in einer Regel")
            for prop, value in decls:
                if prop.startswith("--"):
                    defined_vars.setdefault(prop, where)
                used_vars.update(re.findall(r"var\(\s*(--[\w-]+)", value))
                if prop in ("animation", "animation-name"):
                    animations.update(re.findall(r"[A-Za-z][\w-]*", value))
            # Klassen und IDs, die nirgends gesetzt werden
            plain = re.sub(r":(?:not|is|where|has)\(", " ", re.sub(r"\[[^\]]*\]", "", selector))
            for kind, ident in re.findall(r"([.#])([A-Za-z_][\w-]*)", plain):
                if ident not in words and not any(ident.startswith(p) for p in prefixes):
                    problems.append(f"{where}: {'Klasse' if kind == '.' else 'ID'} „{ident}“ kommt im HTML/JS nicht vor")
            key = (context, selector)
            if key in seen and seen[key] != name:
                problems.append(f"{where}: derselbe Selektor steht schon in {seen[key]}")
            elif key in seen and (context or (name, selector) not in KEEP_APART):
                problems.append(f"{where}: derselbe Selektor steht weiter oben schon – zusammenlegen")
            elif key in seen:
                kept_apart.add((name, selector))
            seen.setdefault(key, name)
    used_vars.update(re.findall(r"(--[a-z][\w-]*)", js_and_html))  # aus JavaScript gesetzt oder gelesen
    for var in sorted(used_vars - set(defined_vars)):
        if not re.search(r"setProperty\(\s*['\"`]" + re.escape(var), js_and_html) and f"{var}:" not in js_and_html:
            problems.append(f"Variable {var} wird benutzt, aber nirgends festgelegt")
    for var, where in sorted(defined_vars.items()):
        if var not in used_vars:
            problems.append(f"{where}: Variable {var} wird nirgends benutzt")
    for frames, name in sorted(keyframes.items()):
        if frames not in animations and frames not in js_and_html:
            problems.append(f"{name}: @keyframes {frames} wird nirgends benutzt")
    for name, selector in sorted(set(KEEP_APART) - kept_apart):
        if any(os.path.basename(p) == name for p in files):
            problems.append(f"{name}: {selector} steht nicht mehr doppelt – Ausnahme in KEEP_APART streichen")
    return problems


if __name__ == "__main__":
    found = check(sorted(glob.glob(os.path.join(ROOT, "css", "*.css"))))
    for line in found:
        print(line)
    print(f"{len(found)} Funde" if found else "CSS sauber.")
    sys.exit(1 if found else 0)
