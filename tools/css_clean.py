"""Räumt eine CSS-Datei auf, ohne das Ergebnis im Browser zu verändern.

Nur Umbauten, die nach den Kaskaden-Regeln garantiert nichts ändern:
  1. Tote Deklarationen löschen: Dieselbe Eigenschaft wird für exakt denselben
     Selektor später (im selben oder ohne @media) ohnehin überschrieben.
  2. Leere Regeln löschen.
  3. Spätere Regeln mit identischem Selektor nach oben in die erste Regel
     ziehen – nur Eigenschaften, die dazwischen keine andere Regel anfasst.
  4. Doppelte @keyframes: nur die letzte (gültige) behalten.
  5. Selektoren entfernen, die nie mehr passen können (übergeben per --drop-regex).

Kommentare an Deklarationen wandern mit. Danach mit tools/style_fingerprint.py
vorher/nachher vergleichen.

  python3 tools/css_clean.py css/05-ordner.css > neu.css [--drop-regex REGEX]
"""
import re, sys

# ---------- Zerlegen ----------

def tokenize(css):
    """Liefert eine Liste von Knoten: ('comment', text) | ('rule', selector, body, ctx)
    | ('at', kopf, roher_block, ctx) | ('media-open', kopf) ... wir flachen @media auf ctx ab."""
    i, n = 0, len(css)
    out = []
    ctx = []

    def skip_ws(i):
        while i < n and css[i].isspace():
            i += 1
        return i

    def read_until_block_end(i):
        depth, start = 0, i
        in_str = None
        while i < n:
            c = css[i]
            if in_str:
                if c == "\\":
                    i += 2; continue
                if c == in_str:
                    in_str = None
            elif c in "\"'":
                in_str = c
            elif css.startswith("/*", i):
                j = css.index("*/", i + 2); i = j + 2; continue
            elif c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    return css[start:i + 1], i + 1
            i += 1
        raise ValueError("unbalanced")

    while True:
        i = skip_ws(i)
        if i >= n:
            break
        if css.startswith("/*", i):
            j = css.index("*/", i + 2)
            out.append(("comment", css[i:j + 2], tuple(ctx)))
            i = j + 2
            continue
        if css[i] == "}":
            ctx.pop(); i += 1
            continue
        # Kopf bis { oder ;
        j = i
        in_str = None
        while j < n:
            c = css[j]
            if in_str:
                if c == in_str: in_str = None
            elif c in "\"'":
                in_str = c
            elif c in "{;":
                break
            j += 1
        head = css[i:j].strip()
        if css[j] == ";":
            out.append(("stmt", head + ";", tuple(ctx))); i = j + 1; continue
        if head.startswith("@media") or head.startswith("@supports"):
            ctx.append(re.sub(r"\s+", " ", head)); i = j + 1; continue
        block, end = read_until_block_end(j)
        if head.startswith("@"):
            out.append(("at", head, block, tuple(ctx)))
        else:
            out.append(("rule", head, block[1:-1], tuple(ctx)))
        i = end
    return out


def split_decls(body):
    """Deklarationen als [eigenschaft, wert, important, kommentar_davor, kommentar_dahinter].
    Kommentare bleiben an ihrer Deklaration hängen und wandern mit ihr."""
    decls, buf, depth, in_str = [], "", 0, None
    before, i = "", 0
    while i < len(body):
        c = body[i]
        if not in_str and body.startswith("/*", i):
            j = body.index("*/", i + 2)
            comment = body[i:j + 2]
            same_line = decls and not buf.strip() and "\n" not in buf
            if same_line:
                decls[-1][2] = comment  # steht hinter dem ';' in derselben Zeile
            else:
                before += ("\n" if before else "") + comment
            i = j + 2; continue
        if in_str:
            buf += c
            if c == in_str: in_str = None
        elif c in "\"'":
            in_str = c; buf += c
        elif c == "(":
            depth += 1; buf += c
        elif c == ")":
            depth -= 1; buf += c
        elif c == ";" and depth == 0:
            if buf.strip(): decls.append([buf.strip(), before, ""]); before = ""
            buf = ""
        else:
            buf += c
        i += 1
    if buf.strip(): decls.append([buf.strip(), before, ""])
    out = []
    for d, pre, post in decls:
        prop, _, val = d.partition(":")
        val = val.strip()
        important = bool(re.search(r"!\s*important\s*$", val))
        out.append([prop.strip().lower() if not prop.strip().startswith("--") else prop.strip(), val, important, pre, post])
    return out


