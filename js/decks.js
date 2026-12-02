'use strict';

/* =========================================================
   YGO Scanner – js/decks.js
   Decks & Bannliste
   Alle Dateien teilen sich einen gemeinsamen Bereich und werden
   in fester Reihenfolge geladen (siehe index.html).
   ========================================================= */

/* ---------- Decks & Bannliste ---------- */

const DECK_LIMITS = { main: [40, 60], extra: [0, 15], side: [0, 15] };
const BAN_LIMIT = { Forbidden: 0, Limited: 1, 'Semi-Limited': 2 };
const BAN_LABEL = { Forbidden: 'Verboten', Limited: 'Limitiert', 'Semi-Limited': 'Semi-limitiert' };
const EXTRA_FRAMES = ['fusion', 'synchro', 'xyz', 'link', 'fusion_pendulum', 'synchro_pendulum', 'xyz_pendulum'];
const PART_NAMES = { main: 'Main', extra: 'Extra', side: 'Side' };

let currentDeckId = null;
let banlist = null; // { updated, dbDate, cards: { id: { name, status } } }

const isExtraCard = (card) => EXTRA_FRAMES.includes(card.frameType)
  || /fusion|synchro|xyz|link/i.test(card.type ?? '');

// Nur das Nötigste einer Karte im Deck speichern
function deckCardFromApi(card) {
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
    name: String(raw.name ?? `Karte ${raw.id}`).slice(0, 120),
    type: String(raw.type ?? '').slice(0, 60),
    extra: Boolean(raw.extra),
    price: toPrice(raw.price),
    qty: clamp(Number.parseInt(raw.qty, 10) || 1, 1, 3),
  };
}

function sanitizeDeck(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const part = (list) => (Array.isArray(list) ? list.map(sanitizeDeckCard).filter(Boolean) : []);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : newId(),
    name: String(raw.name ?? 'Deck').trim().slice(0, 60) || 'Deck',
    main: part(raw.main),
    extra: part(raw.extra),
    side: part(raw.side),
    starters: Array.isArray(raw.starters) ? [...new Set(raw.starters.filter(Number.isInteger))].slice(0, 60) : [],
    going: raw.going === 'second' ? 'second' : 'first',
    updated: typeof raw.updated === 'string' ? raw.updated : new Date().toISOString(),
  };
}

function getDecks() {
  const data = load(CONFIG.storage.decks, []);
  if (!Array.isArray(data)) return [];
  const list = data.map(sanitizeDeck).filter(Boolean);
  if (data.some((d) => d && (typeof d.id !== 'string' || !d.id || typeof d.updated !== 'string'))) save(CONFIG.storage.decks, list);
  return list;
}

function saveDecks(decks) {
  save(CONFIG.storage.decks, decks);
}

function updateDeck(id, change) {
  const decks = getDecks();
  const deck = decks.find((d) => d.id === id);
  if (!deck) return null;
  change(deck);
  deck.updated = new Date().toISOString();
  saveDecks(decks);
  return deck;
}

const partCount = (list) => list.reduce((sum, c) => sum + c.qty, 0);

function banStatus(id) {
  return banlist?.cards?.[id]?.status ?? null;
}

/* Bannliste laden (einmal am Tag aktualisieren) */

async function loadBanlist(force = false) {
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
  } catch (err) {
    console.warn('Bannliste nicht geladen', err);
  }
  return banlist;
}

