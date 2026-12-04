import { _t, _tn } from './i18n.js';
import {
  clamp, EDITIONS, el, els, euro, LANG_NAMES, localDay, newId, pl, present, session, targetClosest,
  toPrice,
} from './core.js';
import { setIconText } from './icons.js';
import {
  collectionName, defaultTarget, getCollection, MAIN_COLLECTION, mergeInto, newEntry,
  removeFromWishlist, sameCard, saveCollection, WISHLIST,
} from './collection.js';
import { takeSnapshot } from './backup.js';
import { searchCardsInto } from './trade.js';
import { deckNeeds } from './spares.js';
import { markNews, showTab } from './nav.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { normalizeName } from './cardtext.js';
import { showToast } from './toast.js';

const SHOP_KEY = 'ygo.shopping';
export const SHOP_TARGET = 'shopping';

// Bewertung: Angebot im Verhältnis zum Marktwert
const SHOP_LEVELS = [
  { upTo: 0.85, level: 'good', text: () => _t('Guter Deal') },
  { upTo: 1.0, level: 'good', text: () => _t('Fairer Preis') },
  { upTo: 1.15, level: 'warn', text: () => _t('Etwas über Marktwert') },
  { upTo: Infinity, level: 'bad', text: () => _t('Zu teuer') },
];
/** @param {number} ratio */
const shopLevel = (ratio) => SHOP_LEVELS.find((l) => ratio <= l.upTo) ?? SHOP_LEVELS[SHOP_LEVELS.length - 1];

export function getShopping() {
  const data = load(SHOP_KEY, null);
  /** @type {any[]} */
  const raw = Array.isArray(data?.items) ? data.items : [];
  const items = raw.filter((i) => i && typeof i.name === 'string').map((i) => ({
    uid: typeof i.uid === 'string' ? i.uid : newId(),
    name: i.name.slice(0, 120),
    cardId: Number.isInteger(i.cardId) ? i.cardId : null,
    code: String(i.code ?? '').slice(0, 20),
    rarity: String(i.rarity ?? '').slice(0, 60),
    language: LANG_NAMES[i.language] ? i.language : 'EN',
    edition: EDITIONS[i.edition] ? i.edition : 'unlimited',
    market: toPrice(i.market),
    ask: toPrice(i.ask),
    qty: clamp(Number.parseInt(i.qty, 10) || 1, 1, 99),
  }));
  return { items, bundle: toPrice(data?.bundle) };
}

/** @typedef {ReturnType<typeof getShopping>} Shop */
/** @typedef {Shop['items'][number]} ShopItem */
/** @typedef {ReturnType<typeof shopContext>} ShopContext */

/** @param {Shop} shop */
const saveShopping = (shop) => save(SHOP_KEY, shop);

/** @param {Partial<ShopItem> & { name: string }} item */
function addShopItem(item) {
  const shop = getShopping();
  const same = shop.items.find((i) => sameCard(i, item) && i.code === (item.code ?? ''));
  if (same) {
    same.qty = Math.min(99, same.qty + 1);
  } else {
    shop.items.push({ ...newShopItem(), ...item });
  }
  saveShopping(shop);
  renderShopping();
  return (same ?? shop.items[shop.items.length - 1]).uid;
}

/** @returns {ShopItem} */
const newShopItem = () => ({
  uid: newId(), name: '', cardId: null, code: '', rarity: '', language: 'EN', edition: 'unlimited', market: null, ask: null, qty: 1,
});

/** @param {string} uid */
function removeShopItem(uid) {
  const shop = getShopping();
  const item = shop.items.find((i) => i.uid === uid);
  if (!item) return;
  item.qty -= 1;
  shop.items = shop.items.filter((i) => i.qty > 0);
  saveShopping(shop);
  renderShopping();
}

/** @param {import('./core.js').Lookup} lookup */
const shopItemFromLookup = ({ name, cardId, code, rarity, language, price, edition }) => ({ name, cardId, code, rarity, language, edition, market: price });

/* ---------- Rechnen ---------- */

// Was weißt du schon über die Karte: Wunschliste, Anzahl im Besitz, Bedarf deiner Decks
/** @param {ShopItem} item */
function shopContext(item, collection = getCollection(), needs = deckNeeds()) {
  const wish = collection.filter((e) => e.collectionId === WISHLIST && sameCard(e, item));
  const owned = collection.filter((e) => e.collectionId !== WISHLIST && e.kind !== 'sealed' && sameCard(e, item)).reduce((s, e) => s + e.quantity, 0);
  const need = Math.max(needs.get(`id:${item.cardId}`) ?? 0, needs.get(`name:${normalizeName(item.name)}`) ?? 0);
  const targets = wish.map((e) => e.target).filter(present);
  return { wished: wish.length > 0, target: targets.length ? Math.max(...targets) : null, owned, deckMissing: Math.max(0, need - owned) };
}

