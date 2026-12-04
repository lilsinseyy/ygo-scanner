/* =========================================================
   YGO Scanner – js/price.js
   Preisabfrage, Trefferauswahl, fehlertolerante Suche
   ========================================================= */

import { _t, _tn, LOCALE } from './i18n.js';
import { API_LANG, CONFIG, EDITIONS, el, els, LANG_NAMES, load, save, session, setLines } from './core.js';
import { apiGet, cardsByIds, extractSetCode, sameSetNum } from './recognition.js';
import { renderAuthResult, setRefCard } from './auth.js';
import { seriesAdd, showToast } from './ui.js';
import { priceHistoryChart, recordPrices } from './values.js';
import { markNews } from './nav.js';

/* ---------- Preisabfrage ---------- */

export async function fetchCards(name, lang) {
  const params = { fname: name };
  if (API_LANG[lang]) params.language = API_LANG[lang];
  const json = await apiGet('cardinfo.php', params);
  return json?.data ?? [];
}

export function pickCard(cards, name) {
  const lower = name.toLowerCase();
  return cards.find((c) => c.name.toLowerCase() === lower) ?? cards[0];
}

export function findPrint(card, code) {
  if (!code || !card.card_sets) return null;
  return card.card_sets.find((s) => {
    const parsed = extractSetCode(s.set_code);
    return parsed && sameSetNum(code, parsed);
  }) ?? null;
}

function formatPrice(value, currency) {
  const num = Number.parseFloat(value);
  if (!Number.isFinite(num) || num <= 0) return '–';
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency }).format(num);
}

// Sortiert Treffer: passender Set-Code > exakter Name > Name beginnt mit Suche > Rest (A–Z)
export function rankCards(cards, query, code) {
  const q = query.toLowerCase();
  const rank = (c) => {
    const n = c.name.toLowerCase();
    if (code && findPrint(c, code)) return -1;
    if (session.scanHints?.imageCandidates?.[0]?.id === c.id) return 0;
    if (n === q) return 1;
    if (n.startsWith(q)) return 2;
    return 3;
  };
  return [...cards].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'de'));
}

export function cardMeta(card) {
  const stats = card.atk != null
    ? (card.def != null ? _t('ATK {0} / DEF {1}', card.atk, card.def) : _t('ATK {0}', card.atk))
    : null;
  return [
    card.type,
    card.attribute,
    card.level != null && _t('Stufe {0}', card.level),
    card.linkval != null && _t('Link {0}', card.linkval),
    stats,
  ].filter(Boolean).join(' · ');
}

function showMessage(text) {
  els.priceResult.textContent = text;
  els.addFromPrice.hidden = true;
  els.addToDeck.hidden = true;
  session.lastLookup = null;
  renderAuthResult();
}

// Liste zum Antippen, wenn die Suche mehrere Karten findet
function showMatches() {
  const { cards, query } = session.lastResults;
  els.addFromPrice.hidden = true;
  els.addToDeck.hidden = true;
  session.lastLookup = null;

  const list = el('ul', null, { class: 'match-list' });
  cards.slice(0, CONFIG.maxMatches).forEach((card, index) => {
    const button = el('button', null, { type: 'button', class: 'match', 'data-index': String(index) });
    const text = el('span', null, { class: 'match-text' });
    text.append(el('strong', card.name));
    const meta = cardMeta(card);
    if (meta) text.append(el('small', meta));
    button.append(text, el('span', formatPrice(card.card_prices?.[0]?.cardmarket_price, 'EUR'), { class: 'match-price' }));
    const li = el('li');
    li.append(button);
    list.append(li);
  });

  els.priceResult.replaceChildren(
    el('strong', session.lastResults.image
      ? _t('Bilderkennung: mögliche Karten')
      : session.lastResults.fuzzy ? _t('Unsicher erkannt: „{0}“', query) : _t('{0} Treffer für „{1}“', cards.length, query)),
    el('p', session.lastResults.fuzzy ? _t('Welche ist es? (wahrscheinlichste zuerst)') : _t('Tippe die richtige Karte an:'), { class: 'hint' }),
    list,
  );
  if (cards.length > CONFIG.maxMatches) {
    els.priceResult.append(el('p', _t('Nur die ersten {0} werden angezeigt – gib den Namen genauer ein.', CONFIG.maxMatches), { class: 'hint' }));
  }
  markNews('preis');
}