function renderBanlist() {
  if (!banlist) {
    els.banlistInfo.textContent = navigator.onLine ? 'Bannliste wird geladen…' : 'Keine Internetverbindung – Bannliste nicht verfügbar.';
    els.banlistGroups.replaceChildren();
    return;
  }
  const fmt = new Intl.DateTimeFormat('de-LU', { dateStyle: 'medium' });
  const date = banlist.dbDate ? fmt.format(new Date(banlist.dbDate.replace(' ', 'T'))) : null;
  els.banlistInfo.textContent = `Offizielle TCG-Liste (gilt für Europa). ${Object.keys(banlist.cards).length} Karten`
    + (date ? ` · Datenbank-Stand ${date}` : '') + '.';

  const query = els.banlistSearch.value.trim().toLowerCase();
  els.banlistGroups.replaceChildren();
  Object.keys(BAN_LIMIT).forEach((status) => {
    const names = Object.values(banlist.cards)
      .filter((c) => c.status === status && (!query || c.name.toLowerCase().includes(query)))
      .map((c) => c.name)
      .sort((a, b) => a.localeCompare(b, 'de'));
    const group = el('details', null, { class: `ban-group ban-${status.toLowerCase()}` });
    if (query || status === 'Forbidden') group.open = true;
    group.append(el('summary', `${BAN_LABEL[status]} (max. ${BAN_LIMIT[status]}) – ${names.length}`));
    const list = el('ul');
    names.forEach((n) => list.append(el('li', n)));
    if (!names.length) list.append(el('li', 'Keine Treffer.', { class: 'empty' }));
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
  if (main < minMain) warnings.push(`Main-Deck: ${pl(main, 'Karte', 'Karten')} – mindestens ${minMain} nötig.`);
  if (main > maxMain) warnings.push(`Main-Deck: ${main} Karten – höchstens ${maxMain} erlaubt.`);
  if (extra > DECK_LIMITS.extra[1]) warnings.push(`Extra-Deck: ${extra} Karten – höchstens 15 erlaubt.`);
  if (side > DECK_LIMITS.side[1]) warnings.push(`Side-Deck: ${side} Karten – höchstens 15 erlaubt.`);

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
        ? `${t.name}: ${t.qty}× – ${BAN_LABEL[status]}, erlaubt ${limit}.`
        : `${t.name}: ${t.qty}× – höchstens 3 pro Karte.`);
    }
  });
  deck.main.filter((c) => c.extra).forEach((c) => warnings.push(`${c.name} gehört ins Extra-Deck.`));
  deck.extra.filter((c) => !c.extra).forEach((c) => warnings.push(`${c.name} gehört nicht ins Extra-Deck.`));
  return { warnings, main, extra, side, legal: warnings.length === 0 };
}

/* Abgleich mit der Sammlung */

// Zählt über alle Sammlungen – ohne Wunschliste und ohne Karten "zu verkaufen"
function ownedCount(card, collection) {
  const name = normalizeName(card.name);
  return collection
    .filter((e) => e.collectionId !== WISHLIST && e.mark !== 'sell')
    .filter((e) => (e.cardId != null ? e.cardId === card.id : normalizeName(e.name) === name))
    .reduce((sum, e) => sum + e.quantity, 0);
}

function missingCards(deck) {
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
      language: els.language.value, condition: 'NM', collectionId: WISHLIST, note: `für Deck „${deck.name}“`,
    }));
    added += qty;
  });
  saveCollection(collection);
  showToast(added ? `★ ${added} Karte${added === 1 ? '' : 'n'} auf die Wunschliste gesetzt` : 'Alles schon auf der Wunschliste.');
  if (added) markNews('sammlung');
}

/* Ansichten */

