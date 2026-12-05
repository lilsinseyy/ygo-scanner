"""Prüft die Übersetzungen: Jeder Text, den die App über _t() / _tn() / pl() oder als
statischen Text in index.html zeigt, muss in jeder Sprachdatei js/lang-xx.js stehen,
mit denselben Platzhaltern {0}, {1} … wie im deutschen Original.

  python3 tools/i18n_check.py            Bericht, Rückgabewert 1 bei Lücken
  python3 tools/i18n_check.py --missing  nur die fehlenden deutschen Texte ausgeben
  python3 tools/i18n_check.py --unused   Texte, die keine Stelle der App mehr benutzt
  python3 tools/i18n_check.py --prune    diese veralteten Texte aus allen Sprachdateien löschen
"""
import json, os, re, sys
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ['en', 'fr', 'it', 'es', 'pt']
# Schlüssel, die erst zur Laufzeit an _t() gehen (Rangnamen, Missionsarten, Gründe für Schnappschüsse)
DYNAMIC = ['Elite-Duellant', 'Duell-Meister', 'Himmelsdrache', 'Duellgott', 'Millenniums-Hüter', 'Ewiger Pharao', 'Tagesmission', 'Wochenmission', 'Bonus', 'täglich', 'vor Wiederherstellen',
           'vor Löschen einer Sammlung', 'vor Import', 'vor Löschen eines Decks', 'vor Abgleich', 'vor Tausch', 'vor Einkauf',
           'YGO Card Scanner']  # Seitentitel im <head>

STR = r"""'((?:[^'\\]|\\.)*)'"""
unescape = lambda s: json.loads('"' + s.replace('\\\'', "'").replace('"', '\\"') + '"')


def js_keys():
    keys = []
    for name in sorted(os.listdir(os.path.join(ROOT, 'js'))):
        if not name.endswith('.js') or name.startswith('lang-') or name == 'i18n.js':
            continue
        src = open(os.path.join(ROOT, 'js', name), encoding='utf-8').read()
        keys += [unescape(m) for m in re.findall(r'\b_t\(\s*' + STR, src)]
        for one, many in re.findall(r'\b_tn\([^,()]+(?:\([^()]*\))?[^,()]*,\s*' + STR + r'\s*,\s*' + STR, src):
            keys += [unescape(one), unescape(many)]
        for one, many in re.findall(r'\bpl\([^,]+,\s*' + STR + r'\s*,\s*' + STR, src):
            keys += [unescape(one) + '§1', unescape(many) + '§n']
    return keys


class Texts(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.keys, self.skip = [], [False]

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        void = tag in ('input', 'img', 'br', 'meta', 'link', 'source', 'hr')
        if not void:
            self.skip.append(self.skip[-1] or tag in ('script', 'style') or 'data-no-i18n' in a)
        if not self.skip[-1]:
            self.keys += [a[k] for k in ('placeholder', 'title', 'aria-label', 'alt') if a.get(k)]

    def handle_endtag(self, tag):
        if len(self.skip) > 1 and tag not in ('input', 'img', 'br', 'meta', 'link', 'source', 'hr'):
            self.skip.pop()

    def handle_data(self, data):
        text = re.sub(r'\s+', ' ', data).strip()
        if text and not self.skip[-1] and re.search(r'[A-Za-zÄÖÜäöüß]{2}', text):
            self.keys.append(text)


def html_keys():
    html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    body = html[html.index('<body'):]
    parser = Texts()
    parser.feed(body)
    return parser.keys


LANG_START = 'export default {'  # so beginnt das Wörterbuch in js/lang-xx.js


def load_lang(lang):
    src = open(os.path.join(ROOT, 'js', f'lang-{lang}.js'), encoding='utf-8').read()
    body = src[src.index(LANG_START) + len(LANG_START) - 1: src.rindex('}') + 1]  # ab der öffnenden Klammer
    body = re.sub(r',\s*}$', '}', body.strip())
    return json.loads(body)


def write_lang(lang, data):
    path = os.path.join(ROOT, 'js', f'lang-{lang}.js')
    src = open(path, encoding='utf-8').read()
    head = src[:src.index(LANG_START) + len(LANG_START)]
    body = ''.join(f'  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)},\n' for k, v in data.items())
    open(path, 'w', encoding='utf-8').write(head + '\n' + body + '};\n')


def unused(wanted):
    keep = set(wanted)
    for lang in LANGS:
        data = load_lang(lang)
        old = [k for k in data if k not in keep]
        if '--prune' in sys.argv and old:
            write_lang(lang, {k: v for k, v in data.items() if k in keep})
        print('\n'.join(f'{lang}\t{k}' for k in old))
    return 0


def main():
    wanted = list(dict.fromkeys(js_keys() + html_keys() + DYNAMIC))
    if '--unused' in sys.argv or '--prune' in sys.argv:
        return unused(wanted)
    ph = lambda s: sorted(re.findall(r'\{\d\}', s))
    problems = 0
    for lang in LANGS:
        data = load_lang(lang)
        missing = [k for k in wanted if k not in data]
        wrong = [k for k, v in data.items() if ph(k) != ph(v)]
        if '--missing' in sys.argv:
            print('\n'.join(f'{lang}\t{k}' for k in missing))
            continue
        for k in wrong:
            print(f'{lang}: Platzhalter passen nicht: {k!r} → {data[k]!r}')
        if missing:
            print(f'{lang}: {len(missing)} Texte ohne Übersetzung, z. B. {missing[:3]}')
        problems += len(missing) + len(wrong)
    if '--missing' not in sys.argv:
        print(f'Übersetzungen: {len(wanted)} Texte × {len(LANGS)} Sprachen' + (' – vollständig' if not problems else ''))
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
