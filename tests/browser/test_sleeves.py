"""Ordner-Sammelobjekte: Hüllen & Einbände, Freischalten durch Sammeln, pro Ordner einstellbar;
Startanimation."""
import datetime
import io
import re

import numpy as np
from PIL import Image, ImageFilter
from playwright.sync_api import expect

STORAGE = {"ygo.collection": [{"id": f"c{i}", "name": f"Karte {i}", "code": f"LOB-DE{i:03d}", "quantity": 3, "price": 1} for i in range(10)],
           "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}


def unlocked(app, kind, item):
    return app.js(f"available({kind}.find(x => x.id === '{item}'), getProfile())")


def test_huellen_und_einbaende(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    toast = pg.locator("#toastText")
    # 30 Karten
    assert [unlocked(app, "SLEEVES", "matte"), unlocked(app, "SLEEVES", "gold"), unlocked(app, "COVERS", "black")] == [True, False, False]
    # beim ersten Start wird nichts gemeldet, nur gemerkt
    app.wait("load('ygo.unlocksSeen')")
    expect(pg.locator("#toast")).to_be_hidden()
    assert app.js("load('ygo.unlocksSeen')") == ["sleeve:matte", "sleeve:bronze", "cover:denim", "scCase:maple", "scLayout:single", "scLayout:duo", "scBg:navy", "scFrame:gold", "scFrame:bronze"]

    # 50 Karten → neue Hülle und neuer Einband werden in einem Satz gemeldet
    app.js("saveCollection([...getCollection(), { id: 'x', name: 'Neu', quantity: 20, price: 1, added: new Date().toISOString() }].map(sanitizeEntry))")
    expect(toast).to_contain_text("Neu freigeschaltet – Hülle: Silber-Rand, Einband: Schwarzes Leder & Gold. Unter Sammlung → Ordner → „Ordner gestalten“.")

    # 7 Tage am Stück gescannt → Sternenhimmel
    days = [(datetime.date(2026, 11, 20) + datetime.timedelta(days=i)).isoformat() for i in range(7)]
    app.js("(days) => save('ygo.scanDays', days)", days)
    assert app.js("longestScanStreak()") == 7
    assert unlocked(app, "SLEEVES", "stars")

    # Ordner gestalten, jede Sammlung mit eigenem Stil
    app.tab("sammlung")
    pg.click("#viewBinder")
    pg.click("#binderStyleBox summary")
    assert app.wait("[...els.binderSleeve.options].filter(o => o.disabled).map(o => o.value).join() || false") == (
        "gold,pearl,holo,crystal,dragon,millennium,ruby,carbon,emerald,sakura,aurora,lava,"
        "rosegold,platinum,obsidian,amethyst,topaz,diamond,blizzard,ocean,coral,phoenix,inferno,thunder,neon,circuit,matrix,galaxy,nebula,sunrise,forest,autumn,gothic,royal,jade,ivory,shadow,prism,pharaoh,eternal,heart")
    pg.select_option("#binderSleeve", "matte")
    pg.select_option("#binderCover", "black")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-host sleeve-matte")
    assert app.js("els.binderView.dataset.cover") == "black"
    expect(pg.locator(".binder-lid")).to_have_count(1)  # neuer Einband klappt auf …
    expect(pg.locator(".binder-lid")).to_have_count(0)  # … und verschwindet wieder
    expect(pg.locator("#binderStyleHint")).to_contain_text("Gilt für „Meine Sammlung“. 11 von 96 frei")
    app.js("session.activeCollection = 'wishlist'; renderBinder()")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-host sleeve-standard")
    assert app.js("els.binderView.dataset.cover") == "standard"
    app.js("session.activeCollection = 'main'; renderBinder()")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-host sleeve-matte")

    # Übersicht der Freischaltungen enthält Hüllen und Einbände (Vorschau + Liste)
    app.tab("spielen")
    pg.click("#viewGame")
    headings = app.js("[...document.querySelectorAll('#gameUnlocksBody h4')].map(h => h.textContent)")
    assert headings.count("Hüllen (Ordner)") == 2 and headings.count("Einbände (Ordner)") == 2


def test_startanimation(new_app):
    # im Test sonst aus (navigator.webdriver); App-Start künstlich verlangsamen: Animation darf erst danach loslaufen
    app = new_app(init="""Object.defineProperty(navigator, 'webdriver', { get: () => false });
      document.addEventListener('DOMContentLoaded', () => { const t = Date.now(); while (Date.now() - t < 1500) {} })""").open()
    pg = app.page
    intro = pg.locator("#intro")
    expect(intro).to_have_count(1)
    assert app.js("document.getElementById('intro').classList.contains('play') && document.getAnimations().some(a => a.animationName === 'intro-open' && a.currentTime < 400)")
    expect(intro).to_have_count(0, timeout=6_000)
    expect(pg.locator("#tourDialog")).to_be_visible()  # Rundgang erst nach der Animation

    app.js("localStorage.setItem('ygo.tourDone', 'true')")
    app.reload()
    pg.mouse.click(200, 400)  # Antippen überspringt
    expect(intro).to_have_count(0)
    app.js("localStorage.setItem('ygo.intro', 'false')")
    app.reload()
    expect(intro).to_have_count(0)  # abgeschaltet


def test_jede_huelle_und_jeder_einband_sieht_anders_aus_und_bewegt_sich_sparsam(new_app):
    """Hüllen: eigenes Aussehen, eigener Effekt, nur flüssige Animationen; Schildchen bleiben lesbar."""
    app = new_app().open(STORAGE)
    looks = app.js("""(() => {
      const box = document.createElement('div'); document.body.append(box);
      const sleeve = (id) => { const g = document.createElement('div'); g.className = 'binder-grid sleeve-host sleeve-' + id;
        const p = document.createElement('div'); p.className = 'pocket'; p.append(document.createElement('div'), pocketFx()); g.append(p); box.append(g);
        const b = getComputedStyle(p, '::before'), a = getComputedStyle(p, '::after'), fx = p.querySelector('.pocket-fx');
        return [b.backgroundImage, b.backgroundColor, b.padding, getComputedStyle(p).boxShadow, a.backgroundImage,
          getComputedStyle(fx).boxShadow, getComputedStyle(fx, '::before').backgroundImage].join('|') };
      const cover = (id) => { const d = document.createElement('div'); d.dataset.cover = id; box.append(d);
        const s = getComputedStyle(d); return ['--cv-bg', '--cv-edge', '--cv-page', '--cv-title'].map((v) => s.getPropertyValue(v)).join('|') };
      const out = { sleeves: SLEEVES.map((s) => [s.id, sleeve(s.id)]), covers: COVERS.map((c) => [c.id, cover(c.id)]) };
      box.remove(); return out })()""")
    for kind in ("sleeves", "covers"):
        seen = {}
        for item, look in looks[kind]:
            assert look not in seen, f"{kind}: {item} sieht aus wie {seen.get(look)}"
            seen[look] = item
    # Animationen nur mit Eigenschaften, die ohne Neuzeichnen auskommen (wie bei Rahmen und Rückseiten)
    motion = app.js("""(() => { const ok = new Set(['transform', 'opacity', 'filter', 'offset', 'easing', 'composite', 'computedOffset']); const bad = [], own = {};
      SLEEVES.forEach((s) => { const g = document.createElement('div'); g.className = 'binder-grid sleeve-host sleeve-' + s.id;
        const p = document.createElement('div'); p.className = 'pocket'; p.append(pocketFx()); g.append(p); document.body.append(g);
        const anims = g.getAnimations({ subtree: true });
        anims.forEach((a) => a.effect.getKeyframes().forEach((k) => Object.keys(k).forEach((prop) => { if (!ok.has(prop)) bad.push(s.id + ':' + prop) })));
        own[s.id] = anims.filter((a) => a.animationName !== 'sleeve-sheen').length;
        g.remove() }); return { bad: [...new Set(bad)], own } })()""")
    assert motion["bad"] == []
    # jede besondere Hülle hat einen eigenen Effekt, nicht nur den Folienglanz aller Hüllen
    assert [sid for sid, n in motion["own"].items() if n == 0] == ["standard", "matte"]
    # Schildchen (Anzahl, PSA, Ass) liegen über allen Effekten
    layers = app.js("""(() => { const g = document.createElement('div'); g.className = 'binder-grid sleeve-host sleeve-dragon';
      const p = document.createElement('div'); p.className = 'pocket'; const q = document.createElement('span'); q.className = 'pocket-qty';
      p.append(pocketFx(), q); g.append(p); document.body.append(g);
      const z = (el, pseudo) => +getComputedStyle(el, pseudo).zIndex || 0;
      const r = { qty: z(q), fx: z(p.querySelector('.pocket-fx')), ring: z(p, '::before'), sheen: z(p, '::after') }; g.remove(); return r })()""")
    assert layers["qty"] > max(layers["fx"], layers["ring"], layers["sheen"])


def test_huellen_stehen_still_bei_bewegung_reduzieren(new_app):
    app = new_app().open(STORAGE)
    app.page.emulate_media(reduced_motion="reduce")
    running = app.js("""(() => { const out = [];
      SLEEVES.forEach((s) => { const g = document.createElement('div'); g.className = 'binder-grid sleeve-host sleeve-' + s.id;
        const p = document.createElement('div'); p.className = 'pocket'; p.append(pocketFx()); g.append(p); document.body.append(g);
        g.getAnimations({ subtree: true }).forEach((a) => out.push(s.id + ':' + a.animationName)); g.remove() });
      return out })()""")
    assert running == []


# Größter Abstand (px) zwischen den Kanten des Deckels und des Einbands. Der Einband ist das ::before der
# Ordnerseite; absolut positioniert misst es von der Innenkante ihres Rands (Außenkante + clientLeft/-Top).
LID_GAP = """(() => { const g = binderGrid, r = g.getBoundingClientRect(), cs = getComputedStyle(g, '::before');
  const f = document.querySelector('.lid-front').getBoundingClientRect(), l = r.left + g.clientLeft, t = r.top + g.clientTop;
  const cover = [l + parseFloat(cs.left), t + parseFloat(cs.top), l + g.clientWidth - parseFloat(cs.right), t + g.clientHeight - parseFloat(cs.bottom)];
  return Math.max(...[f.left, f.top, f.right, f.bottom].map((v, i) => Math.abs(v - cover[i]))) })()"""


def test_deckel_liegt_beim_aufklappen_genau_auf_dem_einband(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewBinder")  # Öffnen der Ordneransicht klappt den Einband auf
    pg.wait_for_selector(".binder-lid", state="attached")
    # Deckel am Anfang festhalten, dann Kanten mit dem Einband der offenen Seite vergleichen
    app.js("document.querySelector('.binder-lid').getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = 0 })")
    assert app.js("binderGrid.clientLeft") > 0  # die Seite hat einen Rand – genau den hatte die alte Rechnung übersehen
    assert app.js(LID_GAP) < 1


def test_ordner_zuklappen_und_wieder_aufklappen(new_app):
    # 20 Karten = 3 Seiten: auf der mittleren sind ohne Deckel beide Pfeile aktiv
    app = new_app().open({"ygo.collection": [{"id": f"c{i}", "name": f"Karte {i}", "quantity": 1, "price": 1} for i in range(20)]})
    pg = app.page
    toggle = pg.locator("#binderToggle")
    app.tab("sammlung")
    pg.click("#viewBinder")
    pg.wait_for_selector(".binder-lid", state="attached")  # Aufklappen beim Öffnen startet leicht verzögert …
    pg.wait_for_selector(".binder-lid", state="detached")  # … und ist vorbei
    expect(toggle).to_have_text("Zuklappen")
    pg.click("#binderNext")
    expect(pg.locator("#binderPageLabel")).to_have_text("Seite 2 / 3")
    expect(pg.locator("#binderPrev")).to_be_enabled()
    expect(pg.locator("#binderNext")).to_be_enabled()

    toggle.click()
    expect(pg.locator("#binderGrid > .binder-lid.closed")).to_have_count(1)  # dreht zurück und bleibt liegen
    expect(toggle).to_have_text("Aufklappen")
    expect(toggle).to_have_attribute("aria-pressed", "true")
    expect(pg.locator("#binderPrev")).to_be_disabled()
    expect(pg.locator("#binderNext")).to_be_disabled()
    assert app.js(LID_GAP) < 1  # liegt genau auf dem Einband
    assert app.js("document.querySelector('.binder-lid').getAnimations().length") == 0  # Ruhelage, keine Restdrehung

    # neu gezeichnete Seite (z. B. nachgeladene Bilder): Deckel bleibt; Blättern (auch Wischen) ist gesperrt
    app.js("renderBinder()")
    expect(pg.locator("#binderGrid > .binder-lid.closed")).to_have_count(1)
    app.js("turnBinderPage(1)")  # wartet das Umblättern ab, falls es (fälschlich) stattfindet
    expect(pg.locator("#binderPageLabel")).to_have_text("Seite 2 / 3")

    # Antippen schlägt ihn wieder auf
    pg.click("#binderGrid > .binder-lid")
    expect(toggle).to_have_text("Zuklappen")
    expect(pg.locator(".binder-lid")).to_have_count(0)


# Titel auf dem Deckel: welche Wörter auf mehr als eine Zeile verteilt sind, und ob die breiteste Zeile
# in den Innenabstand des Schilds ragt
TITLE_CHECK = """(() => { const t = document.querySelector('#binderGrid .lid-title'), node = t.firstChild, split = [];
  for (const m of node.textContent.matchAll(/\\S+/g)) { const tops = new Set();
    for (let i = m.index; i < m.index + m[0].length; i++) { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); tops.add(Math.round(r.getBoundingClientRect().top)); }
    if (tops.size > 1) split.push(m[0]); }
  const cs = getComputedStyle(t), room = t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), all = document.createRange();
  all.selectNodeContents(t);
  // das Schild selbst bleibt höchstens 72 % der Vorderseite breit (max-width), wächst also nicht mit dem Wort
  const f = t.parentElement, fs = getComputedStyle(f), face = f.clientWidth - parseFloat(fs.paddingLeft) - parseFloat(fs.paddingRight);
  return { split, inside: all.getBoundingClientRect().width <= room + 0.5, plate: t.offsetWidth <= face * 0.72 + 1 } })()"""


def test_titel_auf_dem_deckel_trennt_keine_woerter(new_app):
    # schmales Handy mit größerer Schrift (Android: Einstellungen → Schriftgröße), wie bei Sinseyy
    app = new_app().open({"ygo.collections": [{"id": "main", "name": "Meine Sammlung"}, {"id": "t", "name": "Sammlerstücke Spezialedition"},
                                              {"id": "x", "name": "Superlangerordnernamedernichtpasst"}]})
    pg = app.page
    pg.emulate_media(reduced_motion="reduce")
    pg.set_viewport_size({"width": 360, "height": 800})
    app.js("document.documentElement.style.fontSize = '20px'")
    app.tab("sammlung")
    pg.click("#viewBinder")
    for collection in ["main", "t"]:
        pg.select_option("#collectionSelect", collection)
        pg.click("#binderToggle")
        assert app.js(TITLE_CHECK) == {"split": [], "inside": True, "plate": True}, collection
        pg.click("#binderToggle")
    # ein Wort, das selbst bei kleinster Schrift nicht passt: darf als Letztes umbrechen, bleibt aber im Schild
    pg.select_option("#collectionSelect", "x")
    pg.click("#binderToggle")
    assert app.js(TITLE_CHECK) == {"split": ["Superlangerordnernamedernichtpasst"], "inside": True, "plate": True}


# cos des Drehwinkels des Deckels: 1 = zugeklappt, 0 = senkrecht, < 0 = nach links aufgeklappt
LID_COS = "new DOMMatrix(getComputedStyle(document.querySelector('#binderGrid > .binder-lid')).transform).m11"


def test_zuklappen_ohne_aufblitzen_und_sofort_in_bewegung(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewBinder")
    # das Aufklappen beim Öffnen startet leicht verzögert: erst kommen, dann gehen lassen
    pg.wait_for_selector(".binder-lid", state="attached")
    pg.wait_for_selector(".binder-lid", state="detached")
    expect(pg.locator("#binderToggle")).to_be_enabled()
    # Tippen und Messen im selben Augenblick: der Deckel darf nicht erst zugeklappt dastehen (Aufblitzen)
    closed, cos = app.js(f"(() => {{ binderToggle.click(); return [isBinderClosed(), {LID_COS}] }})()")
    assert closed and cos < 0.05
    # nach einer Viertelsekunde schwenkt er sichtbar ein (keine tote Zeit außerhalb des Bildes)
    app.js("document.querySelector('.binder-lid').getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = 250 })")
    assert 0.2 < app.js(LID_COS) < 0.98


def test_titel_steht_auf_jedem_einband_auf_ruhigem_grund(new_app):
    """Muster (Streifen, Schuppen, Blüten, Bänder) dürfen nicht durch die Schrift laufen: Unruhe im Schild messen."""
    app = new_app().open({**STORAGE, "ygo.unlockAll": True})
    pg = app.page
    pg.emulate_media(reduced_motion="reduce")
    app.tab("sammlung")
    pg.click("#viewBinder")
    unrest = {}
    for cover in app.js("COVERS.map((c) => c.id)"):
        app.js(f"save('ygo.binderStyles', {{ '*': {{ sleeve: 'standard', cover: '{cover}' }} }}); renderBinder()")
        if app.js("isBinderClosed()"):
            pg.click("#binderToggle")
        pg.click("#binderToggle")
        # Text ausblenden, Mitte des Schilds fotografieren; feine Unruhe = Bild minus weichgezeichnetes Bild
        # (weiche Farbverläufe stören die Schrift nicht und zählen so nicht mit)
        box = app.js("""(() => { const t = document.querySelector('#binderGrid .lid-title'); t.style.color = 'transparent'; t.style.textShadow = 'none';
          const b = t.getBoundingClientRect(); return { x: b.left + b.width * 0.2, y: b.top + b.height * 0.2, width: b.width * 0.6, height: b.height * 0.6 } })()""")
        shot = Image.open(io.BytesIO(pg.screenshot(clip=box))).convert("L")
        detail = np.asarray(shot, dtype=float) - np.asarray(shot.filter(ImageFilter.GaussianBlur(3)), dtype=float)
        unrest[cover] = round(float(detail.std()), 1)
    assert {c: u for c, u in unrest.items() if u > 6} == {}, unrest


def test_themen_einbaende_haben_ein_eigenes_merkmal(new_app):
    app = new_app().open(STORAGE)
    marks = app.js(r"""(async () => { const out = {};
      for (const c of COVERS) {
        const d = document.createElement('div'); d.className = 'cover-swatch'; d.dataset.cover = c.id;
        const t = document.createElement('span'); t.className = 'lid-title'; d.append(t); document.body.append(d);
        const s = getComputedStyle(d);
        // jede eingebettete Grafik muss sich als Bild laden lassen (ein Fehler in der Kodierung bliebe sonst still unsichtbar)
        const urls = [...s.backgroundImage.matchAll(/url\("(data:image[^"]+)"\)/g)].map((m) => m[1]);
        const loaded = await Promise.all(urls.map((u) => { const i = new Image(); i.src = u; return i.decode().then(() => i.naturalWidth > 0, () => false) }));
        out[c.id] = { emblem: s.getPropertyValue('--cv-emblem').trim() !== 'none', band: s.getPropertyValue('--cv-band').trim(),
                      plate: getComputedStyle(t).borderRadius, images: urls.length, loaded: loaded.every(Boolean) };
        d.remove();
      }
      return out })()""")
    assert [c for c, m in marks.items() if m["emblem"]] == ["wood", "millennium", "obsidian", "dragon", "storm"]  # Gewitter: Zackenblitz
    assert [c for c, m in marks.items() if m["band"] != marks["standard"]["band"]] == ["chest"]  # Schloss statt Gummiband
    assert [c for c, m in marks.items() if m["plate"] == "999px"] == ["pharaoh"]  # Kartusche
    # eingebettete Grafiken je Kachel: Merkmale, Schloss und die Werkstoffe (Ledernarbung, gebürstetes Metall)
    assert {c: m["images"] for c, m in marks.items() if m["images"]} == {
        "standard": 1, "black": 1, "purple": 1, "emerald": 1, "silver": 1, "millennium": 2,
        "wood": 2, "chest": 1, "obsidian": 2, "dragon": 1, "honey": 1, "storm": 1}
    assert [c for c, m in marks.items() if not m["loaded"]] == []


def test_leder_ist_genarbt_und_metall_gebuerstet(new_app):
    """Werkstoff sichtbar machen statt nur behaupten: Struktur auf der Fläche des zugeklappten Deckels messen."""
    app = new_app().open({**STORAGE, "ygo.unlockAll": True})
    pg = app.page
    pg.emulate_media(reduced_motion="reduce")
    app.tab("sammlung")
    pg.click("#viewBinder")
    found = {}
    for cover in ["standard", "black", "purple", "emerald", "silver", "millennium"]:
        app.js(f"save('ygo.binderStyles', {{ '*': {{ sleeve: 'standard', cover: '{cover}' }} }}); renderBinder()")
        if app.js("isBinderClosed()"):
            pg.click("#binderToggle")
        pg.click("#binderToggle")
        # Fläche unten zwischen Schild und Naht: frei von Schild, Merkmal und Band
        box = app.js("""(() => { const f = document.querySelector('#binderGrid .lid-front').getBoundingClientRect();
          return { x: f.left + f.width * 0.3, y: f.top + f.height * 0.72, width: f.width * 0.4, height: f.height * 0.12 } })()""")
        shot = Image.open(io.BytesIO(pg.screenshot(clip=box))).convert("L")
        pixels = np.asarray(shot, dtype=float)
        unrest = float((pixels - np.asarray(shot.filter(ImageFilter.GaussianBlur(3)), dtype=float)).std())
        # Richtung: gebürstet = waagrechte Riefen → von oben nach unten viel Wechsel, von links nach rechts wenig
        direction = np.abs(np.diff(pixels, axis=0)).mean() / max(np.abs(np.diff(pixels, axis=1)).mean(), 1e-6)
        emboss = app.js("getComputedStyle(document.querySelector('#binderGrid .lid-front')).getPropertyValue('--cv-emboss').trim() !== 'none'")
        found[cover] = (round(unrest, 1), round(float(direction), 2), emboss)
    for cover in ["standard", "black", "purple", "emerald"]:  # Leder: deutliche Narbung ohne Richtung, mit Blindprägung
        unrest, direction, emboss = found[cover]
        assert unrest >= 10 and 0.6 <= direction <= 1.6 and emboss, (cover, found[cover])
    for cover in ["silver", "millennium"]:  # Metall: sichtbare, waagrechte Bürstenstriche, ohne Prägung
        unrest, direction, emboss = found[cover]
        assert unrest >= 5 and direction >= 6 and not emboss, (cover, found[cover])
    # in der kleinen Kachel keine Blindprägung (läge dort auf der Naht)
    assert app.js("""(() => { const d = document.createElement('div'); d.className = 'cover-swatch'; d.dataset.cover = 'black'; document.body.append(d);
      const v = getComputedStyle(d).getPropertyValue('--cv-emboss').trim(); d.remove(); return v })()""") == "none"


def test_ordner_zuklappen_ohne_animation_bei_bewegung_reduzieren(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    pg.emulate_media(reduced_motion="reduce")
    app.tab("sammlung")
    pg.click("#viewBinder")
    pg.click("#binderToggle")
    assert app.js("document.querySelectorAll('#binderGrid > .binder-lid.closed').length") == 1  # sofort, ohne Warten
    assert app.js("document.querySelector('.binder-lid').getAnimations({ subtree: true }).length") == 0
    pg.click("#binderToggle")
    assert app.js("document.querySelectorAll('.binder-lid').length") == 0


def test_grossansicht_traegt_die_huelle_des_ordners(new_app):
    app = new_app().open({**STORAGE, "ygo.unlockAll": True, "ygo.binderStyles": {"*": {"sleeve": "dragon", "cover": "standard"}}})
    pg = app.page
    sleeve = pg.locator("#cardViewerSleeve")
    app.tab("sammlung")
    pg.click("#viewBinder")
    pg.locator("#binderGrid .pocket[data-id]").first.click()
    expect(pg.locator("#cardViewer")).to_be_visible()
    expect(sleeve).to_be_visible()
    expect(sleeve).to_have_class("cv-sleeve sleeve-host sleeve-dragon")
    # Tasche in Ordnergröße, auf die Karte vergrößert: deckt sie genau ab
    gap = app.js("""(() => { const c = cardViewerCard.getBoundingClientRect(), s = cardViewerSleeve.getBoundingClientRect();
      return Math.max(Math.abs(c.left - s.left), Math.abs(c.top - s.top), Math.abs(c.width - s.width), Math.abs(c.height - s.height)) })()""")
    assert gap < 1.5
    assert sorted(set(app.js("cardViewerSleeve.getAnimations({ subtree: true }).map((a) => a.animationName)"))) == ["rise", "sleeve-flicker"]
    pg.click("#cardViewerClose")

    # Großansicht von anderswo (ohne Ordner): keine Hülle
    entry = app.js("getCollection()[0].id")
    app.js("(id) => CardViewer.open(getCollection().find((e) => e.id === id))", entry)
    expect(pg.locator("#cardViewer")).to_be_visible()
    expect(sleeve).to_be_hidden()


def test_grossansicht_huelle_steht_still_bei_bewegung_reduzieren(new_app):
    app = new_app().open({**STORAGE, "ygo.unlockAll": True, "ygo.binderStyles": {"*": {"sleeve": "sakura", "cover": "standard"}}})
    pg = app.page
    pg.emulate_media(reduced_motion="reduce")
    app.tab("sammlung")
    pg.click("#viewBinder")
    pg.locator("#binderGrid .pocket[data-id]").first.click()
    expect(pg.locator("#cardViewerSleeve")).to_be_visible()
    assert app.js("cardViewerSleeve.getAnimations({ subtree: true }).length") == 0


def test_ringleiste_durchgehend_und_leerhinweis_frei_von_ringen(new_app):
    app = new_app().open({"ygo.theme": "light"})  # helles App-Design, Ordnerseite bleibt dunkel
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewBinder")
    expect(pg.locator(".binder-empty")).to_be_visible()
    m = app.js("""(() => { const rings = document.querySelector('.binder-rings'), bar = getComputedStyle(rings, '::before');
      const ring = rings.querySelector('span').getBoundingClientRect(), range = document.createRange();
      range.selectNodeContents(document.querySelector('.binder-empty'));
      return { bar: parseFloat(bar.height) / rings.getBoundingClientRect().height, ringRight: ring.right,
               textLeft: Math.min(...[...range.getClientRects()].map((r) => r.left)),
               text: getComputedStyle(document.querySelector('.binder-empty')).color } })()""")
    assert m["bar"] > 0.95  # Leiste reicht über die ganze Seitenhöhe
    assert m["textLeft"] > m["ringRight"]  # Hinweistext beginnt rechts der Ringe
    assert app.js("document.documentElement.dataset.theme") == "light"
    assert min(int(v) for v in re.findall(r"\d+", m["text"])[:3]) > 200  # helle Schrift auf dunkler Seite
