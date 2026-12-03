"""Sortiert alle CSS-Regeln nach Bereichen der App in neue Dateien – ohne das Aussehen zu ändern.

Jede Regel (auch innerhalb von @media) kommt anhand ihres Selektors in eine Bereichsdatei
(Scannen, Sammlung, Ordner, Spiel …). Innerhalb einer Datei bleibt die ursprüngliche
Reihenfolge erhalten. Würde eine Regel dadurch vor eine frühere Regel rutschen, die dasselbe
Element mit gleicher Spezifität und derselben Eigenschaft trifft (dann entscheidet die
Reihenfolge), bleibt sie bei der früheren Regel. Kommentare wandern mit der folgenden Regel.
Danach mit tools/style_fingerprint.py vorher/nachher vergleichen.

  python3 tools/css_reorganize.py            → schreibt css/*.css neu, passt index.html und sw.js an
"""
import glob
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from css_clean import family, pseudo_of, split_decls, split_selectors, tokenize  # noqa: E402
from css_consolidate import specificity  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSS = os.path.join(ROOT, 'css')

# Bereiche in Ladereihenfolge: (Datei, Beschreibung, Selektor-Muster)
BUCKETS = [
    ('01-grundlagen', 'Farben und Design-Variablen, Grundelemente, Kopf- und Tab-Leiste, Knöpfe, Formulare, Dialoge, Hinweise, Rundgang', None),
    ('02-scannen', 'Kamera, Scan-Ergebnis, Serien-Scan, Seiten-Scan, Verlauf, Fehlerbericht',
     r'\.scanner|\.camera|#camera|\.cam-|\.shutter|\.torch|\.exposure|#startCamera|#scanButton|\.page-scan|\.result\b|\.result-|#scoreCircle|#statusText|#details\b|\.series|\.scan-|#scanReport|\.pagescan|\.ps-|#ps[A-Z]|\.placeholder|\.history|#history|#clearHistory|\.photo-quality|#photoQuality'),
    ('03-preis-pruefen', 'Preissuche, Echtheitsprüfung, Grading-Check mit Lupe und Zentrierung',
     r'\.price\b|\.price-|#price|\.auth|#auth|\.grading|\.corner|\.gline|\.centering|\.loupe|\.market'),
    ('04-sammlung', 'Sammlungsliste, Filter, Kartenformular, Wert, Preisalarme, Verkäufe, versiegelte Produkte, doppelte Karten',
     r'\.collection|#collection|#cardForm|\.card-entry|\.entry\b|\.filters|\.tag\b|\.tag-|\.coll-|#coll|#move|\.mover|\.value|#alarm|\.alarm|\.bg-alarm|\.report-tile|\.stats\b|\.stat-|\.purchase|\.location|\.budget|#budget|\.sealed|\.kind\b|\.rarity|\.import|#import|\.sales|\.sell|\.spare|\.balance|#statValue|\.add-'),
    ('05-ordner', 'Sammelordner mit Taschen, Hüllen und Einbänden, Umblättern, Stempelkarte, Fortschritt mit Sammelzielen und Orden',
     r'\.binder|#binder|\.pocket|\.sleeve|\[data-cover|\.cover\b|\.cover-|\.lid\b|\.lid-|\.leaf|\.stamp|\.set-|\.progress|\.missing|\.badge|\.medal|#badges|\.goal'),
    ('06-decks', 'Decks, Deckbauer, Banlist und Banlist-Wächter, Testhand',
     r'\.deck|#deck|\.ban\b|\.ban-|#ban|\.hand\b|\.hand-|#hand'),
    ('07-tausch-duell-daten', 'Tausch, Einkaufs-Rechner, Duell-Rechner, Turnier, Booster, Sicherung und Cloud',
     r'\.trade|\.shop|\.duel|\.lp\b|\.lp-|#lp|\.tourney|\.match|\.backup|\.cloud|\.drive|\.snapshot|\.booster|\.opening|\.release|\.cal\b|\.cal-|\.upcoming|\.qr|\.more-switch|\.odds'),
    ('08-spiel', 'Kartenspiel (Quartett), Rahmen, Rückseiten, Spielfelder, Missionen, Belohnungen, Karten-Quiz',
     r'\.gcard|\.game|#game|\.gzone|\.gquad|\.gcorner|\.frame-|\.back-|\.field-|\.attr|\.quiz|\.mission|\.unlock|\.preview-grid|\.rank|\.xp\b|\.ace\b|\.trap|\.spell'),
    ('09-vitrine-rueckblick', 'Vitrine, Jahresrückblick, Wochenbericht',
     r'\.showcase|#showcase|\.recap|\.rc-|\.weekly'),
    ('10-startanimation', 'Startanimation: Ordner springt auf, Karten fliegen heraus', r'\.intro|#intro'),
    ('11-karte-in-der-hand', 'Karte in der Hand: große Kartenansicht mit Neigung, Holo-Glanz und Kartenkante',
     r'\.cv-|#cardViewer'),
]
ORDER = {name: i for i, (name, _, _) in enumerate(BUCKETS)}


