"""Führt die Regeln einzelner Effekt-Varianten (frame-…, back-…, sleeve-…, field-…,
data-cover) zu je EINEM Block zusammen – über alle CSS-Dateien hinweg und ohne das
Ergebnis zu verändern.

Kaskaden-Logik: Eine Deklaration von Selektor S darf von Position i an eine spätere
(oder frühere) Position j wandern, wenn keine Regel dazwischen, die dasselbe Element
treffen kann, dieselbe Eigenschaft (bzw. Kurzschreibweise) mit GLEICHER Spezifität setzt.
(Bei höherer Spezifität gewinnt die andere Regel vorher wie nachher, bei niedrigerer S.)

  python3 tools/css_consolidate.py css/*.css      → schreibt die Dateien neu
"""
import re, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from css_clean import tokenize, split_decls, split_selectors, family, may_overlap

VARIANT = re.compile(r"\.(frame|back|sleeve|field)-[a-z0-9]+|\[data-cover=\"?[a-z]+\"?\]")


def specificity(sel):
    s = re.sub(r":where\((?:[^()]|\([^()]*\))*\)", "", sel)
    a = b = c = 0

    def inner_max(m):
        args = split_selectors(m.group(2))
        return max((specificity(x) for x in args), default=(0, 0, 0))
    extra = (0, 0, 0)
    for m in re.finditer(r":(is|not|has)\(((?:[^()]|\([^()]*\))*)\)", s):
        sp = inner_max(m)
        extra = tuple(x + y for x, y in zip(extra, sp))
    s = re.sub(r":(is|not|has)\((?:[^()]|\([^()]*\))*\)", "", s)
    a += len(re.findall(r"#[\w-]+", s))
    b += len(re.findall(r"\.[\w-]+", s)) + len(re.findall(r"\[[^\]]*\]", s))
    b += len(re.findall(r"(?<!:):(?!:)[\w-]+(\([^)]*\))?", s))
    c += len(re.findall(r"::[\w-]+", s))
    s2 = re.sub(r"\[[^\]]*\]|::?[\w-]+(\([^)]*\))?|[#.][\w-]+", " ", s)
    c += len([t for t in re.split(r"[\s>+~]+", s2) if t and t != "*"])
    return (a + extra[0], b + extra[1], c + extra[2])


def main(files):
    nodes = []
    for f in files:
        for nd in tokenize(open(f, encoding="utf-8").read()):
            nodes.append((f, nd))

    # Regeln aufbereiten; gruppierte Regeln mit Varianten-Selektoren aufteilen
    items = []  # dicts: file, kind, ...
    for f, nd in nodes:
        if nd[0] != "rule":
            items.append({"file": f, "node": nd, "kind": nd[0]})
            continue
        sels = split_selectors(nd[1])
        decls = split_decls(nd[2])
        var = [s for s in sels if VARIANT.search(s)]
        rest = [s for s in sels if not VARIANT.search(s)]
        if rest:
            items.append({"file": f, "kind": "rule", "sels": rest, "decls": [d[:] for d in decls], "ctx": nd[3]})
        for s in var:
            items.append({"file": f, "kind": "rule", "sels": [s], "decls": [d[:] for d in decls], "ctx": nd[3]})

    rules = [it for it in items if it["kind"] == "rule"]
    for r in rules:
        r["spec"] = [specificity(s) for s in r["sels"]]

    def blocked(lo, hi, sel, spec, prop, ctx):
        fam = family(prop)
        for k in rules[lo + 1:hi]:
            if not k["decls"] or not may_overlap(k["sels"], [sel]):
                continue
            if not any(family(p) == fam for p, _, _ in k["decls"]):
                continue
            # nur Selektoren mit gleicher Spezifität können die Reihenfolge entscheiden
            for ks, kspec in zip(k["sels"], k["spec"]):
                if kspec == spec and may_overlap([ks], [sel]):
                    return True
            if any(imp for p, _, imp in k["decls"] if family(p) == fam):
                return True
        return False

    moved = 0
    groups = {}
    for idx, r in enumerate(rules):
        if len(r["sels"]) == 1 and VARIANT.search(r["sels"][0]):
            groups.setdefault((r["sels"][0], r["ctx"]), []).append(idx)
    for (sel, ctx), idxs in groups.items():
        if len(idxs) < 2:
            continue
        spec = specificity(sel)
        target = idxs[-1]  # Ziel: letzte Regel dieses Selektors (dort gewinnt sie heute)
        for i in reversed(idxs[:-1]):  # von hinten, damit Zwischenstände schon weitergewandert sind
            keep, block = [], []
            tgt_decls = rules[target]["decls"]
            for d in rules[i]["decls"]:
                prop, val, imp = d
                if imp or blocked(i, target, sel, spec, prop, ctx):
                    keep.append(d)
                elif any(p == prop for p, _, _ in tgt_decls):
                    moved += 1  # am Ziel ohnehin überschrieben → tot
                else:
                    block.append(d)
            # als Block (Reihenfolge erhalten) VOR die Angaben des Ziels setzen –
            # dort standen sie in der Kaskade auch vorher
            if block:
                rules[target]["decls"] = block + tgt_decls
                moved += len(block)
            rules[i]["decls"] = keep

    # Ausgeben – Datei für Datei, Reihenfolge erhalten; gleiche Deklarationsblöcke
    # direkt hintereinander wieder gruppieren
    out = {f: [] for f in files}
    cur = {f: () for f in files}

    def set_ctx(f, ctx):
        c = cur[f]
        while c and c != ctx[:len(c)]:
            out[f].append("  " * (len(c) - 1) + "}\n"); c = c[:-1]
        while len(c) < len(ctx):
            out[f].append("  " * len(c) + ctx[len(c)] + " {\n"); c = ctx[:len(c) + 1]
        cur[f] = c

    pending = None  # zusammenfassbare Varianten-Regel

    def flush():
        nonlocal pending
        if not pending:
            return
        f, ctx, sels, decls = pending
        set_ctx(f, ctx)
        ind = "  " * len(ctx)
        out[f].append(ind + (",\n" + ind).join(sels) + " {\n")
        for p, v, _ in decls:
            out[f].append(f"{ind}  {p}: {v};\n")
        out[f].append(ind + "}\n")
        pending = None

    for it in items:
        f = it["file"]
        if it["kind"] == "rule":
            if not it["decls"]:
                continue
            key = (f, it["ctx"], tuple(tuple(d) for d in it["decls"]))
            if pending and (pending[0], pending[1], tuple(tuple(d) for d in pending[3])) == key:
                pending[2].extend(it["sels"])
                continue
            flush()
            pending = [f, it["ctx"], list(it["sels"]), it["decls"]]
            continue
        flush()
        nd = it["node"]
        if it["kind"] == "comment":
            set_ctx(f, nd[2]); out[f].append("  " * len(nd[2]) + nd[1] + "\n")
        elif it["kind"] == "stmt":
            set_ctx(f, nd[2]); out[f].append(nd[1] + "\n")
        else:
            set_ctx(f, nd[3]); out[f].append("  " * len(nd[3]) + nd[1] + " " + nd[2].strip() + "\n")
    flush()
    for f in files:
        set_ctx(f, ())
        text = re.sub(r"\n}\n(?=\S)", "\n}\n\n", "".join(out[f]))
        open(f, "w", encoding="utf-8").write(text)
    print("verschoben/zusammengeführt:", moved, file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1:])
