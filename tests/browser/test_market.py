"""Einkauf und Verkauf: Lagerort, gemittelter Einkaufspreis, Verkaufen, Bilanz mit Monatsbudget,
Cardmarket-Listen (Wantlist, Verkaufsliste), Verkäufe im Backup."""
from playwright.sync_api import expect

from app import card_api

CARDS = [{"id": 46986414, "name": "Dark Magician"}, {"id": 55144522, "name": "Pot of Greed"},
         {"id": 89631139, "name": "Blue-Eyes White Dragon"}]
SETS = [{"set_name": "Legend of Blue Eyes White Dragon", "set_code": "LOB", "num_of_cards": 126},
        {"set_name": "Starter Deck: Yugi", "set_code": "SDY", "num_of_cards": 50}]
# Android-Teilen und Dateien nachgestellt: geteilte Texte landen in window.__shared
NATIVE = ("window.__shared=[];window.Capacitor={isNativePlatform:()=>true,Plugins:{Share:{share:async(o)=>{window.__shared.push(o)}},"
          "Filesystem:{writeFile:async()=>({uri:'x'}),readFile:async()=>{throw new Error('x')}}}};")


def test_kaufen_verkaufen_bilanz(new_app):
    app = new_app(init=NATIVE, api=card_api(CARDS, SETS)).open()
    pg = app.page
    month = app.js("new Date().toISOString().slice(0,7)")
    app.js(f"""(() => {{ localStorage.setItem('ygo.lastBackup', JSON.stringify(new Date().toISOString()));
      localStorage.setItem('ygo.collection', JSON.stringify([
        {{id:'dm',name:'Dunkler Magier',code:'SDY-DE006',cardId:46986414,quantity:2,price:5,purchase:3,purchased:'{month}-02',location:'Ordner 1, Seite 2',mark:'sell',language:'DE',condition:'NM'}},
        {{id:'w1',name:'Topf der Gier',cardId:55144522,quantity:2,collectionId:'wishlist'}},
        {{id:'w2',name:'Blauäugiger w. Drache',code:'LOB-DE001',cardId:89631139,quantity:1,collectionId:'wishlist'}}])) }})()""")
    app.reload()
    dm = lambda: app.js("getCollection().find(e => e.id === 'dm')")

    app.tab("sammlung")
    info = pg.locator("#collectionList li").first.locator(".card-info")
    expect(info).to_contain_text("Ordner 1, Seite 2")
    expect(info).to_contain_text("Gekauft für 3,00")
    expect(info).to_contain_text("+4,00")  # 2 × (5 − 3)
    pg.fill("#collectionSearch", "ordner 1")  # Suche findet auch den Lagerort
    expect(pg.locator("#collectionList .card-entry")).to_have_count(1)
    pg.fill("#collectionSearch", "")

    # gleiche Karte nochmal gekauft → Einkaufspreis gemittelt
    app.js("""(() => { const c = getCollection(); mergeInto(c, sanitizeEntry({id:newId(),name:'Dunkler Magier',code:'SDY-DE006',cardId:46986414,
      quantity:2,price:5,purchase:5,language:'DE',condition:'NM',mark:'sell'})); saveCollection(c) })()""")
    assert (dm()["purchase"], dm()["quantity"]) == (4, 4)

    app.entry_action(pg.locator(".card-entry").first, "edit")
    expect(pg.locator("#fPurchase")).to_have_value("4.00")
    expect(pg.locator("#fLocation")).to_have_value("Ordner 1, Seite 2")
    expect(pg.locator("#locationList option")).to_have_count(1)
    pg.fill("#fLocation", "Box Rot")
    pg.click("#saveCard")
    app.wait("getCollection().find(e => e.id === 'dm').location === 'Box Rot'")

    # verkaufen über „Verschieben“
    app.entry_action(pg.locator(".card-entry").first, "move")
    pg.click("#moveSell")
    pg.fill("#sellQty", "3")
    pg.fill("#sellPrice", "6")
    pg.click("#sellForm button[type=submit]")
    expect(pg.locator("#toastText")).to_have_text("3× Dunkler Magier für 18,00\xa0€ verkauft (+6,00\xa0€).")
    assert app.js("getSales().map(s => [s.qty, s.price, s.purchase])") == [[3, 6, 4]]
    assert dm()["quantity"] == 1

    # Bilanz mit Monatsbudget
    pg.click("#viewValue")
    pg.fill("#budgetInput", "10")
    pg.press("#budgetInput", "Enter")
    pg.locator("#budgetInput").blur()
    balance = pg.locator("#balanceBox")
    for text in ["Bezahlt (1 Karte mit Einkaufspreis)", "Heute wert", "Gewinn auf dem Papier", "+1,00\xa0€",
                 "Verkauft (3 Karten)", "18,00\xa0€", "Echter Gewinn aus Verkäufen", "+6,00\xa0€",
                 "40 % vom Monatsbudget (10,00\xa0€) – noch 6,00\xa0€ übrig."]:
        expect(balance).to_contain_text(text)
    expect(pg.locator("#salesList li")).to_have_count(1)

    # Cardmarket-Listen mit englischen Namen und Setnamen
    pg.click("#viewList")
    app.menu("#collectionMenu", "#cmWantlist")
    app.wait("window.__shared.length === 1")
    assert app.js("window.__shared.at(-1).text") == "2x Pot of Greed\n1x Blue-Eyes White Dragon (Legend of Blue Eyes White Dragon)"
    app.menu("#collectionMenu", "#cmSell")
    app.wait("window.__shared.length === 2")
    assert app.js("window.__shared.at(-1).text.split('\\n').slice(0, 2)") == [
        "Zu verkaufen (1 Karte, ca. 5,00\xa0€):",
        "1x Dark Magician (Starter Deck: Yugi) – SDY-DE006, Near Mint, Deutsch – ca. 5,00\xa0€"]

    # Verkäufe stecken im Backup und kommen wieder
    assert app.js("buildBackup().sales.length") == 1
    app.js("(() => { const b = buildBackup(); forget('ygo.sales'); return importBackupData(b) })()")
    assert app.js("getSales().map(s => s.qty)") == [3]
