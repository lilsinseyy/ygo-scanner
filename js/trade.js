import { _t } from './i18n.js';
import {
  API_LANG, asArray, clamp, EDITIONS, el, els, errorText, euro, LANG_NAMES, newId, priceText,
  session, targetClosest, toPrice,
} from './core.js';
import {
  defaultTarget, getCollection, MAIN_COLLECTION, mergeInto, newEntry, removeFromWishlist, sameCard,
  saveCollection, WISHLIST,
} from './collection.js';
import { takeSnapshot } from './backup.js';
import { PhotoDB } from './photos.js';
import { markNews } from './nav.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { fetchCards } from './cardapi.js';
import { showToast } from './toast.js';

const TRADE_KEY = 'ygo.trade';

/** @typedef {'give' | 'get'} TradeSide */

export function getTrade() {
  const data = load(TRADE_KEY, null);
  /** @param {unknown} list */
  const clean = (list) => asArray(list).filter((i) => i && typeof i.name === 'string').map((i) => ({
    uid: typeof i.uid === 'string' ? i.uid : newId(),
    name: i.name.slice(0, 120),
    cardId: Number.isInteger(i.cardId) ? i.cardId : null,
    /** @type {string | null} */
    entryId: typeof i.entryId === 'string' ? i.entryId : null,
    code: String(i.code ?? '').slice(0, 20),
    rarity: String(i.rarity ?? '').slice(0, 60),
    language: LANG_NAMES[i.language] ? i.language : 'EN',
    edition: EDITIONS[i.edition] ? i.edition : 'unlimited',
    price: toPrice(i.price),
    qty: clamp(Number.parseInt(i.qty, 10) || 1, 1, 99),
    /** @type {number} */
    maxQty: Number.isInteger(i.maxQty) ? i.maxQty : 99,
  }));
  return { give: clean(data?.give), get: clean(data?.get) };
}

/** @typedef {ReturnType<typeof getTrade>} Trade */
/** @typedef {Trade['give'][number]} TradeItem */

/** @returns {TradeItem} */
const newTradeItem = () => ({
  uid: newId(), name: '', cardId: null, entryId: null, code: '', rarity: '', language: 'EN', edition: 'unlimited',
  price: null, qty: 1, maxQty: 99,
});

/** @param {Trade} trade */
const saveTrade = (trade) => save(TRADE_KEY, trade);
/** @param {TradeItem[]} list */
const sideTotal = (list) => list.reduce((sum, i) => sum + (i.price ?? 0) * i.qty, 0);

// Wert beider Seiten: diff > 0 heißt, du bekommst mehr. Fair bis 10 % Unterschied, bedenklich ab 25 %.
/** @param {Trade} trade */
export function tradeBalance(trade) {
  const give = sideTotal(trade.give);
  const get = sideTotal(trade.get);
  const diff = get - give;
  const base = Math.max(give, get);
  const pct = base ? (Math.abs(diff) / base) * 100 : 0;
  const empty = !trade.give.length && !trade.get.length;
  return { give, get, diff, pct, level: empty ? 'none' : pct <= 10 ? 'good' : pct <= 25 ? 'warn' : 'bad' };
}

/** @param {TradeSide} side @param {Partial<TradeItem> & { name: string }} item */
export function addTradeItem(side, item) {
  const trade = getTrade();
  const same = trade[side].find((i) => (item.entryId ? i.entryId === item.entryId : !i.entryId && sameCard(i, item) && i.code === (item.code ?? '')));
  if (same) same.qty = Math.min(same.maxQty, same.qty + 1);
  else trade[side].push({ ...newTradeItem(), ...item });
  saveTrade(trade);
  renderTrade();
}

/** @param {TradeSide} side @param {HTMLElement} listEl @param {HTMLElement} totalEl */
function renderTradeSide(side, listEl, totalEl) {
  const trade = getTrade();
  listEl.replaceChildren();
  if (!trade[side].length) listEl.append(el('li', side === 'give' ? _t('Noch nichts – füge Karten aus deiner Sammlung hinzu.') : _t('Noch nichts – suche oder scanne die Karten deines Tauschpartners.'), { class: 'empty' }));
  trade[side].forEach((i) => {
    const li = el('li');
    const text = el('div');
    text.append(el('strong', i.name), el('small', [i.code, i.price != null ? _t('{0}/Stück', euro.format(i.price)) : _t('kein Preis')].filter(Boolean).join(' · ')));
    const qty = el('div', null, { class: 'trade-qty' });
    qty.append(
      el('button', '−', { type: 'button', 'data-trade': 'dec', 'data-side': side, 'data-uid': i.uid, 'aria-label': _t('{0} weniger', i.name) }),
      el('span', `${i.qty}×`),
      el('button', '+', { type: 'button', 'data-trade': 'inc', 'data-side': side, 'data-uid': i.uid, 'aria-label': _t('{0} mehr', i.name) }),
    );
    li.append(text, qty);
    listEl.append(li);
  });
  totalEl.textContent = euro.format(sideTotal(trade[side]));
}

