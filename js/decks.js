/* =========================================================
   YGO Scanner – js/decks.js
   Decks & Bannliste
   ========================================================= */

import { _t, _tn, LOCALE } from './i18n.js';
import { API_LANG, CONFIG, el, els, Events, load, pl, save, session } from './core.js';
import { clamp } from './camera.js';
import { apiGet, cardsByIds } from './recognition.js';
import { cardMeta, fetchCards, normalizeName, rankCards } from './price.js';
import {
  downloadFile, euro, getCollection, mergeInto, newId, sameCard, sanitizeEntry, saveCollection,
  sleep, toPrice, WISHLIST,
} from './collection.js';
import { showToast } from './ui.js';
import { takeSnapshot } from './backup.js';
import { markNews } from './nav.js';

/* ---------- Decks & Bannliste ---------- */

const DECK_LIMITS = { main: [40, 60], extra: [0, 15], side: [0, 15] };
export const BAN_LIMIT = { Forbidden: 0, Limited: 1, 'Semi-Limited': 2 };
export const BAN_LABEL = { Forbidden: _t('Verboten'), Limited: _t('Limitiert'), 'Semi-Limited': _t('Semi-limitiert') };
const EXTRA_FRAMES = ['fusion', 'synchro', 'xyz', 'link', 'fusion_pendulum', 'synchro_pendulum', 'xyz_pendulum'];
const PART_NAMES = { main: _t('Main'), extra: _t('Extra'), side: _t('Side') };

export let currentDeckId = null;
let banlist = null; // { updated, dbDate, cards: { id: { name, status } } }

export const isExtraCard = (card) => EXTRA_FRAMES.includes(card.frameType)
  || /fusion|synchro|xyz|link/i.test(card.type ?? '');

// Nur das Nötigste einer Karte im Deck speichern
export function deckCardFromApi(card) {
  return {
    id: card.id,
    name: card.name,
    type: card.type ?? '',
    extra: isExtraCard(card),
    price: toPrice(card.card_prices?.[0]?.cardmarket_price),
  };
}

function sanitizeDeckCard(raw) {
  if (!raw || !Number.isInteger(raw.id)) return null;
  return {
    id: raw.id,
    name: String(raw.name ?? _t('Karte {0}', raw.id)).slice(0, 120),
    type: String(raw.type ?? '').slice(0, 60),
    extra: Boolean(raw.extra),
    price: toPrice(raw.price),
    qty: clamp(Number.parseInt(raw.qty, 10) || 1, 1, 3),
  };
}

export function sanitizeDeck(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const part = (list) => (Array.isArray(list) ? list.map(sanitizeDeckCard).filter(Boolean) : []);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : newId(),
    name: String(raw.name ?? _t('Deck')).trim().slice(0, 60) || _t('Deck'),
    main: part(raw.main),
    extra: part(raw.extra),
    side: part(raw.side),
    starters: Array.isArray(raw.starters) ? [...new Set(raw.starters.filter(Number.isInteger))].slice(0, 60) : [],
    going: raw.going === 'second' ? 'second' : 'first',
    updated: typeof raw.updated === 'string' ? raw.updated : new Date().toISOString(),
  };
}

export function getDecks() {
  const data = load(CONFIG.storage.decks, []);
  if (!Array.isArray(data)) return [];
  const list = data.map(sanitizeDeck).filter(Boolean);
  if (data.some((d) => d && (typeof d.id !== 'string' || !d.id || typeof d.updated !== 'string'))) save(CONFIG.storage.decks, list);
  return list;
}

export function saveDecks(decks) {
  save(CONFIG.storage.decks, decks);
}

export function updateDeck(id, change) {
  const decks = getDecks();
  const deck = decks.find((d) => d.id === id);
  if (!deck) return null;
  change(deck);
  deck.updated = new Date().toISOString();
  saveDecks(decks);
  return deck;
}

const partCount = (list) => list.reduce((sum, c) => sum + c.qty, 0);

export function banStatus(id) {
  return banlist?.cards?.[id]?.status ?? null;
}

/* Bannliste laden (einmal am Tag aktualisieren) */