// Gesamtpreis auf die Karten verteilen (nach Marktwert, ohne Marktwert zu gleichen Teilen)
/** @param {ShopItem[]} items @param {number} bundle */
function shareBundle(items, bundle) {
  const known = items.flatMap((i) => (i.market != null ? [i.market] : []));
  const avg = known.length ? known.reduce((s, m) => s + m, 0) / known.length : 1;
  /** @param {ShopItem} i */
  const weight = (i) => (i.market ?? avg) || 1;
  const total = items.reduce((s, i) => s + weight(i) * i.qty, 0);
  const shares = new Map(items.map((i) => [i.uid, Math.round(bundle * weight(i) / total * 100) / 100]));
  // Rundungscent der teuersten Einzelkarte zuschlagen, damit die Summe genau stimmt
  const rest = Math.round((bundle - items.reduce((s, i) => s + (shares.get(i.uid) ?? 0) * i.qty, 0)) * 100) / 100;
  const single = items.filter((i) => i.qty === 1).sort((a, b) => weight(b) - weight(a))[0];
  if (rest && single) shares.set(single.uid, Math.max(0, Math.round(((shares.get(single.uid) ?? 0) + rest) * 100) / 100));
  return shares;
}

/** @param {Shop} shop @returns {Map<string, number | null>} */
export function shopPaid(shop) {
  if (shop.bundle != null && shop.items.length) return shareBundle(shop.items, shop.bundle);
  return new Map(shop.items.map((i) => [i.uid, i.ask]));
}

/** @param {Shop} shop */
function shopSummary(shop) {
  const market = shop.items.reduce((s, i) => s + (i.market ?? 0) * i.qty, 0);
  const cards = shop.items.reduce((s, i) => s + i.qty, 0);
  const noMarket = shop.items.filter((i) => i.market == null).reduce((s, i) => s + i.qty, 0);
  // verglichen werden nur Karten, für die beides bekannt ist
  const compared = shop.bundle != null ? shop.items : shop.items.filter((i) => i.ask != null);
  const offer = shop.bundle ?? compared.reduce((s, i) => s + (i.ask ?? 0) * i.qty, 0);
  const comparedMarket = compared.reduce((s, i) => s + (i.market ?? 0) * i.qty, 0);
  const ratio = compared.length && comparedMarket > 0 ? offer / comparedMarket : null;
  return { market, cards, noMarket, offer, comparedMarket, ratio, priced: compared.length };
}

/* ---------- Anzeige ---------- */

/** @param {ShopItem} item @param {ShopContext} context @param {number | null | undefined} paid */
function shopBadges(item, context, paid) {
  /** @type {string[]} */
  const badges = [];
  if (context.wished) {
    badges.push(context.target != null && paid != null && paid <= context.target
      ? _t('Wunschliste – unter deinem Wunschpreis')
      : _t('Wunschliste'));
  }
  if (context.deckMissing) badges.push(_t('Deck braucht noch {0}', context.deckMissing));
  badges.push(context.owned ? _t('Hast du: {0}×', context.owned) : _t('Neu für dich'));
  if (paid != null && item.market) {
    const diff = Math.round((paid / item.market - 1) * 100);
    badges.push(diff <= 0 ? _t('{0} % unter Markt', -diff) : _t('{0} % über Markt', diff));
  }
  return badges;
}

// Veränderliche Teile einer Zeile; Preise ändern nur diese, damit ein Antippen danach nicht ins Leere geht
/**
 * @param {HTMLElement} li @param {ShopItem} item @param {ShopContext} context
 * @param {number | null | undefined} paid @param {boolean} bundle  Gesamtpreis statt Einzelpreisen
 */
function fillShopItem(li, item, context, paid, bundle) {
  if (paid != null && item.market) li.dataset.level = shopLevel(paid / item.market).level;
  else delete li.dataset.level;
  const badges = li.querySelector('.shop-badges');
  const ask = /** @type {HTMLInputElement | null} */ (li.querySelector('.shop-ask'));
  if (!badges || !ask) return;
  badges.textContent = shopBadges(item, context, paid).join(' · ');
  ask.placeholder = bundle ? (paid != null ? euro.format(paid) : '') : _t('Preis');
  if (document.activeElement !== ask) ask.value = item.ask != null ? item.ask.toFixed(2) : '';
  ask.disabled = bundle;
}

