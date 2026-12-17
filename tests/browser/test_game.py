"""Kartenspiel mit der eigenen Sammlung: Passungsregeln der Zauber, eine ganze Partie,
Rang, Missionen, Titel und Gestaltungen, Ass-Karten, Animationen, Testmodus."""
import re

import pytest
from playwright.sync_api import expect

from app import card_api


def monster(i, name, race, attr, atk, deff, lv, arch=None, price="1.00"):
    return {"id": i, "name": name, "type": "Effect Monster", "frameType": "effect", "race": race, "attribute": attr,
            "atk": atk, "def": deff, "level": lv, "archetype": arch, "card_prices": [{"cardmarket_price": price}], "desc": "x"}


def spell(i, name, race, desc, arch=None):
    return {"id": i, "name": name, "type": "Spell Card", "frameType": "spell", "race": race, "archetype": arch, "desc": desc,
            "card_prices": [{"cardmarket_price": "0.50"}]}


def trap(i, name, race):
    return {"id": i, "name": name, "type": "Trap Card", "frameType": "trap", "race": race, "desc": "x", "card_prices": [{"cardmarket_price": "0.50"}]}


CARDS = [
    monster(1, "Blue-Eyes White Dragon", "Dragon", "LIGHT", 3000, 2500, 8, "Blue-Eyes", "12.00"),
    monster(2, "Dark Magician", "Spellcaster", "DARK", 2500, 2100, 7, "Dark Magician", "5.00"),
    monster(3, "Celtic Guardian", "Warrior", "EARTH", 1400, 1200, 4),
    monster(4, "Gaia", "Warrior", "DARK", 2300, 2100, 7),
    monster(5, "Red-Eyes Black Dragon", "Dragon", "DARK", 2400, 2000, 7, "Red-Eyes", "8.00"),
    monster(6, "Kuriboh", "Fiend", "DARK", 300, 200, 1),
    monster(7, "Mystical Elf", "Spellcaster", "LIGHT", 800, 2000, 4),
    monster(8, "Feral Imp", "Fiend", "DARK", 1300, 1400, 4),
    monster(9, "Summoned Skull", "Fiend", "DARK", 2500, 1200, 6),
    monster(10, "Giant Soldier of Stone", "Rock", "EARTH", 1300, 2000, 3),
    spell(20, "The Melody of Awakening Dragon", "Normal", 'Add up to 2 "Blue-Eyes" monsters', "Blue-Eyes"),
    spell(21, "Dragon Treasure", "Equip", "A Dragon-Type monster equipped with this card increases its ATK and DEF by 300 points."),
    spell(22, "Warrior Field", "Field", "All Warrior-Type monsters gain 300 ATK."),
    spell(23, "Pot of Greed", "Normal", "Draw 2 cards."),
    spell(24, "Mystical Space Typhoon", "Quick-Play", "Target 1 Spell/Trap on the field; destroy that target."),
    spell(25, "Dark Energy", "Equip", "A Fiend-Type monster equipped with this card increases its ATK and DEF by 300 points."),
    trap(30, "Magic Cylinder", "Normal"),
    trap(31, "Solemn Judgment", "Counter"),
]
ENTRIES = [{"id": f"e{c['id']}", "name": c["name"], "cardId": c["id"], "quantity": 2, "price": 1} for c in CARDS if c["id"] != 3]
ENTRIES.append({"id": "e3", "name": "Celtic Guardian", "quantity": 2})  # ohne Datenbank-ID → wird über den Namen zugeordnet
STORAGE = {"ygo.collection": ENTRIES, "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}
# fiktive Partie, die alle Missionen auf einmal erfüllt
BIG = ("{roundsWon:50,roundsLost:0,closeWins:5,counterSaves:0,cheapWins:5,cardWins:{},byRace:{},byStat:{atk:50,def:50,lv:50,price:50},"
       "spellsUsed:50,fullHitWins:5,trapsTriggered:5,bestRoundStreak:6}")


@pytest.fixture
def app(new_app):
    return new_app(api=card_api(CARDS)).open(STORAGE)


def play(app, use_spell=False):
    """Eine Partie zu Ende spielen: immer den ersten Wert wählen; liefert, ob ein Zauber eingesetzt wurde."""
    pg = app.page
    used = False
    for _ in range(300):
        if pg.locator("[data-game='restart']").count():
            return used
        spells = pg.locator("#gameZoneMine [data-spell]")
        if use_spell and not used and spells.count():
            spells.first.click()
            used = True
            continue
        stat = pg.locator("#gameActions [data-stat]")
        if stat.count():
            stat.first.click()
            continue
        for action in ["reveal", "resolve", "next"]:
            button = pg.locator(f"#gameActions [data-game='{action}']")
            if button.count():
                button.click()
                break
    raise AssertionError("Partie endet nicht")


def enabled(app, select):
    return app.js(f"[...{select}.options].filter(o => !o.disabled).map(o => o.value)")


def test_passungsregeln(app):
    fits = app.js("""(C) => { const mk = (c) => ({ name: c.name, info: compactInfo(c), kind: cardKind(c) });
      const by = Object.fromEntries(C.map((c) => [c.id, mk(c)]));
      return [[20, 1], [20, 5], [21, 5], [21, 2], [22, 4], [22, 2], [23, 1], [25, 9], [25, 1]].map(([s, m]) => { const f = spellFit(by[s], by[m]); return f.mult + ' ' + f.label }) }""", CARDS)
    assert fits == ["2 Volltreffer (Blue-Eyes)", "0 passt nicht (nur Blue-Eyes)", "1 passt (Drache)", "0 passt nicht (nur Drache)",
                    "1 passt (Krieger)", "0 passt nicht (nur Krieger)", "0.5 allgemein (halber Bonus)", "1 passt (Unterweltler)",
                    "0 passt nicht (nur Unterweltler)"]
    # Ausrüstung auf einem Drachen: ATK-Bonus, aber nichts für die Stufe
    assert app.js("""(C) => { const mk = (c) => ({ name: c.name, info: compactInfo(c), kind: cardKind(c) });
      const s = mk(C.find((c) => c.id === 21)), m = mk(C.find((c) => c.id === 5)); return [spellBonus(s, m, 'atk').value, spellBonus(s, m, 'lv').usable] }""", CARDS) == [1000, False]


def test_partie_rang_und_belohnungen(app):
    pg = app.page
    app.tab("spielen")
    pg.click("#viewGame")
    expect(pg.locator("#gameSetupInfo")).to_have_text("18 Karten in deinen Sammlungen – die Werte werden beim Start geladen.")
    # als Neuling nur der leichteste Gegner (nach der ersten Partie kann je nach Ausgang schon mehr frei sein)
    assert enabled(app, "gameDifficulty") == ["0"]
    pg.click("#gameStart")
    expect(pg.locator("#gameBoard")).to_be_visible()
    expect(pg.locator("#gameScore")).to_have_text(re.compile(r"Runde 1/15 · Du \d+ Karten · Computer \d+ Karten"))
    assert app.js("getCollection().find(e => e.id === 'e3').cardId") == 3, "Datenbank-ID über den Namen nachgetragen"
    play(app, use_spell=True)  # mit einem Zauber, falls einer auf der Hand ist
    info = pg.locator("#gameInfo")
    expect(info).to_contain_text("Endstand:")  # Ausgang ist Zufall – „Held der Partie“ gibt es nur mit gewonnenen Runden
    expect(pg.locator(".xp-gain")).to_have_count(1)
    games, has_xp, results = app.js("(() => { const p = getProfile(); return [p.games, p.xp > 0, p.wins + p.losses + p.draws] })()")
    assert (games, has_xp, results) == (1, True, 1)

    pg.click("[data-game='restart']")
    expect(pg.locator("#gameSetup")).to_be_visible()
    rank = pg.locator("#gameProfile .rank-head")

    # Rang und Ass nachstellen
    app.js("(() => { const p = getProfile(); p.xp = 1200; p.wins = Math.max(p.wins, 1); p.cardWins = { e1: 5, e2: 1 }; saveProfile(p); renderCollection() })()")
    pg.click("#viewDuel")
    pg.click("#viewGame")
    expect(rank).to_contain_text("Elite-Duellant")
    assert len(enabled(app, "gameDifficulty")) == 3
    expect(pg.locator("#gameDaily .mission-list li")).to_have_count(6)
    assert pg.locator("#gameTitleSelect option:not([disabled])").count() >= 2
    assert enabled(app, "gameFrame") == ["standard", "holo", "ice", "gold", "bronze"]  # Bronze: erster Sieg
    assert enabled(app, "gameBack") == ["standard", "dragon", "sunburst", "vortex", "snow", "scales"]  # neue an Rängen bis Elite-Duellant

    # Missionen: Tag, Bonus, Woche – und keine wird zweimal erfüllt
    progress = f"progressMissions({{ stats: {BIG}, outcome: 'win', difficulty: 2, dailyDone: 0 }}, p)"
    first = app.js(f"(() => {{ forget('ygo.missions'); const p = getProfile(); const d = {progress}; saveProfile(p); return d.map(m => [m.kind, m.id]) }})()")
    kinds = [kind for kind, _ in first]
    assert "Tagesmission" in kinds and "Wochenmission" in kinds
    # welche Tagesmissionen es gibt, hängt vom Datum ab – der Bonus kommt genau dann, wenn alle erfüllt sind
    all_daily = app.js("(() => { const s = load('ygo.missions'); return Object.keys(s.daily).length === s.dailyClaimed.length })()")
    assert kinds.count("Bonus") == (1 if all_daily else 0)
    again = app.js(f"(() => {{ const p = getProfile(); return {progress}.map(m => m.id) }})()")
    assert not set(again) & {mid for _, mid in first}

    # 20 Drachen-Siege: Titel, Rahmen und Spielfeld frei
    app.js("(() => { const p = getProfile(); p.raceWins = { Dragon: 20 }; p.missionsDone = Math.max(p.missionsDone, 5); saveProfile(p) })()")
    pg.click("#viewDuel")
    pg.click("#viewGame")
    assert "dragon" in enabled(app, "gameTitleSelect") and "scales" in enabled(app, "gameFrame") and "forest" in enabled(app, "gameField")
    pg.select_option("#gameTitleSelect", "dragon")
    expect(rank).to_contain_text("„Drachenbändiger“")
    pg.click("#gameUnlocksSummary")
    expect(pg.locator("#gameUnlocksSummary")).to_contain_text("Alle Belohnungen (")

    # Gestaltung und Gegner kommen im Spiel an
    pg.select_option("#gameField", "forest")
    pg.select_option("#gameFrame", "gold")
    pg.select_option("#gameBack", "dragon")
    pg.select_option("#gameDifficulty", "2")
    pg.click("#gameStart")
    expect(pg.locator("#gameMine .gcard.frame-gold")).to_have_count(1)
    expect(pg.locator("#gameTheirs .gcard.back-dragon")).to_have_count(1)
    expect(pg.locator("#gameBoard.field-forest")).to_have_count(1)
    expect(pg.locator("#gameScore")).to_have_text(re.compile(r"Runde 1/15 · Du \(„Drachenbändiger“\) \d+ Karten · Computer \d+ Karten"))
    assert app.js("currentGame().difficulty") == 2
    pg.click("#gameQuit")

    # Ass-Karten in Sammlung, Ordner und Abzeichen
    app.tab("sammlung")
    expect(pg.locator("#collectionList .tag-ace")).to_have_count(1)
    wins = pg.locator("#collectionList .tag-wins")
    expect(wins).to_have_count(2)
    assert sorted(wins.all_inner_texts()) == ["1 Sieg", "5 Siege"]  # Reihenfolge hängt von der Sortierung ab
    pg.click("#viewBinder")
    pg.fill("#collectionSearch", "Blue-Eyes White")
    expect(pg.locator(".pocket.ace")).to_have_count(1)
    pg.click("#viewProgress")
    expect(pg.locator(".badge.done").filter(has_text="Erster Sieg")).to_have_count(1)
    expect(pg.locator(".badge.done").filter(has_text="Ass gekürt")).to_have_count(1)


def test_rahmen_und_rueckseiten_bewegen_sich_sparsam(app):
    # jeder besondere Rahmen und jede Rückseite ist animiert …
    still = app.js("""(() => { const moving = (cls) => { const d = document.createElement('div'); d.className = 'gcard ' + cls; document.body.append(d);
      const r = [getComputedStyle(d).animationName, getComputedStyle(d, '::before').animationName, getComputedStyle(d, '::after').animationName].some((a) => a && a !== 'none');
      d.remove(); return r };
      const ids = (list) => list.filter((x) => x.id !== 'standard').map((x) => x.id);
      return [...ids(FRAMES).map((f) => ['frame-' + f, moving('frame-' + f)]), ...ids(BACKS).map((b) => ['back-' + b, moving('back back-' + b)])].filter((x) => !x[1]).map((x) => x[0]) })()""")
    assert still == []
    # … aber nur mit Eigenschaften, die ohne Neuzeichnen auskommen (Akku!)
    repaint = app.js("""(() => { const ok = new Set(['transform', 'opacity', 'filter', 'offset', 'easing', 'composite', 'computedOffset']); const bad = [];
      const ids = (list) => list.filter((x) => x.id !== 'standard').map((x) => x.id);
      [...ids(FRAMES).map((f) => 'frame-' + f), ...ids(BACKS).map((b) => 'back back-' + b)].forEach((cls) => {
        const d = document.createElement('div'); d.className = 'gcard monster ' + cls; document.body.append(d);
        d.getAnimations({ subtree: true }).forEach((a) => a.effect.getKeyframes().forEach((k) => Object.keys(k).forEach((prop) => { if (!ok.has(prop)) bad.push(cls + ':' + prop) })));
        d.remove() }); return [...new Set(bad)] })()""")
    assert repaint == []


def test_testmodus(app):
    pg = app.page
    app.tab("spielen")
    pg.click("#viewGame")
    xp = app.js("getProfile().xp")
    app.js("gameUnlocks.open = true")
    pg.click(".unlock-test")
    assert app.js("[gameFrame, gameBack, gameField, gameTitleSelect, gameDifficulty].every((s) => [...s.options].every((o) => !o.disabled))")
    expect(pg.locator(".preview-grid .gcard")).to_have_count(94)
    expect(pg.locator(".field-swatch")).to_have_count(44)
    pg.select_option("#gameFrame", "rainbow")
    pg.select_option("#gameDifficulty", "5")
    pg.click("#gameStart")
    expect(pg.locator("#gameBoard")).to_be_visible()
    play(app)
    expect(pg.locator("#gameInfo")).to_contain_text("zählt nicht")
    assert app.js("getProfile().xp") == xp, "Testpartien bringen keine Punkte"
    pg.click("[data-game='restart']")
    app.js("gameUnlocks.open = true")
    pg.click(".unlock-test")  # Testmodus aus → Gesperrtes wird wieder gesperrt
    expect(pg.locator("#gameFrame")).to_have_value("standard")
    assert app.js("[...gameFrame.options].find((o) => o.value === 'rainbow').disabled")



def test_belohnungs_vorschauen_laufen_nur_sichtbar(app):
    """Über 200 Vorschauen, die meisten animiert: außerhalb des Bildschirms angehalten (Akku, flüssiges Scrollen)."""
    pg = app.page
    app.tab("spielen")
    pg.click("#viewGame")
    app.js("gameUnlocks.open = true")
    states = """(() => { const a = document.querySelector('.preview-gallery').getAnimations({ subtree: true });
      return [a.filter((x) => x.playState === 'running').length, a.filter((x) => x.playState === 'paused').length] })()"""
    app.wait(f"{states}[1] > 100")
    running, paused = app.js(states)
    assert 0 < running < 60 and paused > 100, (running, paused)
    # eine Vorschau weiter unten läuft, sobald sie zu sehen ist
    last = "document.querySelector('.preview-grid:last-of-type figure:last-child')"
    assert app.js(f"{last}.classList.contains('offscreen')")
    app.js(f"{last}.scrollIntoView()")
    app.wait(f"!{last}.classList.contains('offscreen')")