function showDeckView(view) {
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

function renderDeckList() {
  const decks = getDecks().sort((a, b) => b.updated.localeCompare(a.updated));
  els.deckList.replaceChildren();
  if (!decks.length) {
    els.deckList.append(el('li', 'Noch keine Decks. Lege eins an oder importiere eine .ydk-Datei.', { class: 'empty' }));
    return;
  }
  decks.forEach((deck) => {
    const check = checkDeck(deck);
    const missing = missingCards(deck).reduce((sum, c) => sum + c.missing, 0);
    const button = el('button', null, { type: 'button', class: 'deck-item', 'data-deck': deck.id });
    button.append(
      el('strong', deck.name),
      el('small', `Main ${check.main} · Extra ${check.extra} · Side ${check.side}`),
      el('span', check.legal ? '✓ regelkonform' : `⚠ ${check.warnings.length} Hinweis${check.warnings.length === 1 ? '' : 'e'}`,
        { class: check.legal ? 'ok' : 'warn' }),
      el('small', missing ? `${missing} Karte${missing === 1 ? '' : 'n'} fehlen dir noch` : 'Alle Karten in deiner Sammlung'),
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
    target.append(el('li', 'Leer', { class: 'empty' }));
    return;
  }
  [...list].sort((a, b) => a.name.localeCompare(b.name, 'de')).forEach((c) => {
    const li = el('li', null, { class: 'deck-card' });
    const info = el('div', null, { class: 'deck-card-info' });
    info.append(el('strong', c.name));
    const status = banStatus(c.id);
    const owned = ownedCount(c, collection);
    const meta = [c.type, `${owned}× in Sammlung`].filter(Boolean).join(' · ');
    info.append(el('small', meta));
    if (status) info.append(el('span', BAN_LABEL[status], { class: `ban-badge ban-${status.toLowerCase()}` }));

    const move = part === 'side' ? (c.extra ? 'extra' : 'main') : 'side';
    const actions = el('div', null, { class: 'deck-card-actions' });
    actions.append(
      el('button', '−', { type: 'button', 'data-act': 'dec', 'data-part': part, 'data-id': String(c.id), 'aria-label': `${c.name} entfernen` }),
      el('span', `${c.qty}×`, { class: 'qty' }),
      el('button', '+', { type: 'button', 'data-act': 'inc', 'data-part': part, 'data-id': String(c.id), 'aria-label': `${c.name} hinzufügen` }),
      el('button', `→ ${PART_NAMES[move]}`, { type: 'button', 'data-act': 'move', 'data-part': part, 'data-to': move, 'data-id': String(c.id) }),
    );
    if (part === 'main') {
      const on = deck.starters.includes(c.id);
      actions.prepend(el('button', on ? '★' : '☆', {
        type: 'button', class: `starter-toggle${on ? ' on' : ''}`, 'data-act': 'starter', 'data-part': part, 'data-id': String(c.id),
        'aria-pressed': String(on), 'aria-label': `${c.name} als Starter markieren`, title: 'Starter',
      }));
    }
    li.append(info, actions);
    target.append(li);
  });
}

function renderDeckEditor() {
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
    el('span', check.legal ? '✓ Regelkonform (TCG)' : '⚠ Noch nicht regelkonform', { class: check.legal ? 'ok' : 'warn' }),
    el('small', `Main ${check.main}/40–60 · Extra ${check.extra}/15 · Side ${check.side}/15`),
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
    els.deckMissing.append(el('p', 'Du besitzt alle Karten für dieses Deck. 🎉', { class: 'ok' }));
  } else {
    const cost = missing.reduce((sum, c) => sum + (c.price ?? 0) * c.missing, 0);
    const unknown = missing.some((c) => c.price == null);
    const details = el('details');
    details.append(el('summary', `Dir fehlen ${missing.reduce((s, c) => s + c.missing, 0)} Karten · ca. ${euro.format(cost)}${unknown ? '+' : ''}`));
    const list = el('ul');
    missing.sort((a, b) => a.name.localeCompare(b.name, 'de')).forEach((c) => {
      list.append(el('li', `${c.missing}× ${c.name} – ${c.price != null ? euro.format(c.price * c.missing) : 'Preis unbekannt'} (hast ${c.owned})`));
    });
    details.append(list, el('p', 'Cardmarket-Durchschnittspreise beim Hinzufügen; tatsächliche Preise je nach Ausgabe und Zustand.', { class: 'hint' }));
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
    box.append(el('p', 'Füge mindestens 6 Karten ins Main-Deck ein, dann rechnet die App deine Starthand aus.', { class: 'hint' }));
    return;
  }
  const seg = el('div', null, { class: 'segmented odds-switch', role: 'group', 'aria-label': 'Reihenfolge' });
  [['first', 'Ich beginne (5)'], ['second', 'Als Zweiter (6)']].forEach(([id, label]) => {
    seg.append(el('button', label, { type: 'button', 'data-going': id, 'aria-pressed': String(deck.going === id) }));
  });
  box.append(seg);

  const starters = deck.main.filter((c) => deck.starters.includes(c.id));
  const K = partCount(starters);
  if (K) {
    const brick = hyper(N, K, n, 0);
    const group = el('div', null, { class: 'odds-group' });
    group.append(
      el('h4', `Starter: ${pl(K, 'Karte', 'Karten')} von ${N}`),
      oddsBar('mind. 1 Starter', 1 - brick, 'good'),
      oddsBar('mind. 2 Starter', atLeast(N, K, n, 2)),
      oddsBar('kein Starter', brick, 'bad'),
    );
    const tip = 1 - brick >= 0.85 ? 'Sehr konstant. 💪'
      : 1 - brick >= 0.7 ? 'Solide – mehr Starter machen das Deck noch konstanter.'
        : 'Recht oft ohne Starter – mehr Starter oder Suchkarten helfen.';
    group.append(el('p', tip, { class: 'hint' }));
    box.append(group);
  } else {
    box.append(el('p', 'Tipp: Markiere im Main-Deck deine Starter mit ☆ – dann siehst du, wie oft du mit einem Starter beginnst.', { class: 'hint' }));
  }

  const single = el('div', null, { class: 'odds-group' });
  single.append(el('h4', 'Einzelne Karten (mind. 1 auf der Hand)'));
  [...deck.main]
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'de'))
    .slice(0, 12)
    .forEach((c) => single.append(oddsBar(`${c.qty}× ${c.name}`, atLeast(N, c.qty, n, 1))));
  if (deck.main.length > 12) single.append(el('p', `Für die übrigen ${deck.main.length - 12} Karten gilt je nach Anzahl: 1 Kopie ${pct(atLeast(N, 1, n, 1))}, 2 Kopien ${pct(atLeast(N, 2, n, 1))}, 3 Kopien ${pct(atLeast(N, 3, n, 1))}.`, { class: 'hint' }));
  box.append(single);
}