export async function loadBanlist(force = false) {
  const cached = load(CONFIG.storage.banlist, null);
  if (cached?.cards) banlist = cached;
  const fresh = cached?.updated && Date.now() - Date.parse(cached.updated) < 24 * 3600e3;
  if (fresh && !force) return banlist;
  try {
    const lang = els.language.value;
    let json = API_LANG[lang] ? await apiGet('cardinfo.php', { banlist: 'tcg', language: API_LANG[lang] }) : null;
    if (!json?.data?.length) json = await apiGet('cardinfo.php', { banlist: 'tcg' });
    if (!json?.data?.length) return banlist;
    const version = await apiGet('checkDBVer.php', {}).catch(() => null);
    const cards = {};
    json.data.forEach((c) => {
      const status = c.banlist_info?.ban_tcg;
      if (BAN_LIMIT[status] !== undefined) cards[c.id] = { name: c.name, status };
    });
    banlist = {
      updated: new Date().toISOString(),
      dbDate: Array.isArray(version) ? version[0]?.last_update ?? null : null,
      cards,
    };
    save(CONFIG.storage.banlist, banlist);
    // Banlist-Wächter (banwatch.js): nur wenn es schon eine ältere Liste gab
    if (cached?.cards) Events.emit('banlist:changed', { before: cached.cards, after: cards, dbDate: banlist.dbDate });
  } catch (err) {
    console.warn('Bannliste nicht geladen', err);
  }
  return banlist;
}

function renderBanlist() {
  if (!banlist) {
    els.banlistInfo.textContent = navigator.onLine ? _t('Bannliste wird geladen…') : _t('Keine Internetverbindung – Bannliste nicht verfügbar.');
    els.banlistGroups.replaceChildren();
    return;
  }
  const fmt = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' });
  const date = banlist.dbDate ? fmt.format(new Date(banlist.dbDate.replace(' ', 'T'))) : null;
  els.banlistInfo.textContent = _t('Offizielle TCG-Liste (gilt für Europa). {0} Karten', Object.keys(banlist.cards).length)
    + (date ? _t(' · Datenbank-Stand {0}', date) : '') + '.';

  const query = els.banlistSearch.value.trim().toLowerCase();
  els.banlistGroups.replaceChildren();
  Object.keys(BAN_LIMIT).forEach((status) => {
    const names = Object.values(banlist.cards)
      .filter((c) => c.status === status && (!query || c.name.toLowerCase().includes(query)))
      .map((c) => c.name)
      .sort((a, b) => a.localeCompare(b, 'de'));
    const group = el('details', null, { class: `ban-group ban-${status.toLowerCase()}` });
    if (query || status === 'Forbidden') group.open = true;
    group.append(el('summary', _t('{0} (max. {1}) – {2}', BAN_LABEL[status], BAN_LIMIT[status], names.length)));
    const list = el('ul');
    names.forEach((n) => list.append(el('li', n)));
    if (!names.length) list.append(el('li', _t('Keine Treffer.'), { class: 'empty' }));
    group.append(list);
    els.banlistGroups.append(group);
  });
}

/* Prüfung der Deck-Regeln */

function checkDeck(deck) {
  const warnings = [];
  const [minMain, maxMain] = DECK_LIMITS.main;
  const main = partCount(deck.main);
  const extra = partCount(deck.extra);
  const side = partCount(deck.side);
  if (main < minMain) warnings.push(_t('Main-Deck: {0} – mindestens {1} nötig.', pl(main, 'Karte', 'Karten'), minMain));
  if (main > maxMain) warnings.push(_t('Main-Deck: {0} Karten – höchstens {1} erlaubt.', main, maxMain));
  if (extra > DECK_LIMITS.extra[1]) warnings.push(_t('Extra-Deck: {0} Karten – höchstens 15 erlaubt.', extra));
  if (side > DECK_LIMITS.side[1]) warnings.push(_t('Side-Deck: {0} Karten – höchstens 15 erlaubt.', side));

  const totals = new Map();
  ['main', 'extra', 'side'].forEach((part) => deck[part].forEach((c) => {
    const t = totals.get(c.id) ?? { name: c.name, qty: 0 };
    t.qty += c.qty;
    totals.set(c.id, t);
  }));
  totals.forEach((t, id) => {
    const status = banStatus(id);
    const limit = BAN_LIMIT[status] ?? 3;
    if (t.qty > limit) {
      warnings.push(status
        ? _t('{0}: {1}× – {2}, erlaubt {3}.', t.name, t.qty, BAN_LABEL[status], limit)
        : _t('{0}: {1}× – höchstens 3 pro Karte.', t.name, t.qty));
    }
  });
  deck.main.filter((c) => c.extra).forEach((c) => warnings.push(_t('{0} gehört ins Extra-Deck.', c.name)));
  deck.extra.filter((c) => !c.extra).forEach((c) => warnings.push(_t('{0} gehört nicht ins Extra-Deck.', c.name)));
  return { warnings, main, extra, side, legal: warnings.length === 0 };
}