// Detailansicht einer Karte inkl. Preis und "Zur Sammlung"
function showCard(card) {
  const { cards, lang, code } = session.lastResults;
  session.lastCard = card;
  const prices = card.card_prices?.[0] ?? {};
  const print = findPrint(card, code);
  setRefCard(card, print, lang);

  const cmLink = el('a', _t('Auf Cardmarket ansehen'), {
    href: `https://www.cardmarket.com/de/YuGiOh/Products/Search?searchString=${encodeURIComponent(card.name)}`,
    target: '_blank',
    rel: 'noopener',
  });

  const details = el('p');
  setLines(details, [
    el('strong', card.name),
    cardMeta(card),
    _t('Cardmarket (Ø): {0}', formatPrice(prices.cardmarket_price, 'EUR')),
    _t('TCGplayer (Ø): {0}', formatPrice(prices.tcgplayer_price, 'USD')),
    print && _t('Ausgabe: {0} · {1} · {2}', print.set_name, print.set_rarity, formatPrice(print.set_price, 'USD')),
    session.scanHints?.edition && _t('Auflage (Scan): {0}', EDITIONS[session.scanHints.edition]),
    _t('Durchschnittspreis über alle Ausgaben – unabhängig von Sprache und Auflage (1. Auflage ist oft mehr wert).'),
    cmLink,
  ]);
  els.priceResult.replaceChildren(details);
  renderGradingLinks(card, print, lang);
  renderSetOverview(card, print);

  if (cards.length > 1) {
    els.priceResult.append(el('button', _t('Andere Karte wählen ({0} Treffer)', cards.length), { type: 'button', class: 'back-to-matches' }));
  }

  const cmPrice = Number.parseFloat(prices.cardmarket_price);
  session.lastLookup = {
    name: card.name,
    code: code?.full ?? '',
    rarity: print?.set_rarity ?? '',
    language: lang,
    price: Number.isFinite(cmPrice) && cmPrice > 0 ? cmPrice : null,
    edition: session.scanHints?.edition ?? 'unlimited',
    cardId: card.id ?? null,
    archetype: card.archetype ?? '',
    photo: session.scanHints?.photo ?? null,
    grading: session.pendingGrading,
  };
  const historyCard = { cardId: card.id ?? null, name: card.name };
  (session.lastLookup.price ? recordPrices([{ card: historyCard, price: session.lastLookup.price }]) : Promise.resolve())
    .then(() => priceHistoryChart(historyCard))
    .then((chart) => { if (chart && details.isConnected) details.after(chart); });
  renderCardText(card, lang);
  els.addFromPrice.hidden = false;
  els.addToDeck.hidden = false;
  renderAuthResult();
  markNews('preis');
  seriesAdd();
}

// Kartentext aufklappbar, mit Umschalten Deutsch ⇄ Englisch
function renderCardText(card, lang) {
  if (!card.desc) return;
  const box = el('details', null, { class: 'card-text' });
  const other = lang === 'EN' ? 'DE' : 'EN';
  box.append(
    el('summary', _t('Kartentext ({0})', LANG_NAMES[lang] ?? lang)),
    el('p', card.desc, { class: 'card-desc' }),
    el('button', _t('Auf {0} anzeigen', LANG_NAMES[other]), { type: 'button', class: 'text-lang', 'data-text-lang': other, 'data-card-id': String(card.id) }),
  );
  els.priceResult.append(box);
}

