"""Erzeugt alle App-Symbole aus einer Vorlage: Sammelordner, aus dem eine Karte herausschaut –
plastisch: Ordner mit Rückendeckel und Seitenblock (Dicke), Verläufe für Leder, Gold und Karte,
Schatten darunter und ein Lichtschein im Hintergrund.

  python3 tools/make_icons.py

Schreibt:
  android-overlay/res/drawable-v26/ygo_icon_foreground.xml   adaptives Symbol (Vektor mit Verläufen)
  android-overlay/res/drawable-v26/ygo_icon_background.xml   Hintergrund mit Lichtschein
  android-overlay/res/drawable-v26/ygo_icon_monochrome.xml   einfarbig für „Designte Symbole“
  android-overlay/res/mipmap-anydpi-v26/ic_launcher(_round).xml
  android-overlay/res/mipmap-*/ic_launcher(_round).png       ältere Android-Versionen
  icon-192.png, icon-512.png, icon-maskable-512.png          Web-App
Zeichenfläche wie bei Android: 108 × 108, sichtbar ist der Kreis mit Radius 36 um die Mitte.
Braucht rsvg-convert (librsvg).
"""
import os
import subprocess
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, 'android-overlay', 'res')

CARD_TILT = (14, 58, 45)  # Grad, Drehpunkt x, y
SHIFT_Y = 3  # alles etwas nach unten, damit das Motiv optisch mittig sitzt
SCALE = 0.9  # und etwas kleiner, damit auch runde Masken nichts abschneiden


def n(v):
    return f'{round(v, 3):g}'


def rect(x, y, w, h, r):
    """Abgerundetes Rechteck als Pfad (für SVG und Android gleich)."""
    x0, w0, h0, r = n(x + r), n(w - 2 * r), n(h - 2 * r), n(r)
    return (f'M{x0},{n(y)} h{w0} a{r},{r} 0 0 1 {r},{r} v{h0} a{r},{r} 0 0 1 -{r},{r} '
            f'h-{w0} a{r},{r} 0 0 1 -{r},-{r} v-{h0} a{r},{r} 0 0 1 {r},-{r} z')


def circle(cx, cy, r):
    return f'M{n(cx - r)},{n(cy)} a{n(r)},{n(r)} 0 1 0 {n(2 * r)},0 a{n(r)},{n(r)} 0 1 0 -{n(2 * r)},0 z'


# Farben: Text '#RRGGBB', mit Deckkraft als ('#RRGGBB', 0.4), Verlauf als dict
def linear(x1, y1, x2, y2, *stops):
    return {'type': 'linear', 'coords': (x1, y1, x2, y2), 'stops': stops}


def radial(cx, cy, r, *stops):
    return {'type': 'radial', 'coords': (cx, cy, r), 'stops': stops}


GOLD = linear(0, 0, 0, 1, (0, '#FFF1B5'), (0.45, '#E0B24F'), (1, '#8A6420'))  # relativ zur Form (siehe box)
GOLD_LINE = '#E0B24F'
STAR = 'M55,57.2 L56.6,61 L60.6,61.3 L57.5,63.9 L58.5,67.8 L55,65.6 L51.5,67.8 L52.5,63.9 L49.4,61.3 L53.4,61 z'

# Bauteile von hinten nach vorn: name, Pfad, Füllung, Kontur, Konturbreite, gedreht?, Rahmen (x, y, w, h) für Verläufe
SHAPES = [
    ('shadow', rect(36, 80, 44, 6, 3), ('#000000', 0.45), None, 0, False, None),
    ('card', rect(45, 25, 26, 38, 3), linear(0, 0, 1, 1, (0, '#33406B'), (1, '#141828')), GOLD_LINE, 1.6, True, (45, 25, 26, 38)),
    ('art', rect(48.5, 29, 19, 14, 1), linear(0, 0, 1, 1, (0, '#5D7BD6'), (1, '#1E2850')), GOLD_LINE, 0.8, True, (48.5, 29, 19, 14)),
    ('shine', rect(49.5, 30, 7, 3, 1), ('#FFFFFF', 0.35), None, 0, True, None),
    ('back', rect(36.5, 49.5, 42, 36, 4), '#3A1F0C', None, 0, False, None),               # Rückendeckel (Dicke)
    ('pages', rect(35, 48, 42, 36, 4), linear(0, 0, 1, 1, (0, '#F4ECD8'), (1, '#B9AD92')), None, 0, False, (35, 48, 42, 36)),
    ('binder', rect(33, 46, 42, 36, 4), linear(0, 0, 1, 1, (0, '#A8693A'), (0.55, '#7A4520'), (1, '#4E2810')), GOLD_LINE, 1.8, False, (33, 46, 42, 36)),
    ('spine', rect(33.9, 46.9, 8, 34.2, 3), linear(0, 0, 1, 0, (0, '#3A1D08'), (0.5, '#6E3B18'), (1, '#3A1D08')), None, 0, False, (33.9, 46.9, 8, 34.2)),
    ('ring1', circle(37.9, 53, 1.9), radial(0.35, 0.35, 0.9, (0, '#FFF6CC'), (0.5, '#E0B24F'), (1, '#7A5418')), None, 0, False, (36, 51.1, 3.8, 3.8)),
    ('ring2', circle(37.9, 63, 1.9), radial(0.35, 0.35, 0.9, (0, '#FFF6CC'), (0.5, '#E0B24F'), (1, '#7A5418')), None, 0, False, (36, 61.1, 3.8, 3.8)),
    ('ring3', circle(37.9, 73, 1.9), radial(0.35, 0.35, 0.9, (0, '#FFF6CC'), (0.5, '#E0B24F'), (1, '#7A5418')), None, 0, False, (36, 71.1, 3.8, 3.8)),
    ('gloss', rect(43, 47.3, 28, 1.4, 0.7), ('#FFFFFF', 0.28), None, 0, False, None),        # Glanzkante oben
    ('star', STAR, linear(0, 0, 0, 1, (0, '#FFF1B5'), (0.5, '#E0B24F'), (1, '#8A6420')), None, 0, False, (49.4, 57.2, 11.2, 10.6)),
    ('clasp', rect(69, 57.5, 9, 11, 2), linear(0, 0, 0, 1, (0, '#FFF1B5'), (0.5, '#E0B24F'), (1, '#8A6420')), None, 0, False, (69, 57.5, 9, 11)),
]
BACKGROUND = radial(0.5, 0.42, 0.75, (0, '#26304D'), (0.6, '#121726'), (1, '#090B12'))