export function renderTrade() {
  if (!els.tradeGiveList) return;
  renderTradeSide('give', els.tradeGiveList, els.tradeGiveTotal);
  renderTradeSide('get', els.tradeGetList, els.tradeGetTotal);

  const trade = getTrade();
  const { diff, pct, level } = tradeBalance(trade);
  els.tradeVerdict.replaceChildren();
  els.tradeVerdict.dataset.level = level;
  if (level === 'none') {
    els.tradeVerdict.append(el('small', _t('Stelle beide Seiten zusammen – die App rechnet mit Cardmarket-Durchschnittspreisen.')));
  } else {
    els.tradeVerdict.append(
      el('strong', Math.abs(diff) < 0.01 ? _t('Genau ausgeglichen') : diff > 0 ? _t('Du bekommst {0} mehr', euro.format(diff)) : _t('Du gibst {0} mehr', euro.format(-diff))),
      el('small', pct <= 10 ? _t('Fairer Tausch (unter 10 % Unterschied).') : _t('{0} % Unterschied – {1}.', pct.toFixed(0), diff > 0 ? _t('gut für dich') : _t('zu deinem Nachteil'))),
    );
  }
  els.tradeDone.disabled = !trade.give.length && !trade.get.length;
  els.tradeClear.disabled = els.tradeDone.disabled;

  // Auswahl aus der eigenen Sammlung
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  els.tradeFromCollection.replaceChildren(el('option', owned.length ? _t('+ Karte aus meiner Sammlung…') : _t('Sammlung ist leer'), { value: '' }));
  owned.forEach((e) => {
    els.tradeFromCollection.append(el('option', `${e.name}${e.code ? ` (${e.code})` : ''} · ${e.quantity}× · ${e.price != null ? priceText(e.price, e.priceKind) : '–'}`, { value: e.id }));
  });
}

// Kartensuche mit Trefferliste (Tausch und Einkauf): Antippen ruft onPick(Karte, Preis, Sprache)
/**
 * @param {HTMLInputElement} input @param {HTMLElement} box
 * @param {(card: ApiCard, price: number | null, language: string) => void} onPick
 */
export async function searchCardsInto(input, box, onPick) {
  const query = input.value.trim();
  if (query.length < 2) return;
  box.replaceChildren(el('li', _t('Suche…'), { class: 'empty' }));
  try {
    const lang = els.language.value;
    let cards = await fetchCards(query, lang);
    if (!cards.length && API_LANG[lang]) cards = await fetchCards(query, 'EN');
    box.replaceChildren();
    if (!cards.length) {
      box.append(el('li', _t('Nichts gefunden.'), { class: 'empty' }));
      return;
    }
    /** @param {ApiCard} card */
    const priceOf = (card) => toPrice(card.card_prices?.[0]?.cardmarket_price) || null;
    cards.slice(0, 8).forEach((card, index) => {
      const button = el('button', null, { type: 'button', 'data-pick': String(index) });
      const price = priceOf(card);
      button.append(el('strong', card.name), el('small', price ? euro.format(price) : _t('kein Preis')));
      const li = el('li');
      li.append(button);
      box.append(li);
    });
    box.onclick = (event) => {
      const pick = targetClosest(event, '[data-pick]');
      if (!pick) return;
      const card = cards[Number(pick.dataset.pick)];
      onPick(card, priceOf(card), lang);
      box.replaceChildren();
      input.value = '';
    };
  } catch (err) {
    box.replaceChildren(el('li', _t('Suche fehlgeschlagen: {0}', errorText(err)), { class: 'empty' }));
  }
}

/** @param {TradeSide} side */
function tradeSearch(side) {
  const input = side === 'give' ? els.tradeGiveSearch : els.tradeGetSearch;
  const box = side === 'give' ? els.tradeGiveResults : els.tradeGetResults;
  return searchCardsInto(input, box, (card, price, language) => addTradeItem(side, { name: card.name, cardId: card.id, price, language }));
}

/** @param {TradeSide} side */
function tradeFromScan(side) {
  if (!session.lastLookup) {
    showToast(_t('Scanne zuerst eine Karte (oder suche sie im Preis-Tab).'));
    return;
  }
  const { name, cardId, code, rarity, language, price, edition } = session.lastLookup;
  addTradeItem(side, { name, cardId, code, rarity, language, price, edition });
  showToast(_t('„{0}“ hinzugefügt.', name));
}