/** @param {ShopItem} item */
function renderShopItem(item) {
  const li = el('li', null, { class: 'shop-item', 'data-uid': item.uid });
  const text = el('div');
  text.append(
    el('strong', item.name),
    el('small', [item.code, item.market != null ? _t('Markt {0}', euro.format(item.market)) : _t('kein Marktpreis')].filter(Boolean).join(' · ')),
    el('small', '', { class: 'shop-badges' }),
  );
  const side = el('div', null, { class: 'shop-side' });
  const ask = el('input', null, { type: 'text', inputmode: 'decimal', class: 'shop-ask', 'data-shop-ask': item.uid, 'aria-label': _t('Preis des Verkäufers für {0}', item.name) });
  const qty = el('div', null, { class: 'trade-qty' });
  qty.append(
    el('button', '−', { type: 'button', 'data-shop': 'dec', 'data-uid': item.uid, 'aria-label': _t('{0} weniger', item.name) }),
    el('span', `${item.qty}×`),
    el('button', '+', { type: 'button', 'data-shop': 'inc', 'data-uid': item.uid, 'aria-label': _t('{0} mehr', item.name) }),
  );
  side.append(ask, qty);
  li.append(text, side);
  return li;
}

/** @param {Shop} shop @param {ReturnType<typeof shopSummary>} sum */
function renderShopVerdict(shop, sum) {
  const box = els.shopVerdict;
  box.replaceChildren();
  if (!shop.items.length) {
    box.dataset.level = 'none';
    box.append(el('small', _t('Scanne oder suche die Karten des Verkäufers und gib seinen Preis ein – pro Karte oder für alles zusammen.')));
    return;
  }
  const extra = [_t('Marktwert {0} für {1}', euro.format(sum.market), pl(sum.cards, 'Karte', 'Karten'))];
  if (sum.noMarket) extra.push(_tn(sum.noMarket, '{0} Karte ohne Marktpreis', '{0} Karten ohne Marktpreis'));
  if (sum.ratio == null) {
    box.dataset.level = 'none';
    box.append(el('strong', _t('Noch kein Preis eingegeben')), el('small', extra.join(' · ')));
    return;
  }
  const level = shopLevel(sum.ratio);
  const pct = Math.round(Math.abs(sum.ratio - 1) * 100);
  box.dataset.level = level.level;
  box.append(
    el('strong', `${level.text()} – ${euro.format(sum.offer)}`),
    el('small', sum.ratio <= 1 ? _t('{0} % unter Marktwert ({1} gespart).', pct, euro.format(sum.comparedMarket - sum.offer)) : _t('{0} % über Marktwert ({1} zu viel).', pct, euro.format(sum.offer - sum.comparedMarket))),
    el('small', extra.join(' · ')),
  );
  if (sum.ratio > 1) box.append(el('small', _t('Fair wären höchstens {0}.', euro.format(sum.comparedMarket))));
}

// Zeilen nur neu anlegen, wenn sich Karten oder Mengen geändert haben
/** @param {Shop} shop */
function shopListKey(shop) {
  return shop.items.map((i) => `${i.uid}:${i.qty}`).join('|');
}

export function renderShopping() {
  if (!els.shopList) return;
  const shop = getShopping();
  const paid = shopPaid(shop);
  const collection = getCollection();
  const needs = deckNeeds();
  const bundle = shop.bundle != null;
  const contexts = new Map(shop.items.map((i) => [i.uid, shopContext(i, collection, needs)]));
  /** @param {ShopItem} item */
  const contextOf = (item) => contexts.get(item.uid) ?? shopContext(item, collection, needs);
  if (els.shopList.dataset.key !== shopListKey(shop)) {
    els.shopList.dataset.key = shopListKey(shop);
    els.shopList.replaceChildren();
    if (!shop.items.length) els.shopList.append(el('li', _t('Noch nichts – scanne die Karten des Verkäufers oder suche sie.'), { class: 'empty' }));
    // Wunschlisten-Treffer zuerst
    [...shop.items].sort((a, b) => Number(contextOf(b).wished) - Number(contextOf(a).wished))
      .forEach((item) => els.shopList.append(renderShopItem(item)));
  }
  shop.items.forEach((item) => {
    const li = /** @type {HTMLElement | null} */ (els.shopList.querySelector(`li[data-uid="${item.uid}"]`));
    if (!li) return;
    li.classList.toggle('wished', contextOf(item).wished);
    fillShopItem(li, item, contextOf(item), paid.get(item.uid), bundle);
  });
  const sum = shopSummary(shop);
  els.shopMarket.textContent = euro.format(sum.market);
  if (document.activeElement !== els.shopBundle) els.shopBundle.value = shop.bundle != null ? shop.bundle.toFixed(2) : '';
  const wished = shop.items.filter((i) => contextOf(i).wished).length;
  els.shopWishInfo.hidden = !wished;
  setIconText(els.shopWishInfo, 'star', _tn(wished, '{0} Karte von deiner Wunschliste dabei', '{0} Karten von deiner Wunschliste dabei'));
  renderShopVerdict(shop, sum);
  els.shopBuy.disabled = !shop.items.length;
  els.shopClear.disabled = !shop.items.length;
}