def shape(name):
    return next(s for s in SHAPES if s[0] == name)


def abs_coords(paint, box):
    """Verlaufs-Koordinaten von 0..1 (bezogen auf die Form) in Zeichenflächen-Koordinaten."""
    x, y, w, h = box
    c = paint['coords']
    if paint['type'] == 'linear':
        return (x + c[0] * w, y + c[1] * h, x + c[2] * w, y + c[3] * h)
    return (x + c[0] * w, y + c[1] * h, c[2] * max(w, h))


# ---------- SVG (PNG-Symbole) ----------


def svg_paint(paint, box, gid, defs):
    if isinstance(paint, str):
        return f'fill="{paint}"'
    if isinstance(paint, tuple):
        return f'fill="{paint[0]}" fill-opacity="{paint[1]}"'
    stops = ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in paint['stops'])
    if paint['type'] == 'linear':
        x1, y1, x2, y2 = abs_coords(paint, box)
        defs.append(f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="{n(x1)}" y1="{n(y1)}" x2="{n(x2)}" y2="{n(y2)}">{stops}</linearGradient>')
    else:
        cx, cy, r = abs_coords(paint, box)
        defs.append(f'<radialGradient id="{gid}" gradientUnits="userSpaceOnUse" cx="{n(cx)}" cy="{n(cy)}" r="{n(r)}">{stops}</radialGradient>')
    return f'fill="url(#{gid})"'


def svg(view='0 0 108 108', background=True, clip=None):
    angle, px, py = CARD_TILT
    defs = []
    if clip == 'circle':
        defs.append('<clipPath id="c"><circle cx="54" cy="54" r="39"/></clipPath>')
    elif clip == 'rounded':
        defs.append('<clipPath id="c"><rect x="15" y="15" width="78" height="78" rx="14"/></clipPath>')
    bg = f'<rect width="108" height="108" {svg_paint(BACKGROUND, (0, 0, 108, 108), "bg", defs)}/>' if background else ''
    body = ''
    for i, (name, path, fill, stroke, width, tilted, box) in enumerate(SHAPES):
        attrs = f'd="{path}" {svg_paint(fill, box, f"g{i}", defs)}'
        if stroke:
            attrs += f' stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round"'
        if tilted:
            attrs += f' transform="rotate({angle} {px} {py})"'
        body += f'<path {attrs}/>'
    body = bg + f'<g transform="translate(54 {54 + SHIFT_Y}) scale({SCALE}) translate(-54 -54)">{body}</g>'
    group = f'<g clip-path="url(#c)">{body}</g>' if clip else body
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}"><defs>{"".join(defs)}</defs>{group}</svg>'


def render(svg_text, size, out):
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(svg_text)
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), '-o', out, f.name], check=True)
    os.unlink(f.name)


# ---------- Android-Vektor ----------

def argb(color, alpha=1.0):
    return f'#{round(alpha * 255):02X}{color[1:]}'


def android_path(path, fill, stroke, width, box, indent):
    pad = ' ' * indent
    attrs = f'android:pathData="{path}"'
    if isinstance(fill, str):
        attrs += f' android:fillColor="{argb(fill)}"'
    elif isinstance(fill, tuple):
        attrs += f' android:fillColor="{argb(fill[0], fill[1])}"'
    if stroke:
        attrs += f' android:strokeColor="{argb(stroke)}" android:strokeWidth="{width}" android:strokeLineJoin="round"'
    if not isinstance(fill, dict):
        return f'{pad}<path {attrs} />'
    items = ''.join(f'\n{pad}      <item android:offset="{o}" android:color="{argb(c)}" />' for o, c in fill['stops'])
    if fill['type'] == 'linear':
        x1, y1, x2, y2 = abs_coords(fill, box)
        grad = f'android:type="linear" android:startX="{n(x1)}" android:startY="{n(y1)}" android:endX="{n(x2)}" android:endY="{n(y2)}"'
    else:
        cx, cy, r = abs_coords(fill, box)
        grad = f'android:type="radial" android:centerX="{n(cx)}" android:centerY="{n(cy)}" android:gradientRadius="{n(r)}"'
    return (f'{pad}<path {attrs}>\n{pad}  <aapt:attr name="android:fillColor">\n{pad}    <gradient {grad}>{items}\n'
            f'{pad}    </gradient>\n{pad}  </aapt:attr>\n{pad}</path>')