def classify(text):
    """Bereich eines Selektors: der äußerste Teil entscheidet (.cv-info .price → Karte in der Hand)."""
    for token in re.findall(r'[#.][\w-]+|\[data-cover[^\]]*\]|^[a-z][\w-]*', text):
        for name, _, pattern in BUCKETS[1:]:
            if re.match(f'(?:{pattern})', token) or re.search(f'(?:{pattern})', token + ' '):
                return name
    return BUCKETS[0][0]


def last_compound(sel):
    part = re.split(r'\s*[>+~\s]\s*(?![^()]*\))', sel.strip())[-1]
    part = re.sub(r'::?[\w-]+(\([^)]*\))?', '', part)
    tokens = set(re.findall(r'[#.][\w-]+|^[a-z][\w-]*', part))
    return tokens


def regions(sel):
    """Bereiche, auf die ein Selektor beschränkt ist (aus seinen Klassen/IDs abgeleitet)."""
    found = {classify(tok) for tok in re.findall(r'[#.][\w-]+|\[data-cover[^\]]*\]', sel)}
    found.discard(BUCKETS[0][0])
    return found


def may_hit_same(a_sels, b_sels):
    for x in a_sels:
        for y in b_sels:
            if pseudo_of(x) != pseudo_of(y):
                continue
            # Beide eindeutig in verschiedenen Bereichen der App (z. B. Turnier vs. Sammlung):
            # die Bereiche liegen nicht ineinander, also trifft nie ein Selektor dasselbe Element
            rx, ry = regions(x), regions(y)
            if len(rx) == 1 and len(ry) == 1 and rx != ry:
                continue
            tx, ty = last_compound(x), last_compound(y)
            tag_x = {t for t in tx if t[0] not in '.#'}
            tag_y = {t for t in ty if t[0] not in '.#'}
            if tag_x and tag_y and not tag_x & tag_y:
                continue  # verschiedene Elemente (z. B. small und button)
            # Annahme: verschiedene Klassen ganz rechts = verschiedene Elemente. Ausnahmen (ein Element
            # mit mehreren Klassen, z. B. class="upload page-scan-button") deckt der Vorher-nachher-Vergleich
            # mit tools/style_fingerprint.py auf – dann die Regel per Muster in denselben Bereich legen.
            strong_x = {t for t in tx if t[0] in '.#'}
            strong_y = {t for t in ty if t[0] in '.#'}
            if not strong_x or not strong_y or tx & ty:
                return True
    return False


def parse():
    """Alle Regeln aller Dateien in Ladereihenfolge, mit vorangehenden Kommentaren."""
    html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    files = re.findall(r'<link rel="stylesheet" href="css/([^"]+)">', html)
    items, pending = [], []
    for f in files:
        for node in tokenize(open(os.path.join(CSS, f), encoding='utf-8').read()):
            if node[0] == 'comment':
                # Datei-Kopfkommentare (YGO Scanner – …) fallen weg, die neuen Dateien bekommen eigene
                if not re.match(r'/\*\s*YGO Scanner', node[1]):
                    pending.append(node[1])
                continue
            if node[0] == 'rule':
                # Selektorlisten aufteilen: jeder Selektor kommt in seinen eigenen Bereich
                # (gleiche Deklarationen, je Selektor eigene Spezifität – das Ergebnis bleibt gleich)
                decls = split_decls(node[2])
                for k, sel in enumerate(split_selectors(node[1])):
                    items.append({'node': node, 'comments': pending if k == 0 else [], 'ctx': node[-1],
                                  'sels': [sel], 'decls': decls, 'bucket': classify(sel)})
                pending = []
                continue
            item = {'node': node, 'comments': pending, 'ctx': node[-1]}
            pending = []
            if node[0] == 'at':
                head = node[1]
                item['bucket'] = BUCKETS[0][0] if head.startswith('@font-face') else classify('.' + head.split()[-1]) if head.startswith('@keyframes') else BUCKETS[0][0]
            else:
                item['bucket'] = BUCKETS[0][0]
            items.append(item)
    return files, items


