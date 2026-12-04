import { _t, LOCALE } from './i18n.js';
import { daysAgo, el, els, euro, localDay, pl, weekKey } from './core.js';
import { withIcon } from './icons.js';
import { entryValue, getCollection, WISHLIST } from './collection.js';
import { movers, priceKey, priceList, VALUE_HISTORY_KEY } from './values.js';
import { markNews } from './nav.js';
import { updateAllPrices } from './collection-io.js';
import { load, save } from './store.js';
import { getSales } from './sales.js';

const WEEKLY_SEEN_KEY = 'ygo.weeklySeen';
const WEEK_MS = 7 * 86_400_000;

async function weeklyReport(now = new Date()) {
  const fromDate = new Date(now.getTime() - WEEK_MS);
  const from = localDay(fromDate);
  const collection = getCollection();
  const owned = collection.filter((e) => e.collectionId !== WISHLIST);
  const value = owned.reduce((sum, e) => sum + entryValue(e), 0);
  /** @type {[string, number, number][]} Tag, Wert, Karten */
  const history = load(VALUE_HISTORY_KEY, []).filter((/** @type {unknown} */ p) => Array.isArray(p) && p.length === 3);
  const base = [...history].reverse().find((p) => p[0] <= from) ?? history.find((p) => p[0] < localDay(now)) ?? null;

  const added = owned.filter((e) => e.added && e.added.slice(0, 10) > from);
  const addedCopies = added.reduce((s, e) => s + e.quantity, 0);
  const addedValue = added.reduce((s, e) => s + entryValue(e), 0);

  const moves = await movers(7);
  const winners = moves.filter((m) => m.diff > 0).slice(0, 3);
  const losers = moves.filter((m) => m.diff < 0).reverse().slice(0, 3);

  // Wunschliste: billiger geworden (Preisverlauf) oder Wunschpreis erreicht
  const wish = [];
  for (const e of collection.filter((x) => x.collectionId === WISHLIST)) {
    const list = await priceList(priceKey(e));
    const old = [...list].reverse().find((p) => p[0] <= from) ?? (list.length > 1 ? list[0] : null);
    const nowPrice = list.at(-1)?.[1] ?? e.price;
    const hit = e.target != null && e.price != null && e.price <= e.target;
    if (hit || (old && nowPrice != null && nowPrice < old[1] - 0.009)) {
      wish.push({ name: e.name, from: old?.[1] ?? null, to: nowPrice, target: e.target, hit });
    }
  }
  wish.sort((a, b) => Number(b.hit) - Number(a.hit) || ((a.to ?? 0) - (a.from ?? 0)) - ((b.to ?? 0) - (b.from ?? 0)));

  const sales = getSales().filter((s) => s.date > from);
  const soldFor = sales.reduce((s, x) => s + x.price * x.qty, 0);

  const updated = owned.map((e) => e.priceUpdated).filter(Boolean).sort().at(-1) ?? null;
  const stale = !updated || now.getTime() - Date.parse(updated) > 3 * 86_400_000;

  return {
    from: fromDate, to: now, value, base: base ? { day: base[0], value: base[1] } : null,
    addedCopies, addedValue, winners, losers, wish: wish.slice(0, 5),
    sales: sales.reduce((s, x) => s + x.qty, 0), soldFor, stale, hasCards: owned.length > 0,
  };
}

/** @param {Date} date */
const shortDate = (date) => date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
/** @param {number} v */
const signed = (v) => `${v >= 0 ? '▲' : '▼'} ${euro.format(Math.abs(v))}`;

/**
 * @param {string} title @param {string} iconName
 * @param {[string, string, string, string, (string | null)?][]} items  Name, Detail, Betrag, CSS-Klasse, Symbol
 * @param {string} empty
 */
function weeklySection(title, iconName, items, empty) {
  const box = el('section', null, { class: 'weekly-section' });
  box.append(withIcon(el('h3', title), iconName));
  if (!items.length) {
    box.append(el('p', empty, { class: 'hint' }));
    return box;
  }
  const ul = el('ul', null, { class: 'mover-list' });
  items.forEach(([name, detail, amount, cls, mark]) => {
    const li = el('li');
    const text = el('div');
    text.append(withIcon(el('strong', name), mark ?? null), el('small', detail));
    li.append(text, el('span', amount, { class: cls ?? '' }));
    ul.append(li);
  });
  box.append(ul);
  return box;
}

