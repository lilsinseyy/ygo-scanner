/* =========================================================
   YGO Scanner – js/market.js
   Handeln: Einkaufspreise, Verkäufe und Gewinn, Monatsbudget,
   Lagerorte sowie Export für Cardmarket (Wantlist, Verkaufsliste).
   ========================================================= */

import { _t, _tn, LOCALE } from './i18n.js';
import { CONDITIONS, EDITIONS, el, els, LANG_NAMES, load, localDay, pl, save } from './core.js';
import { clamp } from './camera.js';
import { apiGet } from './recognition.js';
import {
  entryValue, euro, getCollection, movingId, newId, saveCollection, shareText, toPrice, WISHLIST,
} from './collection.js';
import { showToast } from './ui.js';
import { PhotoDB } from './photos.js';
import { loadSetsInfo, splitCode } from './binder.js';

export const SALES_KEY = 'ygo.sales';
const BUDGET_KEY = 'ygo.budget';
const EN_NAMES_KEY = 'ygo.enNames';

export function getSales() {
  const list = load(SALES_KEY, []);
  return (Array.isArray(list) ? list : []).filter((s) => s && typeof s.name === 'string').map((s) => ({
    id: typeof s.id === 'string' ? s.id : newId(),
    date: typeof s.date === 'string' ? s.date.slice(0, 10) : localDay(),
    name: s.name.slice(0, 120),
    code: String(s.code ?? '').slice(0, 20),
    qty: clamp(Number.parseInt(s.qty, 10) || 1, 1, 999),
    price: toPrice(s.price) ?? 0,
    purchase: toPrice(s.purchase),
  }));
}
const saveSales = (list) => save(SALES_KEY, list.slice(-1000));

/* ---------- Verkaufen ---------- */

let sellingId = null;

function openSellDialog() {
  const entry = getCollection().find((e) => e.id === movingId);
  if (!entry) return;
  els.moveDialog.close();
  sellingId = entry.id;
  els.sellCard.textContent = _t('{0} · {1}× vorhanden{2}', entry.name, entry.quantity, entry.purchase != null ? _t(' · gekauft für {0}', euro.format(entry.purchase)) : '');
  els.sellQty.max = entry.quantity;
  els.sellQty.value = 1;
  els.sellPrice.value = entry.price != null ? entry.price.toFixed(2) : '';
  els.sellDate.value = localDay();
  els.sellError.textContent = '';
  els.sellDialog.showModal();
}

function handleSell(event) {
  event.preventDefault();
  const collection = getCollection();
  const entry = collection.find((e) => e.id === sellingId);
  if (!entry) return;
  const qty = clamp(Number.parseInt(els.sellQty.value, 10) || 0, 0, entry.quantity);
  const price = toPrice(els.sellPrice.value);
  if (!qty) {
    els.sellError.textContent = _t('Anzahl zwischen 1 und {0}.', entry.quantity);
    return;
  }
  if (price == null) {
    els.sellError.textContent = _t('Bitte den Verkaufspreis pro Stück eingeben.');
    return;
  }
  const sales = getSales();
  sales.push({ id: newId(), date: els.sellDate.value || localDay(), name: entry.name, code: entry.code, qty, price, purchase: entry.purchase });
  saveSales(sales);
  entry.quantity -= qty;
  if (entry.quantity <= 0) PhotoDB.remove(entry.id);
  saveCollection(collection.filter((e) => e.quantity > 0));
  els.sellDialog.close();
  const profit = entry.purchase != null ? (price - entry.purchase) * qty : null;
  showToast(_t('{0}× {1} für {2} verkauft{3}.', qty, entry.name, euro.format(price * qty), profit != null ? ` (${profit >= 0 ? '+' : '−'}${euro.format(Math.abs(profit))})` : ''));
}

/* ---------- Bilanz (Ansicht „Wert“) ---------- */

const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);