async function switchCardText(button) {
  const box = button.closest('.card-text');
  const target = button.dataset.textLang;
  button.disabled = true;
  try {
    const params = { id: button.dataset.cardId };
    if (API_LANG[target]) params.language = API_LANG[target];
    const card = (await apiGet('cardinfo.php', params))?.data?.[0];
    if (!card?.desc) throw new Error(_t('kein Text'));
    box.querySelector('.card-desc').textContent = card.desc;
    box.querySelector('summary').textContent = _t('Kartentext ({0}) – {1}', LANG_NAMES[target], card.name);
    const back = target === 'EN' ? 'DE' : 'EN';
    button.dataset.textLang = back;
    button.textContent = _t('Auf {0} anzeigen', LANG_NAMES[back]);
  } catch {
    showToast(_t('Kein Kartentext auf {0} gefunden.', LANG_NAMES[target]));
  }
  button.disabled = false;
}

function handlePriceResultClick(event) {
  const textButton = event.target.closest('button[data-text-lang]');
  if (textButton) {
    switchCardText(textButton);
    return;
  }
  if (!session.lastResults) return;
  const match = event.target.closest('button.match');
  if (match) {
    const card = session.lastResults.cards[Number(match.dataset.index)];
    if (card) {
      showCard(card);
      els.priceResult.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    return;
  }
  if (event.target.closest('button.back-to-matches')) showMatches();
}

/* Fehlertolerante Suche für ungenau erkannte Namen */

export function normalizeName(text) {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ß]/g, '');
}

// Ähnlichkeit 0–1 über gemeinsame Buchstabenpaare (robust gegen Tippfehler und Müll-Zeichen)
function similarity(a, b) {
  const pairs = (text) => {
    const t = normalizeName(text);
    const list = [];
    for (let i = 0; i < t.length - 1; i++) list.push(t.slice(i, i + 2));
    return list;
  };
  const pa = pairs(a);
  const pb = pairs(b);
  if (!pa.length || !pb.length) return 0;
  const counts = new Map();
  pb.forEach((p) => counts.set(p, (counts.get(p) ?? 0) + 1));
  let shared = 0;
  pa.forEach((p) => {
    const n = counts.get(p);
    if (n) { shared++; counts.set(p, n - 1); }
  });
  return (2 * shared) / (pa.length + pb.length);
}

async function fuzzySearch(query, lang) {
  const hints = session.scanHints ?? {};
  // Wortteile aus der Suche und aus allen gelesenen Namensvarianten
  const words = `${query} ${hints.extraText ?? ''}`.match(/[A-Za-zÀ-ÿß]{4,}/g) ?? [];
  // Lange OCR-Wörter enthalten oft Fehler oder verschmolzene Wörter ("MADAMEAVERRE") –
  // deshalb mit Anfang und Ende suchen ("madam", "verre"), kurze Wörter ganz
  const fragments = new Set();
  [...new Set(words.map((w) => w.toLowerCase()))]
    .sort((a, b) => b.length - a.length)
    .forEach((w) => {
      if (w.length >= 7) {
        fragments.add(w.slice(0, 5));
        fragments.add(w.slice(-5));
      } else {
        fragments.add(w);
      }
    });

  // Alle Wortteile gleichzeitig abfragen (max. 8 – bleibt unter dem API-Limit von 20/s)
  const found = new Map();
  const lists = await Promise.all([...fragments].slice(0, 8).map(async (fragment) => {
    const cards = await fetchCards(fragment, lang).catch(() => []);
    return cards.length || !API_LANG[lang] ? cards : fetchCards(fragment, 'EN').catch(() => []);
  }));
  lists.forEach((cards) => cards.slice(0, 300).forEach((c) => found.set(c.id ?? c.name, c)));

  // Kandidaten aus der Bilderkennung dazunehmen
  const imageIds = (hints.imageCandidates ?? []).map((c) => c.id);
  const missing = imageIds.filter((id) => ![...found.values()].some((c) => c.id === id)).slice(0, 3);
  (await cardsByIds(missing, lang).catch(() => [])).forEach((c) => found.set(c.id, c));

  const compareText = `${query} ${hints.extraText ?? ''}`;
  const hasPartial = (card) => Boolean(hints.partial) && (card.card_sets ?? [])
    .some((s) => s.set_code?.endsWith(hints.partial.num));

  return [...found.values()]
    .map((card) => {
      const score = Math.max(similarity(query, card.name), similarity(compareText, card.name));
      // Passt die Nummer aus dem Set-Code (z. B. …122), ist die Karte sehr wahrscheinlich richtig
      const imageRank = imageIds.indexOf(card.id);
      const imageBonus = imageRank === -1 ? 0 : 0.6 - imageRank * 0.08; // bester Bildtreffer zählt am meisten
      return { card, score: score + (hasPartial(card) ? 0.4 : 0) + imageBonus };
    })
    .filter((x) => x.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, CONFIG.maxMatches)
    .map((x) => x.card);
}

