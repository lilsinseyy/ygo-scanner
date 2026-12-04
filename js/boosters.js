import { _t, LOCALE } from './i18n.js';
import { el, els, euro, loadOnce, localDay, newId, pl, targetClosest, toPrice } from './core.js';
import { withIcon } from './icons.js';
import { WISHLIST } from './collection.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { apiGet } from './cardapi.js';
import { showToast } from './toast.js';
import { getOpenings, saveOpenings } from './openings.js';

// Wird beim Hinzufügen zur Sammlung aufgerufen
/** @param {CollectionEntry} entry */
function recordPull(entry, qty = 1) {
  if (!entry || entry.kind === 'sealed' || entry.collectionId === WISHLIST) return;
  const list = getOpenings();
  const open = list.find((o) => !o.end);
  if (!open) return;
  open.pulls.push({ name: entry.name, code: entry.code, rarity: entry.rarity, price: entry.price, qty });
  saveOpenings(list);
  if (!els.boosterSection.hidden) renderBoosters();
}

/** @typedef {ReturnType<typeof getOpenings>[number]} Opening */

/** @param {Opening} o */
function openingStats(o) {
  const value = o.pulls.reduce((s, p) => s + (p.price ?? 0) * p.qty, 0);
  const cards = o.pulls.reduce((s, p) => s + p.qty, 0);
  /** @type {Map<string, number>} */
  const rarities = new Map();
  o.pulls.forEach((p) => rarities.set(p.rarity || 'unbekannt', (rarities.get(p.rarity || 'unbekannt') ?? 0) + p.qty));
  const best = [...o.pulls].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0] ?? null;
  return { value, cards, rarities, best, profit: o.cost != null ? value - o.cost : null };
}

/** @param {number} v */
const signedEuro = (v) => `${v >= 0 ? '+' : '−'}${euro.format(Math.abs(v))}`;

/** @param {Opening} o @param {boolean} live  läuft gerade */
function renderOpening(o, live) {
  const st = openingStats(o);
  const box = el('div', null, { class: `opening${live ? ' live' : ''}` });
  const head = el('div', null, { class: 'opening-head' });
  head.append(el('strong', o.set, { class: live ? 'live' : '' }),
    el('small', `${new Date(o.start).toLocaleDateString(LOCALE)} · ${pl(o.packs, 'Booster', 'Booster')}${o.cost != null ? _t(' für {0}', euro.format(o.cost)) : ''}`));
  box.append(head);
  const nums = el('div', null, { class: 'opening-nums' });
  nums.append(
    el('span', `${pl(st.cards, 'Karte', 'Karten')}`),
    el('span', _t('Wert {0}', euro.format(st.value))),
    el('span', st.profit != null ? signedEuro(st.profit) : '–', { class: st.profit == null ? '' : st.profit >= 0 ? 'up' : 'down' }),
  );
  box.append(nums);
  if (st.best?.price) box.append(withIcon(el('small', _t('Bester Zug: {0}{1} – {2}', st.best.name, st.best.rarity ? ` (${st.best.rarity})` : '', euro.format(st.best.price))), 'star'));
  if (st.rarities.size) {
    const ul = el('ul', null, { class: 'rarity-list' });
    [...st.rarities.entries()].filter(([r]) => r !== 'Common').sort((a, b) => a[1] - b[1]).forEach(([rarity, n]) => {
      ul.append(el('li', _t('{0}: {1}× · etwa 1 pro {2} {3}', rarity, n, Math.max(1, Math.round(o.packs / n)), o.packs / n >= 2 ? _t('Booster') : _t('Booster'))));
    });
    if (ul.childElementCount) box.append(ul);
  }
  if (live) {
    box.append(el('small', _t('Scanne jetzt die gezogenen Karten (am schnellsten mit Serien-Scan oder Ordnerseite) – alles, was zur Sammlung kommt, zählt hier mit.'), { class: 'hint' }));
    const actions = el('div', null, { class: 'opening-actions' });
    actions.append(el('button', _t('Öffnung beenden'), { type: 'button', 'data-opening': 'end', class: 'primary' }),
      el('button', _t('Verwerfen'), { type: 'button', 'data-opening': 'discard' }));
    box.append(actions);
  } else {
    box.append(el('button', '✕', { type: 'button', 'data-opening-delete': o.id, class: 'opening-delete', 'aria-label': _t('Öffnung {0} löschen', o.set) }));
  }
  return box;
}