/** @param {Event} event */
function handleTradeClick(event) {
  const button = targetClosest(event, '[data-trade]');
  if (!button) return;
  const trade = getTrade();
  const side = button.dataset.side === 'get' ? 'get' : 'give';
  const list = trade[side];
  const item = list.find((i) => i.uid === button.dataset.uid);
  if (!item) return;
  if (button.dataset.trade === 'inc') item.qty = Math.min(item.maxQty, item.qty + 1);
  else item.qty -= 1;
  trade[side] = list.filter((i) => i.qty > 0);
  saveTrade(trade);
  renderTrade();
}

/* Tausch in der Sammlung buchen: Gegebenes abziehen (die gewählten Einträge, sonst passende
   Karten außerhalb der Wunschliste), Bekommenes in die Ziel-Sammlung, dabei von der Wunschliste
   streichen. missing = gegebene Karten, die gar nicht in der Sammlung waren; emptied = Einträge,
   die dabei auf 0 gefallen sind (deren Fotos löscht der Aufrufer). */
/** @param {CollectionEntry[]} entries @param {Trade} trade @param {string} target  Sammlung für bekommene Karten */
export function applyTrade(entries, trade, target) {
  let collection = entries.map((e) => ({ ...e }));
  let missing = 0;
  /** @type {string[]} */
  const emptied = [];
  trade.give.forEach((item) => {
    let left = item.qty;
    const candidates = item.entryId
      ? collection.filter((e) => e.id === item.entryId)
      : collection.filter((e) => e.collectionId !== WISHLIST && sameCard(e, item));
    candidates.forEach((e) => {
      const take = Math.min(left, e.quantity);
      e.quantity -= take;
      left -= take;
      if (e.quantity <= 0) emptied.push(e.id);
    });
    missing += left;
  });
  collection = collection.filter((e) => e.quantity > 0);
  trade.get.forEach((item) => {
    mergeInto(collection, newEntry({
      id: newId(), name: item.name, cardId: item.cardId, code: item.code, rarity: item.rarity, language: item.language,
      edition: item.edition, quantity: item.qty, price: item.price, condition: 'NM', collectionId: target, note: _t('aus Tausch'),
    }));
    collection = removeFromWishlist(collection, item, item.qty).list;
  });
  return { collection, missing, emptied };
}

function completeTrade() {
  const trade = getTrade();
  if (!window.confirm(_t('Tausch abschließen? Die gegebenen Karten werden aus deiner Sammlung entfernt, die bekommenen hinzugefügt.'))) return;
  takeSnapshot('vor Tausch');
  const target = defaultTarget() === WISHLIST ? MAIN_COLLECTION : defaultTarget();
  const { collection, missing, emptied } = applyTrade(getCollection(), trade, target);
  emptied.forEach((id) => PhotoDB.remove(id));
  saveCollection(collection);
  saveTrade({ give: [], get: [] });
  renderTrade();
  showToast(_t('Tausch übernommen: −{0} / +{1} Karten{2}.', trade.give.reduce((s, i) => s + i.qty, 0), trade.get.reduce((s, i) => s + i.qty, 0), missing ? _t(' ({0} gegebene Karten waren nicht in der Sammlung)', missing) : ''));
  markNews('sammlung');
}

export function initTrade() {
  Events.on('view:shown', ({ view }) => { if (view === 'trade') renderTrade(); });
  els.tradeFromCollection.addEventListener('change', () => {
    const entry = getCollection().find((e) => e.id === els.tradeFromCollection.value);
    els.tradeFromCollection.value = '';
    if (!entry) return;
    const { id, name, cardId, code, rarity, language, price, edition, quantity } = entry;
    addTradeItem('give', { entryId: id, name, cardId, code, rarity, language, price, edition, maxQty: quantity });
  });
  els.tradeGiveSearchBtn.addEventListener('click', () => tradeSearch('give'));
  els.tradeGetSearchBtn.addEventListener('click', () => tradeSearch('get'));
  /** @type {[TradeSide, HTMLInputElement][]} */ ([['give', els.tradeGiveSearch], ['get', els.tradeGetSearch]]).forEach(([side, input]) => {
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        tradeSearch(side);
      }
    });
  });
  els.tradeGiveScan.addEventListener('click', () => tradeFromScan('give'));
  els.tradeGetScan.addEventListener('click', () => tradeFromScan('get'));
  els.tradeSection.addEventListener('click', handleTradeClick);
  els.tradeDone.addEventListener('click', completeTrade);
  els.tradeClear.addEventListener('click', () => {
    saveTrade({ give: [], get: [] });
    renderTrade();
  });
  renderTrade();
}