async function renderWeekly() {
  els.weeklyBody.replaceChildren(el('p', _t('Rechne…'), { class: 'hint' }));
  const r = await weeklyReport();
  els.weeklyRange.textContent = _t('{0} – {1}', shortDate(r.from), shortDate(r.to));
  const body = [];

  const head = el('div', null, { class: 'weekly-value' });
  head.append(el('small', _t('Wert deiner Sammlung')), el('strong', euro.format(r.value)));
  if (r.base) {
    const diff = r.value - r.base.value;
    const pct = r.base.value > 0 ? (diff / r.base.value) * 100 : 0;
    head.append(el('span', _t('{0} ({1} %) seit {2}', signed(diff), `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}`,
      shortDate(new Date(`${r.base.day}T12:00:00`))), { class: diff >= 0 ? 'up' : 'down' }));
  } else {
    head.append(el('small', _t('Der Vergleich zur Vorwoche erscheint, sobald die App eine Woche Verlauf hat.'), { class: 'hint' }));
  }
  if (r.addedCopies) head.append(el('small', _t('Neu dazu: {0} · {1}', pl(r.addedCopies, 'Karte', 'Karten'), euro.format(r.addedValue))));
  body.push(head);

  body.push(weeklySection(_t('Gewinner'), 'trendUp', r.winners.map((m) => [m.name, `${euro.format(m.from)} → ${euro.format(m.to)}${m.qty > 1 ? ` · ${m.qty}×` : ''}`, `+${euro.format(m.diff)}`, 'up']),
    _t('Keine Karte ist teurer geworden.')));
  body.push(weeklySection(_t('Verlierer'), 'trendDown', r.losers.map((m) => [m.name, `${euro.format(m.from)} → ${euro.format(m.to)}${m.qty > 1 ? ` · ${m.qty}×` : ''}`, `−${euro.format(Math.abs(m.diff))}`, 'down']),
    _t('Keine Karte ist billiger geworden.')));
  body.push(weeklySection(_t('Wunschliste'), 'star', r.wish.map((w) => [
    w.name,
    w.hit && w.target != null ? _t('Wunschpreis {0} erreicht', euro.format(w.target)) : _t('vorher {0}', w.from != null ? euro.format(w.from) : '–'),
    w.to != null ? euro.format(w.to) : '–', 'up', w.hit ? 'bell' : null,
  ]), _t('Keine Wunschkarte ist günstiger geworden.')));
  if (r.sales) body.push(withIcon(el('p', _t('Diese Woche verkauft: {0} für {1}', pl(r.sales, 'Karte', 'Karten'), euro.format(r.soldFor)), { class: 'weekly-note' }), 'euro'));
  if (r.stale && r.hasCards) {
    const note = el('div', null, { class: 'weekly-note' });
    note.append(el('p', _t('Die Preise sind älter als drei Tage – aktualisiere sie für einen genauen Bericht.')),
      el('button', _t('Preise aktualisieren'), { type: 'button', id: 'weeklyUpdate' }));
    body.push(note);
  }
  els.weeklyBody.replaceChildren(...body);
}

function weeklyBannerDue() {
  if (load(WEEKLY_SEEN_KEY, '') === weekKey()) return false;
  const history = load(VALUE_HISTORY_KEY, []);
  const old = daysAgo(3);
  return Array.isArray(history) && history.some((p) => Array.isArray(p) && p[0] <= old);
}

function renderWeeklyBanner() {
  els.weeklyBanner.hidden = !weeklyBannerDue();
}

function openWeekly() {
  save(WEEKLY_SEEN_KEY, weekKey());
  renderWeeklyBanner();
  els.weeklyDialog.showModal();
  renderWeekly();
}

export function initWeekly() {
  if (!els.weeklyDialog) return;
  els.weeklyOpen.addEventListener('click', openWeekly);
  els.weeklyBannerOpen.addEventListener('click', openWeekly);
  els.weeklyBannerClose.addEventListener('click', () => {
    save(WEEKLY_SEEN_KEY, weekKey());
    renderWeeklyBanner();
  });
  els.weeklyClose.addEventListener('click', () => els.weeklyDialog.close());
  els.weeklyDialog.addEventListener('click', async (event) => {
    if (event.target === els.weeklyDialog) els.weeklyDialog.close();
    if (/** @type {HTMLInputElement} */ (event.target).id === 'weeklyUpdate') {
      /** @type {HTMLInputElement} */ (event.target).disabled = true;
      await updateAllPrices();
      renderWeekly();
    }
  });
  renderWeeklyBanner();
  if (!els.weeklyBanner.hidden) markNews('sammlung');
}