export function renderBalance() {
  if (!els.balanceBox) return;
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const bought = owned.filter((e) => e.purchase != null);
  const paid = bought.reduce((s, e) => s + e.purchase * e.quantity, 0);
  const worth = bought.reduce((s, e) => s + (e.price ?? e.purchase) * e.quantity, 0);
  const sales = getSales();
  const revenue = sales.reduce((s, x) => s + x.price * x.qty, 0);
  const realised = sales.filter((x) => x.purchase != null).reduce((s, x) => s + (x.price - x.purchase) * x.qty, 0);
  const month = monthKey();
  const spentMonth = owned.filter((e) => e.purchase != null && (e.purchased ?? '').startsWith(month))
    .reduce((s, e) => s + e.purchase * e.quantity, 0);
  const budget = toPrice(load(BUDGET_KEY, null));

  const signed = (v) => `${v >= 0 ? '+' : '−'}${euro.format(Math.abs(v))}`;
  const row = (label, value, cls = '') => {
    const li = el('li');
    li.append(el('span', label), el('strong', value, { class: cls }));
    return li;
  };
  const ul = el('ul', null, { class: 'balance-list' });
  if (bought.length) {
    ul.append(
      row(_t('Bezahlt ({0} mit Einkaufspreis)', pl(bought.reduce((s, e) => s + e.quantity, 0), 'Karte', 'Karten')), euro.format(paid)),
      row(_t('Heute wert'), euro.format(worth)),
      row(_t('Gewinn auf dem Papier'), signed(worth - paid), worth - paid >= 0 ? 'up' : 'down'),
    );
  }
  if (sales.length) {
    ul.append(
      row(_t('Verkauft ({0})', pl(sales.reduce((s, x) => s + x.qty, 0), 'Karte', 'Karten')), euro.format(revenue)),
      row(_t('Echter Gewinn aus Verkäufen'), signed(realised), realised >= 0 ? 'up' : 'down'),
    );
  }
  ul.append(row(_t('Ausgaben im {0}', new Date().toLocaleDateString(LOCALE, { month: 'long' })), euro.format(spentMonth)));
  els.balanceBox.replaceChildren(ul);

  if (budget) {
    const pct = Math.round((spentMonth / budget) * 100);
    const bar = el('div', null, { class: `progress${pct > 100 ? ' over' : ''}` });
    const fill = el('span');
    fill.style.width = `${Math.min(100, pct)}%`;
    bar.append(fill);
    els.balanceBox.append(bar, el('small', pct > 100
      ? _t('Budget von {0} um {1} überschritten.', euro.format(budget), euro.format(spentMonth - budget))
      : _t('{0} % vom Monatsbudget ({1}) – noch {2} übrig.', pct, euro.format(budget), euro.format(budget - spentMonth)), { class: pct > 100 ? 'down' : 'hint' }));
  }
  els.budgetInput.value = budget != null ? budget.toFixed(2) : '';
  if (!bought.length && !sales.length) {
    els.balanceBox.append(el('p', _t('Trage beim Hinzufügen oder Bearbeiten einer Karte den Einkaufspreis ein – dann siehst du hier, ob du im Plus bist. Verkäufe erfasst du über „Verschieben“ → „Verkauft“.'), { class: 'hint' }));
  }

  els.salesList.replaceChildren();
  [...sales].reverse().slice(0, 8).forEach((x) => {
    const li = el('li');
    const text = el('div');
    text.append(el('strong', `${x.qty}× ${x.name}`), el('small', _t('{0} · {1}/Stück', new Date(`${x.date}T12:00:00`).toLocaleDateString(LOCALE), euro.format(x.price))));
    const profit = x.purchase != null ? (x.price - x.purchase) * x.qty : null;
    li.append(text, el('span', profit != null ? signed(profit) : euro.format(x.price * x.qty), { class: profit == null ? '' : profit >= 0 ? 'up' : 'down' }),
      el('button', '✕', { type: 'button', 'data-sale': x.id, 'aria-label': _t('Verkauf von {0} löschen', x.name) }));
    els.salesList.append(li);
  });
  els.salesTitle.hidden = !sales.length;
}

/* ---------- Lagerorte ---------- */