def norm_sel(s):
    s = re.sub(r"\s+", " ", s.strip())
    s = re.sub(r"\s*([>+~])\s*", r" \1 ", s)
    return s


def split_selectors(head):
    parts, buf, depth = [], "", 0
    for c in head:
        if c in "([": depth += 1
        if c in ")]": depth -= 1
        if c == "," and depth == 0:
            parts.append(norm_sel(buf)); buf = ""
        else:
            buf += c
    parts.append(norm_sel(buf))
    return [p for p in parts if p]


GROUPS = {
    "inset": "inset", "top": "inset", "right": "inset", "bottom": "inset", "left": "inset",
    "gap": "gap", "row-gap": "gap", "column-gap": "gap", "grid-gap": "gap",
    "place-items": "align", "align-items": "align", "justify-items": "align",
    "place-content": "align", "align-content": "align", "justify-content": "align",
    "place-self": "align", "align-self": "align", "justify-self": "align",
    "line-height": "font", "inline-size": "width", "block-size": "height",
    "min-inline-size": "min", "min-block-size": "min", "max-inline-size": "max", "max-block-size": "max",
}


def family(prop):
    if prop.startswith("--"):
        return prop
    p = prop[8:] if prop.startswith("-webkit-") else prop
    return GROUPS.get(p) or p.split("-")[0]


# Können zwei Selektoren dasselbe Element (bzw. Pseudo-Element) treffen?
# Sicher nein, wenn das Pseudo-Element verschieden ist (::before ≠ ::after ≠ Element)
# oder wenn sie sich gegenseitig ausschließende Varianten verlangen (eine Karte hat
# genau einen Rahmen frame-…, eine Rückseite back-…, eine Hülle sleeve-… usw.).
EXCLUSIVE = r"\.(frame|back|sleeve|field|attr)-([a-z0-9]+)(?![\w-])|\[data-cover=\"?([a-z]+)\"?\]"
# gleiche Vorsilbe, aber keine Variante – stehen zusätzlich an der Karte/Hülle (rewards.js, sleeves.js)
NOT_VARIANT = {"field-swatch", "sleeve-preview"}


def pseudo_of(sel):
    m = re.search(r"::?(before|after|placeholder|marker|selection|backdrop)\b", sel)
    return m.group(1) if m else ""


def variants(sel):
    out = {}
    for m in re.finditer(EXCLUSIVE, sel):
        if m.group(3):
            out["cover"] = m.group(3)
        elif f"{m.group(1)}-{m.group(2)}" in NOT_VARIANT:
            continue
        elif m.group(1) in ("frame", "back"):
            # eine Spielkarte hat entweder einen Rahmen (offen) oder eine Rückseite (verdeckt)
            out["look"] = f"{m.group(1)}-{m.group(2)}"
        else:
            out[m.group(1)] = m.group(2)
    return out


def may_overlap(sels_a, sels_b):
    for x in sels_a:
        for y in sels_b:
            if pseudo_of(x) != pseudo_of(y):
                continue
            vx, vy = variants(x), variants(y)
            if any(k in vy and vy[k] != v for k, v in vx.items()):
                continue
            return True
    return False


# ---------- Aufräumen ----------