/* Abgleich mit der Sammlung */

// Zählt über alle Sammlungen – ohne Wunschliste und ohne Karten "zu verkaufen"
export function ownedCount(card, collection) {
  const name = normalizeName(card.name);
  return collection
    .filter((e) => e.collectionId !== WISHLIST && e.mark !== 'sell')
    .filter((e) => (e.cardId != null ? e.cardId === card.id : normalizeName(e.name) === name))
    .reduce((sum, e) => sum + e.quantity, 0);
}

export function missingCards(deck) {
  const collection = getCollection();
  const needed = new Map();
  ['main', 'extra', 'side'].forEach((part) => deck[part].forEach((c) => {
    const n = needed.get(c.id) ?? { ...c, qty: 0 };
    n.qty += c.qty;
    needed.set(c.id, n);
  }));
  return [...needed.values()]
    .map((c) => ({ ...c, owned: ownedCount(c, collection), missing: Math.max(0, c.qty - ownedCount(c, collection)) }))
    .filter((c) => c.missing > 0);
}

// Fehlende Karten eines Decks auf die Wunschliste (nur was dort noch nicht steht)
function addMissingToWishlist() {
  const deck = getDecks().find((d) => d.id === currentDeckId);
  if (!deck) return;
  const collection = getCollection();
  let added = 0;
  missingCards(deck).forEach((c) => {
    const card = { name: c.name, cardId: c.id };
    const wished = collection
      .filter((e) => e.collectionId === WISHLIST && sameCard(e, card))
      .reduce((sum, e) => sum + e.quantity, 0);
    const qty = c.missing - wished;
    if (qty <= 0) return;
    mergeInto(collection, sanitizeEntry({
      id: newId(), name: c.name, cardId: c.id, quantity: qty, price: c.price,
      language: els.language.value, condition: 'NM', collectionId: WISHLIST, note: _t('für Deck „{0}“', deck.name),
    }));
    added += qty;
  });
  saveCollection(collection);
  showToast(added ? _tn(added, '★ {0} Karte auf die Wunschliste gesetzt', '★ {0} Karten auf die Wunschliste gesetzt') : _t('Alles schon auf der Wunschliste.'));
  if (added) markNews('sammlung');
}

/* Ansichten */

export function showDeckView(view) {
  const banView = view === 'banlist';
  els.viewDecks.setAttribute('aria-pressed', String(!banView));
  els.viewBanlist.setAttribute('aria-pressed', String(banView));
  els.banlistView.hidden = !banView;
  els.deckListView.hidden = banView || Boolean(currentDeckId);
  els.deckEditor.hidden = banView || !currentDeckId;
  if (banView) {
    renderBanlist();
    loadBanlist().then(renderBanlist);
  }
}

export function renderDeckList() {
  const decks = getDecks().sort((a, b) => b.updated.localeCompare(a.updated));
  els.deckList.replaceChildren();
  if (!decks.length) {
    els.deckList.append(el('li', _t('Noch keine Decks. Lege eins an oder importiere eine .ydk-Datei.'), { class: 'empty' }));
    return;
  }
  decks.forEach((deck) => {
    const check = checkDeck(deck);
    const missing = missingCards(deck).reduce((sum, c) => sum + c.missing, 0);
    const button = el('button', null, { type: 'button', class: 'deck-item', 'data-deck': deck.id });
    button.append(
      el('strong', deck.name),
      el('small', _t('Main {0} · Extra {1} · Side {2}', check.main, check.extra, check.side)),
      el('span', check.legal ? _t('✓ regelkonform') : _tn(check.warnings.length, '{0} Hinweis', '{0} Hinweise'),
        { class: check.legal ? 'ok' : 'warn' }),
      el('small', missing ? _tn(missing, '{0} Karte fehlt dir noch', '{0} Karten fehlen dir noch') : _t('Alle Karten in deiner Sammlung')),
    );
    const li = el('li');
    li.append(button);
    els.deckList.append(li);
  });
}

