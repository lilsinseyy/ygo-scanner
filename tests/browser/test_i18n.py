"""Mehrsprachigkeit: Handysprache wird erkannt, Texte und Zahlenformat wechseln,
Sprachwahl in den Einstellungen, Kartensuche in der App-Sprache, kein deutscher Rest."""
import re

import pytest

ENTRIES = [{"id": "a", "name": "Blue-Eyes White Dragon", "code": "LOB-EN001", "rarity": "Ultra Rare", "quantity": 2, "price": 24.5, "added": "2026-03-10T10:00:00.000Z"}]
STORAGE = {"ygo.collection": ENTRIES, "ygo.lastBackup": "2026-12-01T00:00:00.000Z"}
GERMAN = re.compile(r"[äöüÄÖÜß]|\b(und|der|die|nicht|mit|Karte|Karten|Sammlung|noch|keine?|für|auf|wird)\b")
# alle sichtbaren und vorgelesenen Texte der Seite
ALL_TEXTS = """() => { const out = new Set(); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement.closest('script, style, [data-no-i18n]')) continue;
    const t = n.nodeValue.trim(); if (t) out.add(t); }
  document.querySelectorAll('[placeholder], [title], [aria-label]').forEach((e) => ['placeholder', 'title', 'aria-label']
    .forEach((a) => { const v = e.getAttribute(a); if (v) out.add(v); }));
  return [...out]; }"""


def german_left(app):
    return [t for t in app.js(ALL_TEXTS) if GERMAN.search(t)]


def visit_all_tabs(app):
    app.tab("sammlung")
    app.page.click("#viewBinder")
    for tab in ["decks", "handel", "spielen", "einstellungen"]:
        app.tab(tab)


def loaded_languages(app):
    """Merkt sich, welche Sprachdateien die Seite anfordert (vor dem Öffnen aufrufen)."""
    seen = set()
    app.page.on("request", lambda r: seen.update(re.findall(r"/js/(lang-\w+)\.js", r.url)))
    return seen


def test_englisches_handy(new_app):
    app = new_app(locale="en-US")
    seen = loaded_languages(app)
    app.open(STORAGE)
    assert app.js("[LANG, document.documentElement.lang, LOCALE]") == ["en", "en", "en-GB"]
    assert app.js("[document.querySelector('#viewBinder').textContent, _t('Karte hinzufügen'), pl(3, 'Karte', 'Karten'), pl(2, 'Booster', 'Booster')]") == [
        "Binder", "Add card", "3 cards", "2 boosters"]
    assert app.js("[_t('„{0}“ zu „{1}“ hinzugefügt.', 'A', 'B'), _tn(1, '{0} Preis aktualisiert', '{0} Preise aktualisiert'), _tn(4, '{0} Preis aktualisiert', '{0} Preise aktualisiert')]") == [
        "“A” added to “B”.", "1 price updated", "4 prices updated"]
    assert app.js("euro.format(1234.5)") == "€1,234.50"
    assert app.js("[document.getElementById('language').value, CONFIG.ocrLanguages.join('+')]") == ["EN", "eng"]  # Kartensuche auf Englisch
    visit_all_tabs(app)
    assert german_left(app) == []

    # in den Einstellungen auf Französisch umstellen (lädt die App neu)
    with app.page.expect_navigation():
        app.js("setAppLanguage('fr')")
    app.ready()
    assert seen == {"lang-en", "lang-fr"}  # erst Englisch, nach dem Umstellen Französisch
    assert app.js("[LANG, document.getElementById('appLanguage').value, document.getElementById('language').value, euro.format(1234.5)]") == [
        "fr", "fr", "FR", "1.234,50\xa0€"]
    assert app.js("[document.querySelector('#viewBinder').textContent, pl(1, 'Karte', 'Karten'), pl(2, 'Karte', 'Karten')]") == ["Classeur", "1 carte", "2 cartes"]


@pytest.mark.parametrize("locale, lang, binder, add", [
    ("it-IT", "it", "Raccoglitore", "Aggiungi carta"),
    ("es-ES", "es", "Carpeta", "Añadir carta"),
    ("pt-PT", "pt", "Pasta", "Adicionar carta"),
])
def test_weitere_sprachen_ohne_deutsche_reste(new_app, locale, lang, binder, add):
    app = new_app(locale=locale).open(STORAGE)
    assert app.js("[LANG, document.querySelector('#viewBinder').textContent, _t('Karte hinzufügen')]") == [lang, binder, add]
    assert german_left(app) == []


@pytest.mark.parametrize("locale, lang", [("lb-LU", "de"), ("nl-NL", "en")])  # Luxemburgisch → Deutsch, unbekannt → Englisch
def test_ersatzsprache(new_app, locale, lang):
    app = new_app(locale=locale).open(STORAGE)
    assert app.js("LANG") == lang


def test_deutsch_bleibt_deutsch(new_app):
    app = new_app().open(STORAGE)
    assert app.js("[LANG, document.querySelector('#viewBinder').textContent, pl(2, 'Booster', 'Booster'), euro.format(1234.5)]") == [
        "de", "Ordner", "2 Booster", "1.234,50\xa0€"]


@pytest.mark.parametrize("locale, files", [("de-DE", set()), ("en-US", {"lang-en"}), ("fr-FR", {"lang-fr"})])
def test_nur_die_eigene_sprache_wird_geladen(new_app, locale, files):
    app = new_app(locale=locale)
    seen = loaded_languages(app)
    app.open(STORAGE)
    assert seen == files


def test_texte_beim_laden_der_module_sind_uebersetzt(new_app):
    # Rangnamen und Gegnerstufen werden schon beim Laden von ranks.js übersetzt –
    # das Wörterbuch muss also vor allen anderen Modulen da sein
    app = new_app(locale="en-US").open(STORAGE)
    assert app.js("[RANKS[0].name, RANKS[10].name, DIFFICULTY[0].label]") == ["Rookie", "Pharaoh", "Easy"]


def test_fehlende_sprachdatei_startet_auf_deutsch(new_app):
    # z. B. offline, bevor die Datei zwischengespeichert war: lieber deutsch als gar nicht
    app = new_app(locale="fr-FR")
    app.context.route("**/js/lang-fr.js", lambda r: r.fulfill(status=404, body=""))
    app.open(STORAGE)
    assert app.js("[LANG, document.documentElement.lang, _t('Karte hinzufügen'), RANKS[0].name]") == ["fr", "de", "Karte hinzufügen", "Neuling"]
    assert app.js("document.querySelector('#viewBinder').textContent") == "Ordner"