def resolve(items):
    """Regeln, deren Reihenfolge zählt, nicht vor frühere Regeln rutschen lassen.
    Ein Durchgang von vorn nach hinten genügt: frühere Regeln stehen dann schon fest."""
    info = []
    for it in items:
        if it['node'][0] != 'rule':
            continue
        props = {family(prop): important for prop, _, important in it['decls']}
        specs = {sel: specificity(sel) for sel in it['sels']}
        info.append((it, props, specs))
    moved = 0
    for bi, (b, pb, sb) in enumerate(info):
        target = ORDER[b['bucket']]
        for a, pa, sa in info[:bi]:
            if ORDER[a['bucket']] <= target:
                continue
            if not any(p in pa and pa[p] == imp for p, imp in pb.items()):
                continue
            if not any(sa[x] == sb[y] for x in sa for y in sb):
                continue  # verschieden spezifisch: die Reihenfolge spielt keine Rolle
            if may_hit_same(a['sels'], b['sels']):
                target = ORDER[a['bucket']]
        if target != ORDER[b['bucket']]:
            b['bucket'] = BUCKETS[target][0]
            moved += 1
    return moved


def render(items):
    out = {name: [] for name, _, _ in BUCKETS}
    for it in items:
        bucket = out[it['bucket']]
        prev = bucket[-1] if bucket else None
        if (prev and it['node'][0] == 'rule' and prev['node'][0] == 'rule' and not it['comments']
                and prev['ctx'] == it['ctx'] and prev['decls'] is it['decls']):
            prev['sels'] = prev['sels'] + it['sels']  # Teil derselben ursprünglichen Regel
            continue
        bucket.append(dict(it))
    texts = {}
    for name, desc, _ in BUCKETS:
        lines = [f'/* YGO Scanner – {name}.css\n   {desc}.\n   (sortiert von tools/css_reorganize.py; Farben nur über die Design-Variablen) */\n']
        open_ctx = ()
        for it in out[name]:
            ctx = it['ctx']
            if ctx != open_ctx:
                lines.extend(['}\n'] * len(open_ctx))
                for depth, c in enumerate(ctx):
                    lines.append('  ' * depth + c + ' {\n')
                open_ctx = ctx
            pad = '  ' * len(ctx)
            for comment in it['comments']:
                lines.append('\n' + pad + comment + '\n')
            node = it['node']
            if node[0] == 'rule':
                decls = ''.join(f'{pad}  {p}: {v};\n' for p, v, _ in it['decls'])
                sels = (',\n' + pad).join(it['sels'])
                lines.append(f'\n{pad}{sels} {{\n{decls}{pad}}}\n')
            elif node[0] == 'at':
                lines.append(f'\n{pad}{node[1]} {node[2]}\n')
            else:
                lines.append(f'{pad}{node[1]}\n')
        lines.extend(['}\n'] * len(open_ctx))
        texts[name] = ''.join(lines)
    return texts, {k: len(v) for k, v in out.items()}


def main():
    files, items = parse()
    if any(it['node'][0] == 'stmt' for it in items):
        print('Hinweis: @import/@charset-Anweisungen gefunden – bleiben in Grundlagen.')
    moved = resolve(items)
    texts, counts = render(items)
    for f in glob.glob(os.path.join(CSS, '*.css')):
        os.remove(f)
    for name, text in texts.items():
        open(os.path.join(CSS, f'{name}.css'), 'w', encoding='utf-8').write(text)
    html_path = os.path.join(ROOT, 'index.html')
    html = open(html_path, encoding='utf-8').read()
    links = ''.join(f'  <link rel="stylesheet" href="css/{name}.css">\n' for name, _, _ in BUCKETS)
    html = re.sub(r'(  <link rel="stylesheet" href="css/[^"]+">\n)+', links, html, count=1)
    open(html_path, 'w', encoding='utf-8').write(html)
    sw_path = os.path.join(ROOT, 'sw.js')
    sw = open(sw_path, encoding='utf-8').read()
    entries = ''.join(f"  './css/{name}.css',\n" for name, _, _ in BUCKETS)
    sw = re.sub(r"(  './css/[^']+',\n)+", entries, sw, count=1)
    open(sw_path, 'w', encoding='utf-8').write(sw)
    print(f'{len(items)} Regeln aus {len(files)} Dateien, {moved} wegen der Reihenfolge bei früheren Regeln belassen:')
    for name, _, _ in BUCKETS:
        print(f'  {name}.css: {counts[name]} Regeln')


if __name__ == '__main__':
    main()
