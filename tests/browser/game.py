import os, tempfile
OUT = tempfile.gettempdir()
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
BASE = os.environ.get("BASE_URL", "http://localhost:8765")
import json
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse, parse_qs

def mon(i, name, race, attr, atk, deff, lv, arch=None, price="1.00"):
    return {"id": i, "name": name, "type": "Effect Monster", "frameType": "effect", "race": race, "attribute": attr,
            "atk": atk, "def": deff, "level": lv, "archetype": arch, "card_prices": [{"cardmarket_price": price}], "desc": "x"}
def spell(i, name, race, desc, arch=None):
    return {"id": i, "name": name, "type": "Spell Card", "frameType": "spell", "race": race, "archetype": arch, "desc": desc,
            "card_prices": [{"cardmarket_price": "0.50"}]}
def trap(i, name, race):
    return {"id": i, "name": name, "type": "Trap Card", "frameType": "trap", "race": race, "desc": "x", "card_prices": [{"cardmarket_price": "0.50"}]}

CARDS = [
    mon(1, "Blue-Eyes White Dragon", "Dragon", "LIGHT", 3000, 2500, 8, "Blue-Eyes", "12.00"),
    mon(2, "Dark Magician", "Spellcaster", "DARK", 2500, 2100, 7, "Dark Magician", "5.00"),
    mon(3, "Celtic Guardian", "Warrior", "EARTH", 1400, 1200, 4),
    mon(4, "Gaia", "Warrior", "DARK", 2300, 2100, 7),
    mon(5, "Red-Eyes Black Dragon", "Dragon", "DARK", 2400, 2000, 7, "Red-Eyes", "8.00"),
    mon(6, "Kuriboh", "Fiend", "DARK", 300, 200, 1),
    mon(7, "Mystical Elf", "Spellcaster", "LIGHT", 800, 2000, 4),
    mon(8, "Feral Imp", "Fiend", "DARK", 1300, 1400, 4),
    mon(9, "Summoned Skull", "Fiend", "DARK", 2500, 1200, 6),
    mon(10, "Giant Soldier of Stone", "Rock", "EARTH", 1300, 2000, 3),
    spell(20, "The Melody of Awakening Dragon", "Normal", 'Add up to 2 "Blue-Eyes" monsters', "Blue-Eyes"),
    spell(21, "Dragon Treasure", "Equip", "A Dragon-Type monster equipped with this card increases its ATK and DEF by 300 points."),
    spell(22, "Warrior Field", "Field", "All Warrior-Type monsters gain 300 ATK."),
    spell(23, "Pot of Greed", "Normal", "Draw 2 cards."),
    spell(24, "Mystical Space Typhoon", "Quick-Play", "Target 1 Spell/Trap on the field; destroy that target."),
    spell(25, "Dark Energy", "Equip", "A Fiend-Type monster equipped with this card increases its ATK and DEF by 300 points."),
    trap(30, "Magic Cylinder", "Normal"),
    trap(31, "Solemn Judgment", "Counter"),
]
BYID = {c["id"]: c for c in CARDS}

def api(route):
    u = urlparse(route.request.url); q = {k: v[0] for k, v in parse_qs(u.query).items()}; ep = u.path.split('/')[-1]
    H = {"Access-Control-Allow-Origin": "*"}
    ok = lambda d: route.fulfill(status=200, headers=H, content_type="application/json", body=json.dumps(d))
    if ep == 'checkDBVer.php': return ok([{"last_update": "2026-11-28"}])
    if q.get('banlist'): return ok({"data": []})
    if 'id' in q:
        found = [BYID[int(x)] for x in q['id'].split(',') if int(x) in BYID]
        return ok({"data": found}) if found else route.fulfill(status=400, headers=H, body='{}')
    f = q.get('fname', '').lower(); r = [c for c in CARDS if f and f in c['name'].lower()]
    return ok({"data": r}) if r else route.fulfill(status=400, headers=H, body='{}')