def clean(css, drop_regex=None):
    nodes = tokenize(css)
    rules = []
    for idx, nd in enumerate(nodes):
        if nd[0] == "rule":
            sels = split_selectors(nd[1])
            if drop_regex:
                sels = [s for s in sels if not re.search(drop_regex, s)]
            rules.append({"i": idx, "sels": sels, "decls": split_decls(nd[2]), "ctx": nd[3], "alive": bool(sels)})
    stats = {"dead": 0, "moved": 0, "rules_removed": 0, "keyframes_removed": 0, "selectors_dropped": 0}
    stats["selectors_dropped"] = sum(len(split_selectors(nd[1])) for nd in nodes if nd[0] == "rule") - sum(len(r["sels"]) for r in rules)

    # 1. tote Deklarationen
    # später gesetzte Eigenschaften je Selektor merken (von hinten nach vorne)
    later = {}  # (sel, ctx) -> {prop: important}
    for r in reversed(rules):
        if not r["alive"]:
            continue
        keep = []
        for decl in reversed(r["decls"]):
            prop, imp = decl[0], decl[2]
            dead = True
            for s in r["sels"]:
                ok = False
                for ctxkey in {r["ctx"], ()}:
                    hit = later.get((s, ctxkey), {}).get(prop)
                    if hit is not None and (hit or not imp):
                        ok = True
                if not ok:
                    dead = False; break
            # doppelte Eigenschaft in derselben Regel: die letzte gilt (Ausnahme: Fallbacks wie -webkit- Werte)
            if dead:
                stats["dead"] += 1
            else:
                keep.append(decl)
        keep.reverse()
        # innerhalb einer Regel gleiche Eigenschaft mehrfach → nur letzte behalten, außer Werte-Fallbacks
        r["decls"] = keep
        for s in r["sels"]:
            for prop, _, imp, *_ in r["decls"]:
                d = later.setdefault((s, r["ctx"]), {})
                d[prop] = d.get(prop, False) or imp
    for r in rules:
        if r["alive"] and not r["decls"]:
            r["alive"] = False; stats["rules_removed"] += 1

    # 3. Regeln mit identischem Selektor-Satz nach oben zusammenführen
    alive = [r for r in rules if r["alive"]]
    for a_pos, a in enumerate(alive):
        if not a["alive"]:
            continue
        key = (tuple(a["sels"]), a["ctx"])
        for b_pos in range(a_pos + 1, len(alive)):
            b = alive[b_pos]
            if not b["alive"] or (tuple(b["sels"]), b["ctx"]) != key:
                continue
            between = [r for r in alive[a_pos + 1:b_pos] if r["alive"] and may_overlap(r["sels"], a["sels"])]
            touched = {family(d[0]) for r in between for d in r["decls"]}
            stay = []
            for d in b["decls"]:
                if family(d[0]) in touched or any(x[0] == d[0] for x in a["decls"]):
                    stay.append(d)
                else:
                    a["decls"].append(d); stats["moved"] += 1
            b["decls"] = stay
            if not stay:
                b["alive"] = False; stats["rules_removed"] += 1

    # 4. doppelte @keyframes
    seen = set()
    drop_nodes = set()
    for idx in range(len(nodes) - 1, -1, -1):
        nd = nodes[idx]
        if nd[0] == "at" and re.match(r"@(-webkit-)?keyframes", nd[1]):
            k = (re.sub(r"\s+", " ", nd[1]), nd[3])
            if k in seen or (re.sub(r"\s+", " ", nd[1]), ()) in seen:
                drop_nodes.add(idx); stats["keyframes_removed"] += 1
            seen.add(k)

    # ---------- Ausgeben ----------
    by_idx = {r["i"]: r for r in rules}
    out, cur_ctx = [], ()

    def set_ctx(ctx):
        nonlocal cur_ctx
        while cur_ctx and cur_ctx != ctx[:len(cur_ctx)]:
            out.append("  " * (len(cur_ctx) - 1) + "}\n"); cur_ctx = cur_ctx[:-1]
        while len(cur_ctx) < len(ctx):
            out.append("  " * len(cur_ctx) + ctx[len(cur_ctx)] + " {\n"); cur_ctx = ctx[:len(cur_ctx) + 1]

    for idx, nd in enumerate(nodes):
        if idx in drop_nodes:
            continue
        if nd[0] == "rule":
            r = by_idx[idx]
            if not r["alive"]:
                continue
            set_ctx(r["ctx"])
            ind = "  " * len(r["ctx"])
            out.append(ind + (",\n" + ind).join(r["sels"]) + " {\n")
            for prop, val, _, pre, post in r["decls"]:
                for k, line in enumerate(pre.split("\n") if pre else []):
                    # Folgezeilen eines mehrzeiligen Kommentars unter den Text der ersten Zeile einrücken
                    out.append(f"{ind}  {'   ' if k and not line.strip().startswith('/*') else ''}{line.strip()}\n")
                out.append(f"{ind}  {prop}: {val};" + (f" {post}" if post else "") + "\n")
            out.append(ind + "}\n")
        elif nd[0] == "comment":
            set_ctx(nd[2])
            out.append("  " * len(nd[2]) + nd[1] + "\n")
        elif nd[0] == "stmt":
            set_ctx(nd[2]); out.append(nd[1] + "\n")
        else:
            set_ctx(nd[3])
            ind = "  " * len(nd[3])
            body = nd[2]
            out.append(ind + nd[1] + " " + body.strip() + "\n")
    set_ctx(())
    text = "".join(out)
    # Leerzeile zwischen Blöcken auf oberster Ebene
    text = re.sub(r"\n}\n(?=\S)", "\n}\n\n", text)
    return text, stats


if __name__ == "__main__":
    args = sys.argv[1:]
    drop = None
    if "--drop-regex" in args:
        k = args.index("--drop-regex"); drop = args[k + 1]; del args[k:k + 2]
    css = open(args[0], encoding="utf-8").read()
    text, stats = clean(css, drop)
    sys.stdout.write(text)
    print(stats, file=sys.stderr)