function renderDeckPart(list, part, deck, collection) {
  const target = { main: els.deckMain, extra: els.deckExtra, side: els.deckSide }[part];
  target.replaceChildren();
  if (!list.length) {
    target.append(el('li', _t('Leer'), { class: 'empty' }));
    return;
  }
  [...list].sort((a, b) => a.name.localeCompare(b.name, 'de')).forEach((c) => {
    const li = el('li', null, { class: 'deck-card' });
    const info = el('div', null, { class: 'deck-card-info' });
    info.append(el('strong', c.name));
    const status = banStatus(c.id);
    const owned = ownedCount(c, collection);
    const meta = [c.type, _t('{0}× in Sammlung', owned)].filter(Boolean).join(' · ');
    info.append(el('small', meta));
    if (status) info.append(el('span', BAN_LABEL[status], { class: `ban-badge ban-${status.toLowerCase()}` }));

    const move = part === 'side' ? (c.extra ? 'extra' : 'main') : 'side';
    const actions = el('div', null, { class: 'deck-card-actions' });
    actions.append(
      el('button', '−', { type: 'button', 'data-act': 'dec', 'data-part': part, 'data-id': String(c.id), 'aria-label': `${c.name} entfernen` }),
      el('span', `${c.qty}×`, { class: 'qty' }),
      el('button', '+', { type: 'button', 'data-act': 'inc', 'data-part': part, 'data-id': String(c.id), 'aria-label': _t('{0} hinzufügen', c.name) }),
      el('button', `→ ${PART_NAMES[move]}`, { type: 'button', 'data-act': 'move', 'data-part': part, 'data-to': move, 'data-id': String(c.id) }),
    );
    if (part === 'main') {
      const on = deck.starters.includes(c.id);
      actions.prepend(el('button', on ? '★' : '☆', {
        type: 'button', class: `starter-toggle${on ? ' on' : ''}`, 'data-act': 'starter', 'data-part': part, 'data-id': String(c.id),
        'aria-pressed': String(on), 'aria-label': _t('{0} als Starter markieren', c.name), title: _t('Starter'),
      }));
    }
    li.append(info, actions);
    target.append(li);
  });
}

export function renderDeckEditor() {
  const deck = getDecks().find((d) => d.id === currentDeckId);
  if (!deck) {
    currentDeckId = null;
    showDeckView('decks');
    renderDeckList();
    return;
  }
  if (document.activeElement !== els.deckName) els.deckName.value = deck.name;
  const check = checkDeck(deck);
  els.countMain.textContent = check.main;
  els.countExtra.textContent = check.extra;
  els.countSide.textContent = check.side;
  els.deckStats.replaceChildren(
    el('span', check.legal ? _t('✓ Regelkonform (TCG)') : _t('Noch nicht regelkonform'), { class: check.legal ? 'ok' : 'warn' }),
    el('small', _t('Main {0}/40–60 · Extra {1}/15 · Side {2}/15', check.main, check.extra, check.side)),
  );
  els.deckWarnings.replaceChildren(...check.warnings.map((w) => el('li', w)));

  const collection = getCollection();
  renderDeckPart(deck.main, 'main', deck, collection);
  renderDeckPart(deck.extra, 'extra', deck, collection);
  renderDeckPart(deck.side, 'side', deck, collection);

  renderDeckOdds(deck);

  // Fehlende Karten mit geschätzten Kosten
  const missing = missingCards(deck);
  els.deckMissing.replaceChildren();
  if (!missing.length) {
    els.deckMissing.append(el('p', _t('Du besitzt alle Karten für dieses Deck.'), { class: 'ok' }));
  } else {
    const cost = missing.reduce((sum, c) => sum + (c.price ?? 0) * c.missing, 0);
    const unknown = missing.some((c) => c.price == null);
    const details = el('details');
    details.append(el('summary', _t('Dir fehlen {0} Karten · ca. {1}{2}', missing.reduce((s, c) => s + c.missing, 0), euro.format(cost), unknown ? '+' : '')));
    const list = el('ul');
    missing.sort((a, b) => a.name.localeCompare(b.name, 'de')).forEach((c) => {
      list.append(el('li', _t('{0}× {1} – {2} (hast {3})', c.missing, c.name, c.price != null ? euro.format(c.price * c.missing) : _t('Preis unbekannt'), c.owned)));
    });
    details.append(list, el('p', _t('Cardmarket-Durchschnittspreise beim Hinzufügen; tatsächliche Preise je nach Ausgabe und Zustand.'), { class: 'hint' }));
    els.deckMissing.append(details);
  }
}

