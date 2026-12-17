import { _t, LOCALE } from './i18n.js';
import { API_LANG, asArray, daysAgo, el, els, euro, localDay, sleep } from './core.js';
import { emptyState, withIcon } from './icons.js';
import { entryValue, getCollection, saveCollection, WISHLIST } from './collection.js';
import { renderBalance } from './market.js';
import { markNews } from './nav.js';
import { logError } from './errorlog.js';
import { Events } from './events.js';
import { forget, idbKV, load, save, Store } from './store.js';
import { fetchCards, pickCard, printPrice } from './cardapi.js';
import { extractSetCode, normalizeName } from './cardtext.js';
import { showToast } from './toast.js';

const PRICE_HISTORY_KEY = 'ygo.priceHistory';
export const VALUE_HISTORY_KEY = 'ygo.valueHistory';
const ALARM_CHECK_KEY = 'ygo.alarmCheck';
const MAX_POINTS = 120;

/** @param {CardRef} card */
export const priceKey = (card) => (card.cardId != null ? `id:${card.cardId}` : `n:${normalizeName(card.name)}`);

/* Preisverlauf je Karte in einer eigenen Datenbank (ein Eintrag pro Karte):
   muss beim Start nicht geladen werden, und ein Preis-Update schreibt nur die
   betroffenen Karten statt des ganzen Verlaufs. */
export const PriceDB = idbKV('ygo-prices', 'p');
let priceMigration = Promise.resolve();

// Ältere Versionen: alles in einem großen Eintrag → einmalig aufteilen
async function migratePriceHistory() {
  const old = load(PRICE_HISTORY_KEY, null);
  if (!old || typeof old !== 'object' || Array.isArray(old) || Store.mode !== 'idb') return;
  for (const [key, list] of Object.entries(old)) {
    if (!Array.isArray(list)) continue;
    const have = await PriceDB.get(key);
    // falls schon neue Punkte da sind: zusammenführen, ein Punkt pro Tag
    const merged = new Map([...list, ...asArray(have)].map((p) => [p[0], p]));
    await PriceDB.set(key, [...merged.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-MAX_POINTS));
  }
  forget(PRICE_HISTORY_KEY);
}

/** @param {string} key @returns {Promise<[string, number][]>} Tag und Preis */
export async function priceList(key) {
  await priceMigration;
  const list = await PriceDB.get(key);
  return Array.isArray(list) ? list : [];
}

// Ein Preis pro Karte und Tag – neuere Werte am selben Tag ersetzen ältere
/** @param {{ card: CardRef, price: number }[]} items */
export async function recordPrices(items) {
  await priceMigration;
  const today = localDay();
  /** @type {Map<string, number>} */
  const latest = new Map();
  items.forEach(({ card, price }) => { if (price > 0) latest.set(priceKey(card), price); });
  for (const [key, price] of latest) {
    const list = await priceList(key);
    if (list.at(-1)?.[0] === today) list[list.length - 1] = [today, price];
    else list.push([today, price]);
    await PriceDB.set(key, list.slice(-MAX_POINTS));
  }
}

function recordCollectionValue() {
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  if (!owned.length) return;
  const value = Math.round(owned.reduce((sum, e) => sum + entryValue(e), 0) * 100) / 100;
  const cards = owned.reduce((sum, e) => sum + e.quantity, 0);
  const list = load(VALUE_HISTORY_KEY, []);
  const history = Array.isArray(list) ? list.filter((p) => Array.isArray(p) && p.length === 3) : [];
  const today = localDay();
  if (history.at(-1)?.[0] === today) history[history.length - 1] = [today, value, cards];
  else history.push([today, value, cards]);
  save(VALUE_HISTORY_KEY, history.slice(-400));
}

/* Kleines Liniendiagramm als SVG */

/** @param {[string, number][]} points  Tag und Wert @param {{ height?: number, label?: (v: number) => string }} [options] */
function lineChart(points, { height = 120, label = (v) => euro.format(v) } = {}) {
  const width = 320;
  const pad = { l: 6, r: 6, t: 14, b: 18 };
  const values = points.map((p) => p[1]);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < 0.01) { min -= 1; max += 1; }
  /** @param {number} i */
  const x = (i) => pad.l + (points.length === 1 ? 0.5 : i / (points.length - 1)) * (width - pad.l - pad.r);
  /** @param {number} v */
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('class', 'line-chart');
  svg.setAttribute('role', 'img');
  const first = values[0];
  const last = values[values.length - 1];
  svg.setAttribute('aria-label', _t('Verlauf von {0} auf {1}', label(first), label(last)));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  const area = document.createElementNS(ns, 'path');
  area.setAttribute('d', `${d} L${x(points.length - 1).toFixed(1)},${height - pad.b} L${x(0).toFixed(1)},${height - pad.b} Z`);
  area.setAttribute('class', 'chart-area');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('class', last >= first ? 'chart-line up' : 'chart-line down');
  svg.append(area, path);
  /** @param {string} content @param {number} tx @param {number} ty @param {string} anchor */
  const text = (content, tx, ty, anchor) => {
    const t = document.createElementNS(ns, 'text');
    t.textContent = content;
    t.setAttribute('x', String(tx));
    t.setAttribute('y', String(ty));
    t.setAttribute('text-anchor', anchor);
    svg.append(t);
  };
  /** @param {string} s */
  const fmtDay = (s) => new Date(`${s}T12:00:00`).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' });
  text(fmtDay(points[0][0]), pad.l, height - 4, 'start');
  text(fmtDay(points[points.length - 1][0]), width - pad.r, height - 4, 'end');
  text(label(max), width - pad.r, 10, 'end');
  const dot = document.createElementNS(ns, 'circle');
  dot.setAttribute('cx', String(x(points.length - 1)));
  dot.setAttribute('cy', String(y(last)));
  dot.setAttribute('r', '3.5');
  dot.setAttribute('class', 'chart-dot');
  svg.append(dot);
  return svg;
}