export async function showArtCandidates(candidates, lang, code) {
  showMessage(_t('Lade mögliche Karten…'));
  const cards = await cardsByIds(candidates.map((c) => c.id), lang);
  if (!cards.length) {
    showMessage(_t('Keine Karte sicher erkannt – gib den Namen manuell ein.'));
    return;
  }
  session.lastResults = { cards, query: _t('Bilderkennung'), lang, code, fuzzy: true, image: true };
  showMatches();
}

export async function lookupPrice(name, lang, code = null) {
  name = name.trim();
  if (name.length < 2) {
    showMessage(_t('Bitte mindestens 2 Zeichen eingeben.'));
    return;
  }

  showMessage(_t('Suche Preis…'));
  session.lastResults = null;

  try {
    let cards = await fetchCards(name, lang);
    if (!cards.length && API_LANG[lang]) cards = await fetchCards(name, 'EN'); // Fallback

    if (!cards.length) {
      // Fehlertolerant weitersuchen: mit Wortteilen, dann nach Ähnlichkeit sortieren
      showMessage(_t('Keine exakte Karte zu „{0}“ – suche ähnliche…', name));
      const similar = await fuzzySearch(name, lang);
      if (similar.length) {
        session.lastResults = { cards: similar, query: name, lang, code, fuzzy: true };
        showMatches();
      } else {
        showMessage(_t('Keine Karte zu „{0}“ gefunden. Prüfe die Schreibweise oder wähle eine andere Sprache.', name));
      }
      return;
    }

    cards = rankCards(cards, name, code);
    session.lastResults = { cards, query: name, lang, code };

    // Eindeutig: nur ein Treffer, exakter Name oder passender Set-Code → direkt anzeigen
    const top = cards[0];
    const certain = cards.length === 1
      || top.name.toLowerCase() === name.toLowerCase()
      || (code && findPrint(top, code));

    if (certain) showCard(top);
    else showMatches();
  } catch (err) {
    console.error(err);
    showMessage(navigator.onLine
      ? _t('Preisabfrage fehlgeschlagen: {0}', err.message)
      : _t('Keine Internetverbindung.'));
  }
}

function handlePriceSubmit(event) {
  event.preventDefault();
  session.seriesArmed = false; // manuelle Suche fügt nie automatisch hinzu
  if (session.busy) return;
  lookupPrice(els.cardName.value, els.language.value, session.lastSetCode);
}

/* ---------- In welchen Ausgaben (Sets) gibt es die Karte? ---------- */

const SET_DATES_KEY = 'ygo.setDates';
let setDatesPromise = null;

// Erscheinungsdaten aller Sets (einmal pro Woche aktualisiert)
function loadSetDates() {
  if (!setDatesPromise) {
    setDatesPromise = (async () => {
      const cached = load(SET_DATES_KEY, null);
      if (cached?.dates && Date.now() - Date.parse(cached.updated) < 7 * 86_400_000) return cached.dates;
      const list = await apiGet('cardsets.php', {});
      if (!Array.isArray(list)) return cached?.dates ?? {};
      const dates = {};
      list.forEach((s) => {
        if (s?.set_name && s.tcg_date) dates[s.set_name] = s.tcg_date;
      });
      save(SET_DATES_KEY, { updated: new Date().toISOString(), dates });
      return dates;
    })().catch(() => {
      setDatesPromise = null;
      return {};
    });
  }
  return setDatesPromise;
}

