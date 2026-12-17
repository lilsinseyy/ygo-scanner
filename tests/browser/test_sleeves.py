"""Ordner-Sammelobjekte: Hüllen & Einbände, Freischalten durch Sammeln, pro Ordner einstellbar;
Startanimation."""
import datetime
import re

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
    assert app.js("load('ygo.unlocksSeen')") == ["sleeve:matte", "scFrame:gold"]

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
    assert app.wait("[...els.binderSleeve.options].filter(o => o.disabled).map(o => o.value).join() || false") == "gold,pearl,holo,crystal,dragon,millennium,ruby,carbon,emerald,sakura,aurora,lava"
    pg.select_option("#binderSleeve", "matte")
    pg.select_option("#binderCover", "black")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-matte")
    assert app.js("els.binderView.dataset.cover") == "black"
    expect(pg.locator(".binder-lid")).to_have_count(1)  # neuer Einband klappt auf …
    expect(pg.locator(".binder-lid")).to_have_count(0)  # … und verschwindet wieder
    expect(pg.locator("#binderStyleHint")).to_contain_text("Gilt für „Meine Sammlung“. 7 von 34 frei")
    app.js("session.activeCollection = 'wishlist'; renderBinder()")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-standard")
    assert app.js("els.binderView.dataset.cover") == "standard"
    app.js("session.activeCollection = 'main'; renderBinder()")
    expect(pg.locator("#binderGrid")).to_have_class("binder-grid sleeve-matte")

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
      const sleeve = (id) => { const g = document.createElement('div'); g.className = 'binder-grid sleeve-' + id;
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
      SLEEVES.forEach((s) => { const g = document.createElement('div'); g.className = 'binder-grid sleeve-' + s.id;
        const p = document.createElement('div'); p.className = 'pocket'; p.append(pocketFx()); g.append(p); document.body.append(g);
        const anims = g.getAnimations({ subtree: true });
        anims.forEach((a) => a.effect.getKeyframes().forEach((k) => Object.keys(k).forEach((prop) => { if (!ok.has(prop)) bad.push(s.id + ':' + prop) })));
        own[s.id] = anims.filter((a) => a.animationName !== 'sleeve-sheen').length;
        g.remove() }); return { bad: [...new Set(bad)], own } })()""")
    assert motion["bad"] == []
    # jede besondere Hülle hat einen eigenen Effekt, nicht nur den Folienglanz aller Hüllen
    assert [sid for sid, n in motion["own"].items() if n == 0] == ["standard", "matte"]
    # Schildchen (Anzahl, PSA, Ass) liegen über allen Effekten
    layers = app.js("""(() => { const g = document.createElement('div'); g.className = 'binder-grid sleeve-dragon';
      const p = document.createElement('div'); p.className = 'pocket'; const q = document.createElement('span'); q.className = 'pocket-qty';
      p.append(pocketFx(), q); g.append(p); document.body.append(g);
      const z = (el, pseudo) => +getComputedStyle(el, pseudo).zIndex || 0;
      const r = { qty: z(q), fx: z(p.querySelector('.pocket-fx')), ring: z(p, '::before'), sheen: z(p, '::after') }; g.remove(); return r })()""")
    assert layers["qty"] > max(layers["fx"], layers["ring"], layers["sheen"])


def test_huellen_stehen_still_bei_bewegung_reduzieren(new_app):
    app = new_app().open(STORAGE)
    app.page.emulate_media(reduced_motion="reduce")
    running = app.js("""(() => { const out = [];
      SLEEVES.forEach((s) => { const g = document.createElement('div'); g.className = 'binder-grid sleeve-' + s.id;
        const p = document.createElement('div'); p.className = 'pocket'; p.append(pocketFx()); g.append(p); document.body.append(g);
        g.getAnimations({ subtree: true }).forEach((a) => out.push(s.id + ':' + a.animationName)); g.remove() });
      return out })()""")
    assert running == []


def test_deckel_liegt_beim_aufklappen_genau_auf_dem_einband(new_app):
    app = new_app().open(STORAGE)
    pg = app.page
    app.tab("sammlung")
    pg.click("#viewBinder")  # Öffnen der Ordneransicht klappt den Einband auf
    pg.wait_for_selector(".binder-lid", state="attached")
    # Deckel am Anfang festhalten, dann Kanten mit dem Einband der offenen Seite vergleichen
    gap = app.js("""(() => { document.querySelector('.binder-lid').getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = 0 });
      const g = binderGrid.getBoundingClientRect(), f = document.querySelector('.lid-front').getBoundingClientRect(),
        cs = getComputedStyle(binderGrid, '::before');
      const cover = [g.left + parseFloat(cs.left), g.top + parseFloat(cs.top), g.right - parseFloat(cs.right), g.bottom - parseFloat(cs.bottom)];
      return Math.max(...[f.left, f.top, f.right, f.bottom].map((v, i) => Math.abs(v - cover[i]))) })()""")
    assert gap < 1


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