/* ---------- Starthand-Rechner ----------
   Hypergeometrische Verteilung: Wie wahrscheinlich ziehst du bestimmte Karten
   in deiner Starthand (5 Karten als Erster, 6 als Zweiter)? */

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  const m = Math.min(k, n - k); // C(n, k) = C(n, n − k)
  let r = 1;
  for (let i = 1; i <= m; i++) r = (r * (n - m + i)) / i;
  return r;
}

// P(genau k Treffer) bei N Karten im Deck, K Treffern im Deck, n gezogenen Karten
const hyper = (N, K, n, k) => (choose(K, k) * choose(N - K, n - k)) / choose(N, n);

// P(mindestens k Treffer)
function atLeast(N, K, n, k) {
  let p = 0;
  for (let i = k; i <= Math.min(K, n); i++) p += hyper(N, K, n, i);
  return Math.min(1, Math.max(0, p));
}

const pct = (p) => `${(p * 100).toFixed(p > 0.995 && p < 1 ? 1 : 0)} %`;

function oddsBar(label, p, cls = '') {
  const row = el('div', null, { class: `odds-row ${cls}` });
  const bar = el('div', null, { class: 'odds-bar' });
  const fill = el('span');
  fill.style.transform = `scaleX(${p.toFixed(4)})`;
  bar.append(fill);
  row.append(el('span', label, { class: 'odds-label' }), bar, el('strong', pct(p)));
  return row;
}

function renderDeckOdds(deck) {
  const box = els.deckOdds;
  if (!box) return;
  const N = partCount(deck.main);
  const n = deck.going === 'second' ? 6 : 5;
  box.replaceChildren();
  if (N < n) {
    box.append(el('p', _t('Füge mindestens 6 Karten ins Main-Deck ein, dann rechnet die App deine Starthand aus.'), { class: 'hint' }));
    return;
  }
  const seg = el('div', null, { class: 'segmented odds-switch', role: 'group', 'aria-label': _t('Reihenfolge') });
  [['first', _t('Ich beginne (5)')], ['second', _t('Als Zweiter (6)')]].forEach(([id, label]) => {
    seg.append(el('button', label, { type: 'button', 'data-going': id, 'aria-pressed': String(deck.going === id) }));
  });
  box.append(seg);

  const starters = deck.main.filter((c) => deck.starters.includes(c.id));
  const K = partCount(starters);
  if (K) {
    const brick = hyper(N, K, n, 0);
    const group = el('div', null, { class: 'odds-group' });
    group.append(
      el('h4', _t('Starter: {0} von {1}', pl(K, 'Karte', 'Karten'), N)),
      oddsBar(_t('mind. 1 Starter'), 1 - brick, 'good'),
      oddsBar(_t('mind. 2 Starter'), atLeast(N, K, n, 2)),
      oddsBar(_t('kein Starter'), brick, 'bad'),
    );
    const tip = 1 - brick >= 0.85 ? _t('Sehr konstant.')
      : 1 - brick >= 0.7 ? _t('Solide – mehr Starter machen das Deck noch konstanter.')
        : _t('Recht oft ohne Starter – mehr Starter oder Suchkarten helfen.');
    group.append(el('p', tip, { class: 'hint' }));
    box.append(group);
  } else {
    box.append(el('p', _t('Tipp: Markiere im Main-Deck deine Starter mit ☆ – dann siehst du, wie oft du mit einem Starter beginnst.'), { class: 'hint' }));
  }

  const single = el('div', null, { class: 'odds-group' });
  single.append(el('h4', _t('Einzelne Karten (mind. 1 auf der Hand)')));
  [...deck.main]
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'de'))
    .slice(0, 12)
    .forEach((c) => single.append(oddsBar(`${c.qty}× ${c.name}`, atLeast(N, c.qty, n, 1))));
  if (deck.main.length > 12) single.append(el('p', _t('Für die übrigen {0} Karten gilt je nach Anzahl: 1 Kopie {1}, 2 Kopien {2}, 3 Kopien {3}.', deck.main.length - 12, pct(atLeast(N, 1, n, 1)), pct(atLeast(N, 2, n, 1)), pct(atLeast(N, 3, n, 1))), { class: 'hint' }));
  box.append(single);
}