with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_context(locale="de-DE", viewport={"width": 390, "height": 844}, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.route("https://db.ygoprodeck.com/**", api); pg.route("**/data/card-index.json", lambda r: r.fulfill(status=404, body=''))
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=404, body=''))
    pg.goto(BASE + "/index.html")
    entries = [{"id": f"e{c['id']}", "name": c["name"], "cardId": c["id"], "quantity": 2, "price": 1} for c in CARDS if c["id"] != 3]
    entries.append({"id": "e3", "name": "Celtic Guardian", "quantity": 2})  # ohne Datenbank-ID → wird über den Namen zugeordnet
    pg.evaluate(f"localStorage.setItem('ygo.collection', JSON.stringify({json.dumps(entries)})); localStorage.setItem('ygo.lastBackup', new Date().toISOString())")
    pg.reload(); pg.wait_for_timeout(500)

    # Passungsregeln direkt prüfen
    fits = pg.evaluate("""(()=>{const info={}; const mk=(c)=>({name:c.name, info:compactInfo(c), kind:cardKind(c)});
      const C=%s; const by=Object.fromEntries(C.map(c=>[c.id,mk(c)]));
      return [[20,1],[20,5],[21,5],[21,2],[22,4],[22,2],[23,1],[25,9],[25,1]].map(([s,m])=>{const f=spellFit(by[s],by[m]);return f.mult+' '+f.label});})()""" % json.dumps(CARDS))
    print("Passung:", fits)
    print("Bonus Ausrüstung auf Drache ATK:", pg.evaluate("""(()=>{const C=%s;const mk=(c)=>({name:c.name,info:compactInfo(c),kind:cardKind(c)});
      const s=mk(C.find(c=>c.id===21)), m=mk(C.find(c=>c.id===5)); return [spellBonus(s,m,'atk').value, spellBonus(s,m,'lv').usable]})()""" % json.dumps(CARDS)))

    pg.click("#tab-spielen"); pg.click("#viewGame"); pg.wait_for_timeout(200)
    print("Setup:", pg.text_content("#gameSetupInfo"))
    pg.click("#gameStart"); pg.wait_for_timeout(1500)
    print("Board sichtbar:", pg.is_visible("#gameBoard"), "|", pg.text_content("#gameScore"))
    print("ID nachgetragen:", pg.evaluate("getCollection().find(e=>e.id==='e3').cardId"))
    used_spell = False
    for step in range(300):
        if pg.locator("[data-game='restart']").count(): break
        spells = pg.locator("#gameZoneMine [data-spell]")
        if spells.count() and not used_spell:
            spells.first.click(); used_spell = True; continue
        stat = pg.locator("#gameActions [data-stat]")
        if stat.count(): stat.first.click(); continue
        for action in ["reveal", "resolve", "next"]:
            btn = pg.locator(f"#gameActions [data-game='{action}']")
            if btn.count():
                btn.click(); break
        if step == 5: pg.locator("#gameSection").screenshot(path=OUT + "/game_round.png")
    print("Zauber eingesetzt:", used_spell)
    print("Ergebnis:", pg.inner_text("#gameInfo").replace("\n", " | "))
    print("Punkte:", pg.locator(".xp-gain").count(), pg.evaluate("(()=>{const p=getProfile();return [p.games, p.xp>0, p.wins+p.losses+p.draws]})()"))
    pg.click("[data-game='restart']"); print("zurück im Setup:", pg.is_visible("#gameSetup"))
    print("Rang:", pg.inner_text("#gameProfile .rank-head").replace("\n", " "))
    print("Gegner frei (Neuling):", pg.evaluate("[...gameDifficulty.options].filter(o=>!o.disabled).length"))
    # Rang und Ass nachstellen
    pg.evaluate("(()=>{const p=getProfile();p.xp=1200;p.wins=Math.max(p.wins,1);p.cardWins={e1:5,e2:1};saveProfile(p);renderCollection()})()")
    pg.click("#viewDuel"); pg.click("#viewGame")
    print("Gegner frei (Elite):", pg.evaluate("[...gameDifficulty.options].filter(o=>!o.disabled).length"), "|", pg.inner_text("#gameProfile .rank-head").replace("\n", " "))
    print("Missionen:", pg.locator("#gameDaily .mission-list li").count(), "| Titel-Auswahl:", pg.locator("#gameTitleSelect option:not([disabled])").count() >= 2)
    print("Rahmen frei:", pg.evaluate("[...gameFrame.options].filter(o=>!o.disabled).map(o=>o.value)"), "Rückseiten frei:", pg.evaluate("[...gameBack.options].filter(o=>!o.disabled).map(o=>o.value)"))
    BIG = "{roundsWon:50,roundsLost:0,closeWins:5,counterSaves:0,cheapWins:5,cardWins:{},byRace:{},byStat:{atk:50,def:50,lv:50,price:50},spellsUsed:50,fullHitWins:5,trapsTriggered:5,bestRoundStreak:6}"
    first = pg.evaluate("(()=>{forget('ygo.missions');const p=getProfile();const d=progressMissions({stats:%s,outcome:'win',difficulty:2,dailyDone:0},p);saveProfile(p);return d.map(m=>m.kind)})()" % BIG)
    print("Missionen erfüllt:", first.count("Tagesmission"), "Tag,", first.count("Bonus"), "Bonus,", first.count("Wochenmission") >= 1, "Woche")
    again = pg.evaluate("(()=>{const p=getProfile();return progressMissions({stats:%s,outcome:'win',difficulty:2,dailyDone:0},p).filter(m=>m.kind!=='Wochenmission').length})()" % BIG)
    print("Doppelt erfüllt:", again)
    pg.evaluate("(()=>{const p=getProfile();p.raceWins={Dragon:20};p.missionsDone=Math.max(p.missionsDone,5);saveProfile(p)})()")
    pg.click("#viewDuel"); pg.click("#viewGame")
    print("Titel Drache:", pg.evaluate("[...gameTitleSelect.options].find(o=>o.value==='dragon').disabled"), "Rahmen Schuppe:", pg.evaluate("[...gameFrame.options].find(o=>o.value==='scales').disabled"), "Feld Wald:", pg.evaluate("[...gameField.options].find(o=>o.value==='forest').disabled"))
    pg.select_option("#gameTitleSelect", "dragon"); print("Titel angezeigt:", pg.inner_text("#gameProfile .rank-head").replace("\n", " "))
    pg.click("#gameUnlocksSummary"); print("Übersicht:", pg.text_content("#gameUnlocksSummary"))
    pg.select_option("#gameField", "forest")
    pg.select_option("#gameFrame", "gold"); pg.select_option("#gameBack", "dragon")
    pg.select_option("#gameDifficulty", "2"); pg.click("#gameStart"); pg.wait_for_timeout(800)
    print("Schwierigkeit im Spiel:", pg.evaluate("currentGame().difficulty"))
    print("Rahmen im Spiel:", pg.locator("#gameMine .gcard.frame-gold").count(), "Rückseite:", pg.locator("#gameTheirs .gcard.back-dragon").count(), "Feld:", pg.locator("#gameBoard.field-forest").count())
    print("Titel im Spiel:", pg.text_content("#gameScore"))
    pg.locator("#gameSection").screenshot(path=OUT + "/game_gold.png")
    pg.click("#gameQuit")
    pg.click("#tab-sammlung"); pg.wait_for_timeout(200)
    print("Tags:", pg.locator("#collectionList .tag-ace").count(), pg.locator("#collectionList .tag-wins").all_inner_texts())
    pg.click("#viewBinder"); pg.fill("#collectionSearch", "Blue-Eyes White"); pg.wait_for_timeout(400); print("Ass im Ordner:", pg.locator(".pocket.ace").count(), "Rahmen im Ordner:", pg.locator("#binderGrid[class*=sleeve-]").count())
    pg.click("#viewProgress"); pg.wait_for_timeout(400)
    print("Spiel-Abzeichen:", [b for b in pg.locator(".badge.done").all_inner_texts() if "Ass" in b or "Sieg" in b])
    anim = pg.evaluate("""(()=>{const moving=(cls)=>{const d=document.createElement('div');d.className='gcard '+cls;document.body.append(d);
      const r=[getComputedStyle(d).animationName,getComputedStyle(d,'::before').animationName,getComputedStyle(d,'::after').animationName].some(a=>a&&a!=='none');d.remove();return r;};
      const ids=(list)=>list.filter(x=>x.id!=='standard').map(x=>x.id);
      return [...ids(FRAMES).map(f=>['frame-'+f,moving('frame-'+f)]),...ids(BACKS).map(b=>['back-'+b,moving('back back-'+b)])].filter(x=>!x[1]).map(x=>x[0])})()""")
    print("Ohne Bewegung:", anim)
    repaint = pg.evaluate("""(()=>{const ok=new Set(['transform','opacity','filter','offset','easing','composite','computedOffset']);const bad=[];
      const ids=(list)=>list.filter(x=>x.id!=='standard').map(x=>x.id);
      [...ids(FRAMES).map(f=>'frame-'+f),...ids(BACKS).map(b=>'back back-'+b)].forEach(cls=>{
        const d=document.createElement('div');d.className='gcard monster '+cls;document.body.append(d);
        d.getAnimations({subtree:true}).forEach(a=>a.effect.getKeyframes().forEach(k=>Object.keys(k).forEach(prop=>{if(!ok.has(prop))bad.push(cls+':'+prop)})));
        d.remove();});return [...new Set(bad)]})()""")
    print("Mit Neuzeichnen:", repaint)
    pg.click("#tab-spielen"); pg.click("#viewGame"); pg.wait_for_timeout(200)
    xp_before = pg.evaluate("getProfile().xp")
    pg.evaluate("gameUnlocks.open = true")
    pg.click(".unlock-test"); pg.wait_for_timeout(200)
    print("Testmodus:", pg.evaluate("[gameFrame,gameBack,gameField,gameTitleSelect,gameDifficulty].every(s=>[...s.options].every(o=>!o.disabled))"), "Vorschau:", pg.locator(".preview-grid .gcard").count(), pg.locator(".field-swatch").count())
    pg.select_option("#gameFrame", "rainbow"); pg.select_option("#gameDifficulty", "5"); pg.click("#gameStart"); pg.wait_for_timeout(800)
    for step in range(300):
        if pg.locator("[data-game='restart']").count(): break
        stat = pg.locator("#gameActions [data-stat]")
        if stat.count(): stat.first.click(); continue
        for action in ["reveal", "resolve", "next"]:
            btn = pg.locator(f"#gameActions [data-game='{action}']")
            if btn.count(): btn.click(); break
    print("Testpartie:", pg.evaluate("getProfile().xp") == xp_before, "|", "zählt nicht" in pg.inner_text("#gameInfo"))
    pg.click("[data-game='restart']"); pg.wait_for_timeout(200)
    pg.evaluate("gameUnlocks.open = true")
    pg.click(".unlock-test"); pg.wait_for_timeout(200)
    print("Testmodus aus:", pg.input_value("#gameFrame"), pg.evaluate("[...gameFrame.options].find(o=>o.value==='rainbow').disabled"))
    print("errors:", errs)
