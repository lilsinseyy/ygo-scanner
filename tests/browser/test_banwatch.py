"""Banlist-Wächter: neue Liste erkennen, betroffene Decks melden, Änderungen unter „Bannliste“."""
import re

from playwright.sync_api import expect

from app import card_api


def banned(cid, name, status):
    return {"id": cid, "name": name, "banlist_info": {"ban_tcg": status}}


NEW = [banned(1, "Ash Blossom & Joyous Spring", "Forbidden"), banned(2, "Pot of Greed", "Forbidden"), banned(4, 'Maxx "C"', "Limited")]
OLD = {"updated": "2026-01-01T00:00:00.000Z", "dbDate": None, "cards": {
    "1": {"name": "Ash Blossom & Joyous Spring", "status": "Limited"},
    "2": {"name": "Pot of Greed", "status": "Forbidden"},
    "3": {"name": "Raigeki", "status": "Limited"},
    "4": {"name": 'Maxx "C"', "status": "Forbidden"}}}
DECKS = [
    {"id": "d1", "name": "Snake-Eye", "main": [{"id": 1, "name": "Ash Blossom & Joyous Spring", "qty": 1}, {"id": 3, "name": "Raigeki", "qty": 1}], "extra": [], "side": []},
    {"id": "d2", "name": "Blauäugig", "main": [{"id": 4, "name": 'Maxx "C"', "qty": 1}], "extra": [], "side": []},
    {"id": "d3", "name": "Unberührt", "main": [{"id": 9, "name": "Kuriboh", "qty": 3}], "extra": [], "side": []},
]


def api_extra(ep, q):
    if ep == "checkDBVer.php":
        return [{"database_version": "1", "last_update": "2026-12-01 10:00:00"}]
    return {"data": NEW} if q.get("banlist") else None


def test_neue_banlist_meldet_betroffene_decks(new_app):
    app = new_app(api=card_api(extra=api_extra)).open({"ygo.banlist": OLD, "ygo.decks": DECKS, "ygo.lastBackup": "2026-12-01T00:00:00.000Z"})
    pg = app.page
    app.wait("getBanReport()")
    assert app.js("getBanReport().changes.map(c => [c.name, c.from, c.to])") == [
        ["Ash Blossom & Joyous Spring", "Limited", "Forbidden"], ['Maxx "C"', "Forbidden", "Limited"], ["Raigeki", "Limited", None]]
    expect(pg.locator("#tab-decks")).to_have_class(re.compile(r"\bhas-news\b"))

    app.tab("decks")
    expect(pg.locator("#banWatchBanner")).to_be_visible()
    expect(pg.locator("#banWatchBannerTitle")).to_have_text("Neue Banlist – 2 deiner Decks sind betroffen")
    expect(pg.locator("#banWatchBannerText")).to_have_text("1 Deck ist jetzt nicht mehr turnierlegal →")
    pg.click("#banWatchBannerOpen")
    report = pg.locator("#banWatchBody")
    for text in ["Snake-Eye", "nicht mehr legal – öffnen und anpassen", "↓ Limitiert → Verboten", "1× – erlaubt 0",
                 "↑ Limitiert → Unbegrenzt", "Blauäugig", "✓ bleibt legal", "↑ Verboten → Limitiert"]:
        expect(report).to_contain_text(text)
    expect(report).not_to_contain_text("Unberührt")

    pg.click('#banWatchBody [data-deck="d1"]')
    expect(pg.locator("#banWatchDialog")).to_be_hidden()
    assert app.js("currentDeckId") == "d1"
    expect(pg.locator("#banWatchBanner")).to_be_hidden()
    pg.click("#viewBanlist")
    expect(pg.locator("#banChanges summary")).to_have_text(re.compile(r"Änderungen der neuen Liste \(3, erkannt am \d+\. \w+ \d{4}\)"))

    # gleiche Liste nochmal laden → kein neuer Bericht
    app.js("save(BAN_REPORT_KEY, { ...getBanReport(), date: 'x' })")
    app.js("loadBanlist(true)")
    assert app.js("getBanReport().date") == "x"