export function fillLocationSuggestions() {
  const places = [...new Set(getCollection().map((e) => e.location).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
  els.locationList.replaceChildren(...places.map((p) => el('option', null, { value: p })));
}

/* ---------- Cardmarket ---------- */

// Cardmarket führt Karten unter dem englischen Namen → einmalig nachschlagen und merken
async function englishNames(entries) {
  const cache = load(EN_NAMES_KEY, {});
  const missing = [...new Set(entries.filter((e) => e.cardId != null && !cache[e.cardId]).map((e) => e.cardId))];
  for (let i = 0; i < missing.length; i += 50) {
    const res = await apiGet('cardinfo.php', { id: missing.slice(i, i + 50).join(',') }).catch(() => null);
    (res?.data ?? []).forEach((c) => { cache[c.id] = c.name; });
  }
  if (missing.length) save(EN_NAMES_KEY, cache);
  return cache;
}

async function setNameFor(code) {
  const prefix = splitCode(code)?.prefix;
  if (!prefix) return '';
  const sets = await loadSetsInfo().catch(() => ({}));
  return sets[prefix]?.name ?? '';
}

// Format laut Cardmarket-Hilfe: „3x Kartenname (Erweiterung)“, eine Karte pro Zeile
async function exportWantlist() {
  const wants = getCollection().filter((e) => e.collectionId === WISHLIST);
  if (!wants.length) {
    showToast(_t('Die Wunschliste ist leer.'));
    return;
  }
  els.cmWantlist.disabled = true;
  try {
    const en = await englishNames(wants);
    const lines = [];
    for (const e of wants) {
      const set = await setNameFor(e.code);
      lines.push(`${e.quantity}x ${en[e.cardId] ?? e.name}${set ? ` (${set})` : ''}`);
    }
    const unknown = wants.filter((e) => e.cardId == null).length;
    await shareText('Cardmarket-Wantlist', lines.join('\n'));
    if (unknown) showToast(_tn(unknown, 'Für {0} Karte wurde kein englischer Name gefunden – bitte auf Cardmarket prüfen.', 'Für {0} Karten wurde kein englischer Name gefunden – bitte auf Cardmarket prüfen.'));
  } finally {
    els.cmWantlist.disabled = false;
  }
}

async function exportSellList() {
  const sell = getCollection().filter((e) => e.mark === 'sell' && e.collectionId !== WISHLIST);
  if (!sell.length) {
    showToast(_t('Keine Karten mit der Markierung „Zu verkaufen“.'));
    return;
  }
  els.cmSell.disabled = true;
  try {
    const en = await englishNames(sell);
    const lines = [];
    for (const e of sell) {
      const set = await setNameFor(e.code);
      const details = [e.code, CONDITIONS[e.condition], LANG_NAMES[e.language], e.edition !== 'unlimited' ? EDITIONS[e.edition] : ''].filter(Boolean).join(', ');
      lines.push(`${e.quantity}x ${en[e.cardId] ?? e.name}${set ? ` (${set})` : ''} – ${details}${e.price != null ? ` – ca. ${euro.format(e.price)}` : ''}`);
    }
    const total = sell.reduce((s, e) => s + entryValue(e), 0);
    await shareText(_t('Verkaufsliste'), [_t('Zu verkaufen ({0}, ca. {1}):', pl(sell.reduce((s, e) => s + e.quantity, 0), 'Karte', 'Karten'), euro.format(total)), ...lines, '', _t('– erstellt mit YGO Scanner')].join('\n'));
  } finally {
    els.cmSell.disabled = false;
  }
}

export function initMarket() {
  els.moveSell.addEventListener('click', openSellDialog);
  els.sellForm.addEventListener('submit', handleSell);
  els.sellCancel.addEventListener('click', () => els.sellDialog.close());
  els.budgetInput.addEventListener('change', () => {
    const value = toPrice(els.budgetInput.value);
    save(BUDGET_KEY, value && value > 0 ? value : null);
    renderBalance();
  });
  els.salesList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-sale]');
    if (!button || !window.confirm(_t('Diesen Verkauf aus der Liste löschen? (Die Karte kommt nicht zurück in die Sammlung.)'))) return;
    saveSales(getSales().filter((s) => s.id !== button.dataset.sale));
    renderBalance();
  });
  els.cmWantlist.addEventListener('click', () => exportWantlist().catch((err) => showToast(err.message)));
  els.cmSell.addEventListener('click', () => exportSellList().catch((err) => showToast(err.message)));
}