async function renderCalendar() {
  els.releaseList.replaceChildren(el('li', _t('Lade Erscheinungstermine…'), { class: 'empty' }));
  /** @type {{ name: string, code: string, date: string, total: number }[]} */
  let list;
  try {
    list = await loadSetList();
  } catch {
    els.releaseList.replaceChildren(el('li', _t('Termine konnten nicht geladen werden – bist du online?'), { class: 'empty' }));
    return;
  }
  const today = localDay();
  const soon = list.filter((s) => s.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  const recent = list.filter((s) => s.date < today).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  els.releaseList.replaceChildren();
  /** @param {(typeof list)[number]} s @param {boolean} upcoming */
  const add = (s, upcoming) => {
    const li = el('li', null, { class: upcoming ? 'upcoming' : '' });
    const days = Math.round((Date.parse(`${s.date}T12:00:00`) - Date.parse(`${today}T12:00:00`)) / 86_400_000);
    const text = el('div');
    li.append(text, el('small', upcoming ? (days === 0 ? _t('heute') : _t('in {0}', pl(days, 'Tag', 'Tagen'))) : _t('erschienen')));
    text.append(el('strong', s.name), el('small', `${new Date(`${s.date}T12:00:00`).toLocaleDateString(LOCALE)} · ${s.code} · ${pl(s.total, 'Karte', 'Karten')}`));
    els.releaseList.append(li);
  };
  if (soon.length) els.releaseList.append(el('li', _t('Demnächst'), { class: 'cal-head' }));
  soon.forEach((s) => add(s, true));
  if (recent.length) els.releaseList.append(el('li', _t('Zuletzt erschienen'), { class: 'cal-head' }));
  recent.forEach((s) => add(s, false));
}

// Alle Sets mit Datum (für Kalender und Auswahl)
const loadSetList = loadOnce(async () => {
  const cached = load('ygo.setList', null);
  if (cached?.list && Date.now() - Date.parse(cached.updated) < 86_400_000) return cached.list;
  const raw = await apiGet('cardsets.php', {});
  if (!Array.isArray(raw)) return cached?.list ?? [];
  const list = raw.filter((s) => s?.set_name && s.tcg_date).map((s) => ({ name: s.set_name, code: s.set_code ?? '', date: s.tcg_date, total: s.num_of_cards ?? 0 }));
  save('ygo.setList', { updated: new Date().toISOString(), list });
  return list;
});

function renderBoosters() {
  if (!els.boosterSection) return;
  const list = getOpenings();
  const live = list.find((o) => !o.end);
  els.openingLive.replaceChildren();
  els.openingForm.hidden = Boolean(live);
  if (live) els.openingLive.append(renderOpening(live, true));
  const done = list.filter((o) => o.end).reverse();
  els.openingHistory.replaceChildren();
  els.openingHistoryTitle.hidden = !done.length;
  if (done.length) {
    const cost = done.reduce((s, o) => s + (o.cost ?? 0), 0);
    const value = done.reduce((s, o) => s + openingStats(o).value, 0);
    const packs = done.reduce((s, o) => s + o.packs, 0);
    els.openingHistory.append(el('p', _t('Insgesamt {0} geöffnet · bezahlt {1} · gezogen {2} · {3}', pl(packs, 'Booster', 'Booster'), euro.format(cost), euro.format(value), signedEuro(value - cost)), { class: `opening-total ${value - cost >= 0 ? 'up' : 'down'}` }));
    done.forEach((o) => els.openingHistory.append(renderOpening(o, false)));
  }
}

async function fillSetSuggestions() {
  try {
    const list = await loadSetList();
    const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 400);
    els.openingSets.replaceChildren(...sorted.map((s) => el('option', null, { value: s.name })));
  } catch { /* ohne Vorschläge */ }
}

/** @param {Event} event */
function startOpening(event) {
  event.preventDefault();
  const set = els.openingSet.value.trim();
  if (!set) {
    els.openingSet.focus();
    return;
  }
  const list = getOpenings();
  if (list.some((o) => !o.end)) return;
  list.push({ id: newId(), set, packs: Number.parseInt(els.openingPacks.value, 10) || 1, cost: toPrice(els.openingCost.value), start: new Date().toISOString(), end: null, pulls: [] });
  saveOpenings(list);
  els.openingForm.reset();
  renderBoosters();
  showToast(_t('Öffnung „{0}“ läuft – jetzt die Karten scannen.', set), { icon: 'box' });
}

/** @param {Event} event */
function handleBoosterClick(event) {
  const action = targetClosest(event, '[data-opening]')?.dataset.opening;
  const del = targetClosest(event, '[data-opening-delete]')?.dataset.openingDelete;
  let list = getOpenings();
  if (action === 'end') {
    const o = list.find((x) => !x.end);
    if (!o) return;
    o.end = new Date().toISOString();
    saveOpenings(list);
    const st = openingStats(o);
    showToast(st.profit != null ? _t('Öffnung beendet: {0}', signedEuro(st.profit)) : _t('Öffnung beendet.'), { icon: 'box' });
  } else if (action === 'discard') {
    if (!window.confirm(_t('Laufende Öffnung verwerfen? (Die Karten bleiben in deiner Sammlung.)'))) return;
    saveOpenings(list.filter((x) => x.end));
  } else if (del) {
    if (!window.confirm(_t('Diese Öffnung aus der Liste löschen?'))) return;
    list = list.filter((x) => x.id !== del);
    saveOpenings(list);
  } else {
    return;
  }
  renderBoosters();
}

export function showBoosters() {
  renderBoosters();
  renderCalendar();
  fillSetSuggestions();
}

export function initBoosters() {
  Events.on('view:shown', ({ view }) => { if (view === 'booster') showBoosters(); });
  Events.on('card:added', ({ entry, qty }) => recordPull(entry, qty));
  els.openingForm.addEventListener('submit', startOpening);
  els.boosterSection.addEventListener('click', handleBoosterClick);
}