/** @param {CardRef} card */
export async function priceHistoryChart(card) {
  const list = await priceList(priceKey(card));
  if (!Array.isArray(list) || list.length < 2) return null;
  const box = el('div', null, { class: 'price-history' });
  const first = list[0][1];
  const last = list[list.length - 1][1];
  const change = first ? ((last - first) / first) * 100 : 0;
  box.append(
    el('small', _t('Dein Preisverlauf seit {0}: {1}{2} %', new Date(`${list[0][0]}T12:00:00`).toLocaleDateString(LOCALE), change >= 0 ? '+' : '', change.toFixed(0))),
    lineChart(list, { height: 90 }),
  );
  return box;
}

/* Gewinner und Verlierer: Preis heute gegen den Preis vor ~7 Tagen (oder den ältesten bekannten) */

export async function movers(days = 7) {
  const cutoff = daysAgo(days);
  /** @type {Map<string, { name: string, qty: number, key: string }>} */
  const seen = new Map();
  getCollection().filter((e) => e.collectionId !== WISHLIST).forEach((e) => {
    const key = priceKey(e);
    const item = seen.get(key) ?? { name: e.name, qty: 0, key };
    item.qty += e.quantity;
    seen.set(key, item);
  });
  /** @type {{ name: string, qty: number, key: string, from: number, to: number, diff: number, pct: number }[]} */
  const out = [];
  const lists = await Promise.all([...seen.values()].map((item) => priceList(item.key)));
  [...seen.values()].forEach((item, i) => {
    const list = lists[i];
    if (!Array.isArray(list) || list.length < 2) return;
    const base = [...list].reverse().find((p) => p[0] <= cutoff) ?? list[0];
    const now = list[list.length - 1];
    if (base === now || !(base[1] > 0)) return;
    const diff = (now[1] - base[1]) * item.qty;
    if (Math.abs(diff) < 0.01) return;
    out.push({ ...item, from: base[1], to: now[1], diff, pct: ((now[1] - base[1]) / base[1]) * 100 });
  });
  return out.sort((a, b) => b.diff - a.diff);
}

export function renderValueView() {
  if (!els.valueView || els.valueView.hidden) return;
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const value = owned.reduce((sum, e) => sum + entryValue(e), 0);
  const history = load(VALUE_HISTORY_KEY, []);

  els.valueSummary.replaceChildren();
  const now = el('div', null, { class: 'value-now' });
  now.append(el('strong', euro.format(value)), el('small', _t('Wert aller Sammlungen (ohne Wunschliste)')));
  els.valueSummary.append(now);
  /** @type {[number, string][]} */ ([[7, _t('einer Woche')], [30, _t('einem Monat')]]).forEach(([days, label]) => {
    const cutoff = daysAgo(days);
    const base = [...history].reverse().find((p) => p[0] <= cutoff);
    if (!base) return;
    const diff = value - base[1];
    els.valueSummary.append(el('small', _t('{0} {1} seit {2}', diff >= 0 ? '▲' : '▼', euro.format(Math.abs(diff)), label), { class: diff >= 0 ? 'up' : 'down' }));
  });

  els.valueChart.replaceChildren();
  if (history.length >= 2) els.valueChart.append(lineChart(history.slice(-90)));
  else els.valueChart.append(el('p', _t('Der Verlauf entsteht ab jetzt: Jeden Tag, an dem du die App nutzt oder Preise aktualisierst, kommt ein Punkt dazu.'), { class: 'hint' }));

  /** @param {HTMLElement} target @param {Awaited<ReturnType<typeof movers>>} items @param {string} empty */
  const fill = (target, items, empty) => {
    target.replaceChildren();
    if (!items.length) {
      target.append(el('li', empty, { class: 'empty' }));
      return;
    }
    items.forEach((m) => {
      const li = el('li');
      const text = el('div');
      text.append(el('strong', m.name), el('small', `${euro.format(m.from)} → ${euro.format(m.to)}${m.qty > 1 ? ` · ${m.qty}×` : ''}`));
      li.append(text, el('span', `${m.diff >= 0 ? '+' : '−'}${euro.format(Math.abs(m.diff))}`, { class: m.diff >= 0 ? 'up' : 'down' }));
      target.append(li);
    });
  };
  renderAlarmList();
  renderBalance();
  // Gewinner/Verlierer kommen aus dem Preisverlauf (Datenbank) und erscheinen gleich danach
  movers(7).then((list) => {
    fill(els.winners, list.filter((m) => m.diff > 0).slice(0, 5), _t('Noch keine Gewinner – tippe ab und zu „Preise aktualisieren“.'));
    fill(els.losers, list.filter((m) => m.diff < 0).reverse().slice(0, 5), _t('Keine Verlierer.'));
  });
}