function renderSetOverview(card, print) {
  const sets = Array.isArray(card.card_sets) ? card.card_sets : [];
  if (!sets.length) return;

  const box = el('details', null, { class: 'set-overview' });
  const summary = el('summary', _tn(sets.length, 'In {0} Ausgabe erschienen', 'In {0} Ausgaben erschienen'));
  const list = el('ul');
  box.append(summary, list,
    el('p', _t('Codes laut Datenbank auf Englisch (-EN); deutsche Karten tragen stattdessen -DE. Preise: TCGplayer je Ausgabe.'), { class: 'hint' }));
  els.priceResult.append(box);

  const fmt = new Intl.DateTimeFormat(LOCALE, { month: 'short', year: 'numeric' });
  const render = (dates = {}) => {
    const rows = sets.map((s) => ({ ...s, date: dates[s.set_name] ?? null }))
      .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.set_code.localeCompare(b.set_code));
    list.replaceChildren();
    rows.forEach((s) => {
      const isScanned = print && s.set_code === print.set_code && s.set_rarity === print.set_rarity;
      const li = el('li', null, { class: isScanned ? 'scanned' : '' });
      const head = el('div', null, { class: 'set-head' });
      head.append(el('strong', s.set_name), el('span', formatPrice(s.set_price, 'USD'), { class: 'set-price' }));
      const meta = [s.set_code, s.set_rarity, s.date && fmt.format(new Date(s.date)), isScanned && _t('← deine Ausgabe')]
        .filter(Boolean).join(' · ');
      li.append(head, el('small', meta));
      list.append(li);
    });
    const first = rows.find((r) => r.date);
    summary.textContent = _tn(sets.length, 'In {0} Ausgabe erschienen', 'In {0} Ausgaben erschienen')
      + (first ? _t(' · erstmals {0} ({1})', new Date(first.date).getFullYear(), first.set_code.split('-')[0]) : '');
  };
  render();
  loadSetDates().then(render);
}

/* ---------- PSA-Population (Grading): Links zu den offiziellen Zahlen ----------
   PSA bietet keine Suche nach Kartennamen an – deshalb öffnen wir die
   passende Suche im Browser (englischer Kartenname + Set). */

function renderGradingLinks(card, print, lang) {
  const box = el('div', null, { class: 'grading-links' });
  box.append(el('strong', _t('Grading-Population')));
  const psa = el('a', _t('PSA-Population suchen ↗'), { target: '_blank', rel: 'noopener' });
  const pc = el('a', _t('PSA & CGC bei PriceCharting ↗'), { target: '_blank', rel: 'noopener' });
  box.append(psa, pc, el('small', _t('Wie oft die Karte schon mit PSA 1–10 bewertet wurde – öffnet im Browser.')));
  els.priceResult.append(box);

  const setLinks = (englishName) => {
    const setName = print?.set_name ?? '';
    psa.href = `https://www.google.com/search?q=${encodeURIComponent(`site:psacard.com/pop "${englishName}" ${setName} yugioh`.trim())}`;
    pc.href = `https://www.pricecharting.com/search-products?type=prices&q=${encodeURIComponent(`${englishName} ${setName}`.trim())}`;
  };
  setLinks(card.name);
  // PSA führt Yu-Gi-Oh!-Karten unter dem englischen Namen
  if (API_LANG[lang] && card.id) {
    apiGet('cardinfo.php', { id: card.id })
      .then((json) => { if (json?.data?.[0]?.name) setLinks(json.data[0].name); })
      .catch(() => {});
  }
}

export function initPrice() {
  els.priceForm.addEventListener('submit', handlePriceSubmit);
  els.priceResult.addEventListener('click', handlePriceResultClick);
  // neuer Name von Hand → Hinweise aus dem letzten Scan gelten nicht mehr
  els.cardName.addEventListener('input', () => { session.lastSetCode = null; session.scanHints = null; session.seriesArmed = false; });
}