/* ---------- Kauf übernehmen ---------- */

function completePurchase() {
  const shop = getShopping();
  if (!shop.items.length) return;
  const target = defaultTarget() === WISHLIST ? MAIN_COLLECTION : defaultTarget();
  if (!window.confirm(_t('Gekauft? Die Karten kommen mit Einkaufspreis nach „{0}“ und verschwinden von der Wunschliste.', collectionName(target)))) return;
  takeSnapshot('vor Einkauf');
  const paid = shopPaid(shop);
  let collection = getCollection();
  shop.items.forEach((item) => {
    mergeInto(collection, newEntry({
      id: newId(), name: item.name, cardId: item.cardId, code: item.code, rarity: item.rarity, language: item.language,
      edition: item.edition, quantity: item.qty, price: item.market, condition: 'NM', collectionId: target,
      purchase: paid.get(item.uid), purchased: paid.get(item.uid) != null ? localDay() : null, note: _t('aus Einkauf'),
    }));
    collection = removeFromWishlist(collection, item, item.qty).list;
  });
  saveCollection(collection);
  const cards = shop.items.reduce((s, i) => s + i.qty, 0);
  saveShopping({ items: [], bundle: null });
  renderShopping();
  showToast(_t('{0} übernommen.', pl(cards, 'Karte', 'Karten')), { icon: 'cart' });
  markNews('sammlung');
}

/* ---------- Bedienung ---------- */

function shopFromScan() {
  if (!session.lastLookup) {
    showToast(_t('Scanne zuerst eine Karte (oder suche sie im Preis-Tab).'));
    return;
  }
  addShopItem(shopItemFromLookup(session.lastLookup));
  showToast(_t('„{0}“ hinzugefügt.', session.lastLookup.name));
}

/** @param {import('./core.js').Lookup} lookup */
export function shopSeriesAdd(lookup) {
  const uid = addShopItem(shopItemFromLookup(lookup));
  return () => removeShopItem(uid);
}

/** @param {Event} event */
function handleShopInput(event) {
  const input = /** @type {HTMLInputElement} */ (event.target);
  const uid = input.dataset.shopAsk;
  if (!uid) return;
  const shop = getShopping();
  const item = shop.items.find((i) => i.uid === uid);
  if (!item) return;
  item.ask = toPrice(input.value);
  saveShopping(shop);
  renderShopping();
}

export function initShopping() {
  Events.on('view:shown', ({ view }) => { if (view === 'shop') renderShopping(); });
  if (!els.shopSection) return;
  els.shopSection.addEventListener('click', (event) => {
    const button = targetClosest(event, '[data-shop]');
    if (!button) return;
    if (button.dataset.shop === 'dec') {
      removeShopItem(button.dataset.uid ?? '');
      return;
    }
    const shop = getShopping();
    const item = shop.items.find((i) => i.uid === button.dataset.uid);
    if (item) item.qty = Math.min(99, item.qty + 1);
    saveShopping(shop);
    renderShopping();
  });
  els.shopList.addEventListener('change', handleShopInput);
  els.shopBundle.addEventListener('change', () => {
    saveShopping({ ...getShopping(), bundle: toPrice(els.shopBundle.value) });
    renderShopping();
  });
  const search = () => searchCardsInto(els.shopSearch, els.shopResults, (card, price, language) => addShopItem({ name: card.name, cardId: card.id, market: price, language }));
  els.shopSearchBtn.addEventListener('click', search);
  els.shopSearch.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      search();
    }
  });
  els.shopScan.addEventListener('click', shopFromScan);
  els.shopSeries.addEventListener('click', () => {
    els.seriesMode.checked = true;
    els.seriesMode.dispatchEvent(new Event('change'));
    els.seriesTarget.value = SHOP_TARGET;
    showTab('scan');
    showToast(_t('Serien-Scan läuft mit Ziel „Einkaufsliste“ – scanne die Karten nacheinander.'));
  });
  els.shopBuy.addEventListener('click', completePurchase);
  els.shopClear.addEventListener('click', () => {
    saveShopping({ items: [], bundle: null });
    renderShopping();
  });
  Events.on('collection:changed', renderShopping);
  renderShopping();
}