function openDeck(id) {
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

function createDeck(name = 'Neues Deck') {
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
      message = `${item.name}: schon 3× im Deck.`;
      return;
    }
    if (existing) existing.qty += 1;
    else deck[target].push({ ...item, qty: 1 });
    message = `${item.name} → ${PART_NAMES[target]}-Deck`
      + (total + 1 > limit ? ` (⚠ ${BAN_LABEL[banStatus(item.id)]}: max. ${limit})` : '');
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
      else showToast(`${card.name}: höchstens 3 pro Deck.`);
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
  els.deckSearchResults.replaceChildren(el('li', 'Suche…', { class: 'empty' }));
  try {
    const lang = els.language.value;
    let cards = await fetchCards(query, lang);
    if (!cards.length && API_LANG[lang]) cards = await fetchCards(query, 'EN');
    cards = rankCards(cards, query, null).slice(0, 15);
    els.deckSearchResults.replaceChildren();
    if (!cards.length) {
      els.deckSearchResults.append(el('li', `Keine Karte zu „${query}“ gefunden.`, { class: 'empty' }));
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
      [[mainPart, `+ ${PART_NAMES[mainPart]}`], ['side', '+ Side']].forEach(([part, label]) => {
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
    els.deckSearchResults.replaceChildren(el('li', `Suche fehlgeschlagen: ${err.message}`, { class: 'empty' }));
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
    if (file.size > 200 * 1024) throw new Error('Datei ist zu groß.');
    await importYdkText(await file.text(), file.name.replace(/\.ydk$/i, ''));
  } catch (err) {
    els.deckListStatus.textContent = `Import fehlgeschlagen: ${err.message}`;
  }
}

// .ydk-Text als neues Deck anlegen (Datei-Import und QR-Code)
async function importYdkText(text, name) {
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
    if (!all.length) throw new Error('Keine Karten in der Datei gefunden.');

    const cards = await cardsByIdsThrottled(all, els.language.value, (done, total) => {
      els.deckListStatus.textContent = `Lade Karten… ${done}/${total}`;
    });
    const build = (ids) => {
      const map = new Map();
      ids.forEach((id) => {
        const card = cards.get(id);
        const item = map.get(id) ?? (card ? deckCardFromApi(card) : { id, name: `Unbekannte Karte ${id}`, type: '', extra: false, price: null });
        item.qty = (item.qty ?? 0) + 1;
        map.set(id, item);
      });
      return [...map.values()].map(sanitizeDeckCard).filter(Boolean);
    };
    const deck = sanitizeDeck({
      id: newId(),
      name: String(name ?? '').slice(0, 60) || 'Importiertes Deck',
      main: build(parts.main),
      extra: build(parts.extra),
      side: build(parts.side),
    });
    saveDecks([deck, ...getDecks()]);
    const unknown = all.filter((id) => !cards.has(id)).length;
    els.deckListStatus.textContent = `„${deck.name}“ importiert${unknown ? ` – ${unknown} Karte(n) unbekannt` : ''}.`;
    renderDeckList();
    return deck;
  }
}

/* Aus der Preissuche heraus einem Deck hinzufügen */

function openDeckPicker() {
  if (!lastCard) return;
  const item = deckCardFromApi(lastCard);
  els.deckPickCard.textContent = item.name;
  els.deckPickList.replaceChildren();
  const decks = getDecks().sort((a, b) => b.updated.localeCompare(a.updated));
  if (!decks.length) els.deckPickList.append(el('li', 'Noch keine Decks – lege unten eins an.', { class: 'empty' }));
  decks.forEach((deck) => {
    const button = el('button', `${deck.name} (Main ${partCount(deck.main)})`, { type: 'button' });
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

function initDecks() {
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
    updateDeck(currentDeckId, (deck) => { deck.name = els.deckName.value.trim().slice(0, 60) || 'Deck'; });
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
    if (!deck || !window.confirm(`Deck „${deck.name}“ löschen?`)) return;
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