/* Preisalarm für die Wunschliste */

function renderAlarmList() {
  const alarms = getCollection().filter((e) => e.collectionId === WISHLIST && e.target != null);
  els.alarmList.replaceChildren();
  if (!alarms.length) {
    els.alarmList.append(emptyState(_t('Noch keine Alarme. Bearbeite eine Karte auf der Wunschliste und trage einen Wunschpreis ein.'), 'bell'));
    return;
  }
  alarms.forEach((e) => {
    if (e.target == null) return;
    const hit = e.price != null && e.price <= e.target;
    const li = el('li', null, { class: hit ? 'hit' : '' });
    const text = el('div');
    text.append(withIcon(el('strong', e.name), hit ? 'bell' : null), el('small', _t('Ziel ≤ {0}', euro.format(e.target))));
    li.append(text, el('span', e.price != null ? euro.format(e.price) : '–', { class: hit ? 'up' : '' }));
    els.alarmList.append(li);
  });
}

// Einmal am Tag (oder auf Wunsch): Preise der Wunschliste mit Wunschpreis abrufen und melden
async function checkPriceAlarms(force = false) {
  const last = load(ALARM_CHECK_KEY, null);
  if (!force && last && Date.now() - Date.parse(last) < 20 * 3_600_000) return;
  if (!navigator.onLine) return;
  const collection = getCollection();
  const alarms = collection.filter((e) => e.collectionId === WISHLIST && e.target != null);
  if (!alarms.length) return;
  save(ALARM_CHECK_KEY, new Date().toISOString());
  /** @type {{ name: string, price: number, target: number }[]} */
  const hits = [];
  /** @type {{ card: CollectionEntry, price: number }[]} */
  const history = [];
  const cardOf = cardLookup();
  for (const e of alarms) {
    const target = e.target;
    if (target == null) continue;
    try {
      const { price, priceKind, base } = printPrice(await cardOf(e), extractSetCode(e.code), e.rarity);
      if (base) history.push({ card: e, price: base });
      if (!price) continue;
      const wasHit = e.price != null && e.price <= target;
      Object.assign(e, { price, priceKind, priceUpdated: new Date().toISOString() });
      // „ab“-Preise sind nur eine Untergrenze – damit wäre der Wunschpreis nicht wirklich erreicht
      if (priceKind !== 'min' && price <= target && !wasHit) hits.push({ name: e.name, price, target });
    } catch {
      /* nächstes Mal wieder */
    }
  }
  recordPrices(history);
  saveCollection(collection);
  if (hits.length) announceAlarms(hits);
}

// Karte aus der Datenbank, je Name und Sprache nur einmal abgefragt (sonst auf Englisch)
function cardLookup() {
  /** @type {Map<string, ApiCard | null>} */
  const seen = new Map();
  /** @param {CollectionEntry} e */
  return async (e) => {
    const key = `${e.name.toLowerCase()}|${e.language}`;
    if (!seen.has(key)) {
      let cards = await fetchCards(e.name, e.language);
      if (!cards.length && API_LANG[e.language]) cards = await fetchCards(e.name, 'EN');
      seen.set(key, cards.length ? pickCard(cards, e.name) : null);
      await sleep(120);
    }
    return seen.get(key) ?? null;
  };
}

/** @param {{ name: string, price: number, target: number }[]} hits */
function announceAlarms(hits) {
  showToast(hits.length === 1
    ? _t('{0} jetzt {1} (Ziel {2})', hits[0].name, euro.format(hits[0].price), euro.format(hits[0].target))
    : _t('{0} Karten auf der Wunschliste haben deinen Wunschpreis erreicht', hits.length), { icon: 'bell' });
  markNews('sammlung');
}

export function initValues() {
  priceMigration = migratePriceHistory().catch((error) => logError('Preisverlauf umziehen', error));
  Events.on('collection:changed', recordCollectionValue);
  recordCollectionValue();
  els.fCollection.addEventListener('change', () => { els.fTargetRow.hidden = els.fCollection.value !== WISHLIST; });
  els.alarmCheck.addEventListener('click', async () => {
    els.alarmCheck.disabled = true;
    await checkPriceAlarms(true);
    els.alarmCheck.disabled = false;
    renderValueView();
  });
  setTimeout(() => checkPriceAlarms().catch(() => {}), 4000);
}