VECTOR_HEAD = ('<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
               '    xmlns:aapt="http://schemas.android.com/aapt"\n'
               '    android:width="108dp" android:height="108dp"\n'
               '    android:viewportWidth="108" android:viewportHeight="108">\n')


def android_vector(monochrome=False):
    angle, px, py = CARD_TILT
    plain, tilted = [], []
    if monochrome:
        # Einfarbig: Karte als Umriss, Ordner als Fläche mit ausgesparten Ringen (verdeckt das Kartenende)
        rings = ' '.join(shape(r)[1] for r in ('ring1', 'ring2', 'ring3'))
        tilted = [f'    <path android:pathData="{shape(k)[1]}" android:strokeColor="#FFFFFFFF" android:strokeWidth="{shape(k)[4] + 0.6}" android:strokeLineJoin="round" />'
                  for k in ('card', 'art')]
        plain = [f'    <path android:pathData="{shape("binder")[1]} {rings}" android:fillColor="#FFFFFFFF" android:fillType="evenOdd" />',
                 f'    <path android:pathData="{shape("clasp")[1]}" android:fillColor="#FFFFFFFF" />']
        body = (f'    <group android:rotation="{angle}" android:pivotX="{px}" android:pivotY="{py}">\n'
                + '\n'.join('    ' + t for t in tilted) + '\n    </group>\n' + '\n'.join(plain))
    else:
        # Reihenfolge beibehalten: gedrehte Teile als eigene Gruppen an ihrer Stelle
        parts = []
        for name, path, fill, stroke, width, is_tilted, box in SHAPES:
            line = android_path(path, fill, stroke, width, box, 6 if is_tilted else 4)
            if is_tilted:
                line = (f'    <group android:rotation="{angle}" android:pivotX="{px}" android:pivotY="{py}">\n'
                        f'{line}\n    </group>')
            parts.append(line)
        body = '\n'.join(parts)
    title = 'Einfarbige Variante für „Designte Symbole“ (Android 13+)' if monochrome else \
        'App-Symbol als Vektor: plastischer Sammelordner, aus dem eine Karte herausschaut (erzeugt von tools/make_icons.py)'
    return (f'<?xml version="1.0" encoding="utf-8"?>\n<!-- {title} -->\n' + VECTOR_HEAD +
            f'  <group android:pivotX="54" android:pivotY="54" android:scaleX="{SCALE}" android:scaleY="{SCALE}" android:translateY="{SHIFT_Y}">\n{body}\n  </group>\n</vector>\n')


def android_background():
    return ('<?xml version="1.0" encoding="utf-8"?>\n<!-- Hintergrund des App-Symbols: dunkel mit Lichtschein hinter dem Ordner (erzeugt von tools/make_icons.py) -->\n'
            + VECTOR_HEAD + android_path('M0,0 h108 v108 h-108 z', BACKGROUND, None, 0, (0, 0, 108, 108), 2) + '\n</vector>\n')


ADAPTIVE = ('<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@drawable/ygo_icon_background" />\n'
            '    <foreground android:drawable="@drawable/ygo_icon_foreground" />\n'
            '    <monochrome android:drawable="@drawable/ygo_icon_monochrome" />\n</adaptive-icon>\n')


def main():
    v26 = os.path.join(RES, 'drawable-v26')
    open(os.path.join(v26, 'ygo_icon_foreground.xml'), 'w').write(android_vector())
    open(os.path.join(v26, 'ygo_icon_background.xml'), 'w').write(android_background())
    open(os.path.join(v26, 'ygo_icon_monochrome.xml'), 'w').write(android_vector(True))
    for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
        open(os.path.join(RES, 'mipmap-anydpi-v26', name), 'w').write(ADAPTIVE)
    for folder, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
        render(svg('15 15 78 78', clip='rounded'), size, os.path.join(RES, f'mipmap-{folder}', 'ic_launcher.png'))
        render(svg('15 15 78 78', clip='circle'), size, os.path.join(RES, f'mipmap-{folder}', 'ic_launcher_round.png'))
    render(svg('15 15 78 78'), 192, os.path.join(ROOT, 'icon-192.png'))
    render(svg('15 15 78 78'), 512, os.path.join(ROOT, 'icon-512.png'))
    render(svg(), 512, os.path.join(ROOT, 'icon-maskable-512.png'))
    print('Symbole erzeugt.')


if __name__ == '__main__':
    main()