export function openDeck(id) {
  currentDeckId = id;
  els.deckSearchResults.replaceChildren();
  els.deckSearch.value = '';
  showDeckView('decks');
  renderDeckEditor();
  window.scrollTo(0, 0);
}

function closeDeck() {
  currentDeckId = null;
  showDeckView('decks');
  renderDeckList();
}

export function createDeck(name = _t('Neues Deck')) {
  const deck = sanitizeDeck({ id: newId(), name, main: [], extra: [], side: [] });
  saveDecks([deck, ...getDecks()]);
  return deck;
}

// Karte einem Deck hinzufügen; Extra-Deck-Monster landen automatisch im Extra-Deck
function addCardToDeck(deckId, card, part = null) {
  const item = card.qty ? card : { ...card, qty: 1 };
  let message = '';
  updateDeck(deckId, (deck) => {
    const target = part ?? (item.extra ? 'extra' : 'main');
    const existing = deck[target].find((c) => c.id === item.id);
    const total = ['main', 'extra', 'side'].reduce((s, p) => s + (deck[p].find((c) => c.id === item.id)?.qty ?? 0), 0);
    const limit = BAN_LIMIT[banStatus(item.id)] ?? 3;
    if (total >= 3) {
      message = _t('{0}: schon 3× im Deck.', item.name);
      return;
    }
    if (existing) existing.qty += 1;
    else deck[target].push({ ...item, qty: 1 });
    message = _t('{0} → {1}-Deck', item.name, PART_NAMES[target])
      + (total + 1 > limit ? _t(' ({0}: max. {1})', BAN_LABEL[banStatus(item.id)], limit) : '');
  });
  return message;
}

function changeDeckCard(part, id, action, to) {
  updateDeck(currentDeckId, (deck) => {
    const card = deck[part].find((c) => c.id === id);
    if (!card) return;
    if (action === 'inc') {
      const total = ['main', 'extra', 'side'].reduce((s, p) => s + (deck[p].find((c) => c.id === id)?.qty ?? 0), 0);
      if (total < 3) card.qty += 1;
      else showToast(_t('{0}: höchstens 3 pro Deck.', card.name));
    } else if (action === 'dec') {
      card.qty -= 1;
      if (card.qty < 1) deck[part] = deck[part].filter((c) => c.id !== id);
    } else if (action === 'starter') {
      deck.starters = deck.starters.includes(id) ? deck.starters.filter((x) => x !== id) : [...deck.starters, id];
    } else if (action === 'move') {
      card.qty -= 1;
      if (card.qty < 1) deck[part] = deck[part].filter((c) => c.id !== id);
      const dest = deck[to].find((c) => c.id === id);
      if (dest) dest.qty += 1;
      else deck[to].push({ ...card, qty: 1 });
    }
  });
  renderDeckEditor();
}

