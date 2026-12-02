"""Erzeugt alle App-Symbole aus einer Vorlage: Sammelordner, aus dem eine Karte herausschaut.

  python3 tools/make_icons.py

Schreibt:
  android-overlay/res/drawable-v26/ygo_icon_foreground.xml   adaptives Symbol (Vektor)
  android-overlay/res/drawable-v26/ygo_icon_monochrome.xml   einfarbig für „Designte Symbole“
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

BG = '#0F121C'
GOLD = '#E0B24F'
LEATHER = '#7A4520'
SPINE = '#5C3216'
CARD = '#1F2335'
ART = '#2A3150'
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


STAR = 'M55,57.2 L56.6,61 L60.6,61.3 L57.5,63.9 L58.5,67.8 L55,65.6 L51.5,67.8 L52.5,63.9 L49.4,61.3 L53.4,61 z'

# (Pfad, Füllung, Kontur, Konturbreite, gedreht?)
SHAPES = [
    (rect(45, 25, 26, 38, 3), CARD, GOLD, 1.6, True),        # Karte hinter dem Ordner
    (rect(48.5, 29, 19, 14, 1), ART, GOLD, 0.8, True),        # Bildfeld der Karte
    (rect(33, 46, 42, 36, 4), LEATHER, GOLD, 1.8, False),     # Ordner
    (rect(33.9, 46.9, 8, 34.2, 3), SPINE, None, 0, False),     # Rücken
    (circle(37.9, 53, 1.9), GOLD, None, 0, False),            # Ringe
    (circle(37.9, 63, 1.9), GOLD, None, 0, False),
    (circle(37.9, 73, 1.9), GOLD, None, 0, False),
    (STAR, GOLD, None, 0, False),                             # Prägung
    (rect(69, 57.5, 9, 11, 2), GOLD, None, 0, False),         # Verschluss
]


def svg(view='0 0 108 108', background=True, clip=None):
    angle, px, py = CARD_TILT
    defs = ''
    body = ''
    if clip == 'circle':
        defs = '<clipPath id="c"><circle cx="54" cy="54" r="39"/></clipPath>'
    elif clip == 'rounded':
        defs = '<clipPath id="c"><rect x="15" y="15" width="78" height="78" rx="14"/></clipPath>'
    if background:
        body += f'<rect width="108" height="108" fill="{BG}"/>'
    for path, fill, stroke, width, tilted in SHAPES:
        attrs = f'd="{path}" fill="{fill}"'
        if stroke:
            attrs += f' stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round"'
        if tilted:
            attrs += f' transform="rotate({angle} {px} {py})"'
        body += f'<path {attrs}/>'
    if background:
        bg, body = body.split('/>', 1)[0] + '/>', body.split('/>', 1)[1]
    else:
        bg = ''
    body = bg + f'<g transform="translate(54 {54 + SHIFT_Y}) scale({SCALE}) translate(-54 -54)">{body}</g>'
    group = f'<g clip-path="url(#c)">{body}</g>' if clip else body
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}"><defs>{defs}</defs>{group}</svg>'


def render(svg_text, size, out):
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(svg_text)
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), '-o', out, f.name], check=True)
    os.unlink(f.name)


def android_vector(monochrome=False):
    angle, px, py = CARD_TILT
    white = '#FFFFFFFF'
    argb = lambda c: '#FF' + c[1:]
    plain, tilted = [], []
    if monochrome:
        # Einfarbig: Karte als Umriss, Ordner als Fläche mit ausgesparten Ringen (verdeckt das Kartenende)
        binder, rings = SHAPES[2][0], ' '.join(sh[0] for sh in SHAPES[4:7])
        tilted = [f'    <path android:pathData="{sh[0]}" android:strokeColor="{white}" android:strokeWidth="{sh[3] + 0.6}" android:strokeLineJoin="round" />'
                  for sh in SHAPES[:2]]
        plain = [f'<path android:pathData="{binder} {rings}" android:fillColor="{white}" android:fillType="evenOdd" />',
                 f'<path android:pathData="{SHAPES[8][0]}" android:fillColor="{white}" />']
        plain = ['    ' + p for p in plain]
    for path, fill, stroke, width, is_tilted in ([] if monochrome else SHAPES):
        line = f'<path android:pathData="{path}" android:fillColor="{argb(fill)}"'
        if stroke:
            line += f' android:strokeColor="{argb(stroke)}" android:strokeWidth="{width}" android:strokeLineJoin="round"'
        line += ' />'
        (tilted if is_tilted else plain).append('    ' + line)
    group = (f'    <group android:rotation="{angle}" android:pivotX="{px}" android:pivotY="{py}">\n'
             + '\n'.join('    ' + t for t in tilted) + '\n    </group>')
    title = 'Einfarbige Variante für „Designte Symbole“ (Android 13+)' if monochrome else \
        'App-Symbol als Vektor: Sammelordner, aus dem eine Karte herausschaut (erzeugt von tools/make_icons.py)'
    return (f'<?xml version="1.0" encoding="utf-8"?>\n<!-- {title} -->\n'
            '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    android:width="108dp" android:height="108dp"\n'
            '    android:viewportWidth="108" android:viewportHeight="108">\n'
            f'  <group android:pivotX="54" android:pivotY="54" android:scaleX="{SCALE}" android:scaleY="{SCALE}" android:translateY="{SHIFT_Y}">\n{group}\n' + '\n'.join(plain) + '\n  </group>\n</vector>\n')


def main():
    open(os.path.join(RES, 'drawable-v26', 'ygo_icon_foreground.xml'), 'w').write(android_vector())
    open(os.path.join(RES, 'drawable-v26', 'ygo_icon_monochrome.xml'), 'w').write(android_vector(True))
    for folder, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
        render(svg('15 15 78 78', clip='rounded'), size, os.path.join(RES, f'mipmap-{folder}', 'ic_launcher.png'))
        render(svg('15 15 78 78', clip='circle'), size, os.path.join(RES, f'mipmap-{folder}', 'ic_launcher_round.png'))
    render(svg('15 15 78 78'), 192, os.path.join(ROOT, 'icon-192.png'))
    render(svg('15 15 78 78'), 512, os.path.join(ROOT, 'icon-512.png'))
    render(svg(), 512, os.path.join(ROOT, 'icon-maskable-512.png'))
    print('Symbole erzeugt.')


if __name__ == '__main__':
    main()