async function searchDeckCards(event) {
  event.preventDefault();
  const query = els.deckSearch.value.trim();
  if (query.length < 2) return;
  els.deckSearchResults.replaceChildren(el('li', _t('Suche…'), { class: 'empty' }));
  try {
    const lang = els.language.value;
    let cards = await fetchCards(query, lang);
    if (!cards.length && API_LANG[lang]) cards = await fetchCards(query, 'EN');
    cards = rankCards(cards, query, null).slice(0, 15);
    els.deckSearchResults.replaceChildren();
    if (!cards.length) {
      els.deckSearchResults.append(el('li', _t('Keine Karte zu „{0}“ gefunden.', query), { class: 'empty' }));
      return;
    }
    cards.forEach((card) => {
      const item = deckCardFromApi(card);
      const li = el('li', null, { class: 'deck-result' });
      const info = el('div', null, { class: 'deck-card-info' });
      info.append(el('strong', card.name), el('small', cardMeta(card)));
      const status = banStatus(card.id);
      if (status) info.append(el('span', BAN_LABEL[status], { class: `ban-badge ban-${status.toLowerCase()}` }));
      const actions = el('div', null, { class: 'deck-card-actions' });
      const mainPart = item.extra ? 'extra' : 'main';
      [[mainPart, `+ ${PART_NAMES[mainPart]}`], ['side', _t('+ Side')]].forEach(([part, label]) => {
        const button = el('button', label, { type: 'button' });
        button.addEventListener('click', () => {
          showToast(addCardToDeck(currentDeckId, item, part));
          renderDeckEditor();
        });
        actions.append(button);
      });
      li.append(info, actions);
      els.deckSearchResults.append(li);
    });
  } catch (err) {
    els.deckSearchResults.replaceChildren(el('li', _t('Suche fehlgeschlagen: {0}', err.message), { class: 'empty' }));
  }
}

/* .ydk – das übliche Deck-Format (Kartennummern, eine pro Zeile) */

function exportYdk() {
  const deck = getDecks().find((d) => d.id === currentDeckId);
  if (!deck) return;
  const ids = (list) => list.flatMap((c) => Array(c.qty).fill(c.id));
  const text = ['#created by YGO Scanner', '#main', ...ids(deck.main), '#extra', ...ids(deck.extra), '!side', ...ids(deck.side), ''].join('\n');
  const file = `${deck.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'deck'}.ydk`;
  downloadFile(file, text, 'text/plain');
}

// Karten-Daten in kleinen Gruppen laden (API-Limit 20 Anfragen/Sekunde)
async function cardsByIdsThrottled(ids, lang, onProgress) {
  const result = new Map();
  for (let i = 0; i < ids.length; i += 8) {
    const chunk = ids.slice(i, i + 8);
    const cards = await cardsByIds(chunk, lang);
    cards.forEach((c) => result.set(c.id, c));
    onProgress?.(Math.min(ids.length, i + 8), ids.length);
    if (i + 8 < ids.length) await sleep(600);
  }
  return result;
}

async function importYdk(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 200 * 1024) throw new Error(_t('Datei ist zu groß.'));
    await importYdkText(await file.text(), file.name.replace(/\.ydk$/i, ''));
  } catch (err) {
    els.deckListStatus.textContent = _t('Import fehlgeschlagen: {0}', err.message);
  }
}

// .ydk-Text als neues Deck anlegen (Datei-Import und QR-Code)
export async function importYdkText(text, name) {
  {
    const parts = { main: [], extra: [], side: [] };
    let part = 'main';
    text.split(/\r?\n/).forEach((raw) => {
      const line = raw.trim();
      if (/^#main/i.test(line)) part = 'main';
      else if (/^#extra/i.test(line)) part = 'extra';
      else if (/^!side/i.test(line)) part = 'side';
      else if (/^\d{1,10}$/.test(line)) parts[part].push(Number(line));
    });
    const all = [...new Set([...parts.main, ...parts.extra, ...parts.side])];
    if (!all.length) throw new Error(_t('Keine Karten in der Datei gefunden.'));

    const cards = await cardsByIdsThrottled(all, els.language.value, (done, total) => {
      els.deckListStatus.textContent = _t('Lade Karten… {0}/{1}', done, total);
    });
    const build = (ids) => {
      const map = new Map();
      ids.forEach((id) => {
        const card = cards.get(id);
        const item = map.get(id) ?? (card ? deckCardFromApi(card) : { id, name: _t('Unbekannte Karte {0}', id), type: '', extra: false, price: null });
        item.qty = (item.qty ?? 0) + 1;
        map.set(id, item);
      });
      return [...map.values()].map(sanitizeDeckCard).filter(Boolean);
    };
    const deck = sanitizeDeck({
      id: newId(),
      name: String(name ?? '').slice(0, 60) || _t('Importiertes Deck'),
      main: build(parts.main),
      extra: build(parts.extra),
      side: build(parts.side),
    });
    saveDecks([deck, ...getDecks()]);
    const unknown = all.filter((id) => !cards.has(id)).length;
    els.deckListStatus.textContent = _t('„{0}“ importiert{1}.', deck.name, unknown ? _t(' – {0} Karte(n) unbekannt', unknown) : '');
    renderDeckList();
    return deck;
  }
}

/* Aus der Preissuche heraus einem Deck hinzufügen */

function openDeckPicker() {
  if (!session.lastCard) return;
  const item = deckCardFromApi(session.lastCard);
  els.deckPickCard.textContent = item.name;
  els.deckPickList.replaceChildren();
  const decks = getDecks().sort((a, b) => b.updated.localeCompare(a.updated));
  if (!decks.length) els.deckPickList.append(el('li', _t('Noch keine Decks – lege unten eins an.'), { class: 'empty' }));
  decks.forEach((deck) => {
    const button = el('button', _t('{0} (Main {1})', deck.name, partCount(deck.main)), { type: 'button' });
    button.addEventListener('click', () => {
      showToast(addCardToDeck(deck.id, item));
      els.deckPickDialog.close();
      markNews('decks');
    });
    const li = el('li');
    li.append(button);
    els.deckPickList.append(li);
  });
  els.deckPickNew.onclick = () => {
    const deck = createDeck();
    showToast(addCardToDeck(deck.id, item));
    els.deckPickDialog.close();
    markNews('decks');
  };
  els.deckPickDialog.showModal();
}

export function initDecks() {
  // Besitz-Anzeige im Deck folgt der Sammlung
  Events.on('collection:changed', () => {
    if (currentDeckId) renderDeckEditor();
    else renderDeckList();
  });
  els.viewDecks.addEventListener('click', () => showDeckView('decks'));
  els.viewBanlist.addEventListener('click', () => showDeckView('banlist'));
  els.newDeck.addEventListener('click', () => openDeck(createDeck().id));
  els.importYdk.addEventListener('change', importYdk);
  els.deckList.addEventListener('click', (event) => {
    const item = event.target.closest('[data-deck]');
    if (item) openDeck(item.dataset.deck);
  });
  els.deckBack.addEventListener('click', closeDeck);
  els.deckName.addEventListener('change', () => {
    updateDeck(currentDeckId, (deck) => { deck.name = els.deckName.value.trim().slice(0, 60) || _t('Deck'); });
  });
  els.deckSearchForm.addEventListener('submit', searchDeckCards);
  [els.deckMain, els.deckExtra, els.deckSide].forEach((list) => list.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    if (button) changeDeckCard(button.dataset.part, Number(button.dataset.id), button.dataset.act, button.dataset.to);
  }));
  els.deckOdds.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-going]');
    if (!button) return;
    updateDeck(currentDeckId, (deck) => { deck.going = button.dataset.going; });
    renderDeckEditor();
  });
  els.exportYdk.addEventListener('click', exportYdk);
  els.missingToWishlist.addEventListener('click', addMissingToWishlist);
  els.deleteDeck.addEventListener('click', () => {
    const deck = getDecks().find((d) => d.id === currentDeckId);
    if (!deck || !window.confirm(_t('Deck „{0}“ löschen?', deck.name))) return;
    takeSnapshot('vor Löschen eines Decks');
    saveDecks(getDecks().filter((d) => d.id !== deck.id));
    closeDeck();
  });
  els.banlistSearch.addEventListener('input', renderBanlist);
  els.addToDeck.addEventListener('click', openDeckPicker);
  els.deckPickCancel.addEventListener('click', () => els.deckPickDialog.close());
  els.deckPickDialog.addEventListener('click', (event) => {
    if (event.target === els.deckPickDialog) els.deckPickDialog.close();
  });

  // Bannliste im Hintergrund laden (für Hinweise in Decks und Suche)
  loadBanlist().then(() => {
    if (currentDeckId) renderDeckEditor();
    else renderDeckList();
  });
  renderDeckList();
  showDeckView('decks');
}
