/* =========================================================
   YGO Scanner – js/boosters.js
   Booster-Öffnungen: Kosten gegen Wert der gezogenen Karten,
   Trefferquoten je Seltenheit – und ein Kalender mit neuen Sets.
   Während eine Öffnung läuft, zählt jede Karte, die zur Sammlung
   kommt (Scan, Serien-Scan, Ordnerseite, manuell), als „gezogen“.
   ========================================================= */

import { _t, LOCALE } from './i18n.js';
import { el, els, Events, load, localDay, pl, save } from './core.js';
import { withIcon } from './icons.js';
import { clamp } from './camera.js';
import { apiGet } from './recognition.js';
import { euro, newId, toPrice, WISHLIST } from './collection.js';
import { showToast } from './ui.js';

export const OPENINGS_KEY = 'ygo.openings';

export function getOpenings() {
  const list = load(OPENINGS_KEY, []);
  return (Array.isArray(list) ? list : []).filter((o) => o && typeof o.set === 'string').map((o) => ({
    id: typeof o.id === 'string' ? o.id : newId(),
    set: o.set.slice(0, 120),
    packs: clamp(Number.parseInt(o.packs, 10) || 1, 1, 999),
    cost: toPrice(o.cost),
    start: typeof o.start === 'string' ? o.start : new Date().toISOString(),
    end: typeof o.end === 'string' ? o.end : null,
    pulls: (Array.isArray(o.pulls) ? o.pulls : []).filter((p) => p && typeof p.name === 'string').map((p) => ({
      name: p.name.slice(0, 120), code: String(p.code ?? '').slice(0, 20), rarity: String(p.rarity ?? '').slice(0, 60),
      price: toPrice(p.price), qty: clamp(Number.parseInt(p.qty, 10) || 1, 1, 999),
    })),
  }));
}
const saveOpenings = (list) => {
  save(OPENINGS_KEY, list.slice(-200));
  Events.emit('openings:changed');
};

// Wird beim Hinzufügen zur Sammlung aufgerufen
function recordPull(entry, qty = 1) {
  if (!entry || entry.kind === 'sealed' || entry.collectionId === WISHLIST) return;
  const list = getOpenings();
  const open = list.find((o) => !o.end);
  if (!open) return;
  open.pulls.push({ name: entry.name, code: entry.code, rarity: entry.rarity, price: entry.price, qty });
  saveOpenings(list);
  if (!els.boosterSection.hidden) renderBoosters();
}

function openingStats(o) {
  const value = o.pulls.reduce((s, p) => s + (p.price ?? 0) * p.qty, 0);
  const cards = o.pulls.reduce((s, p) => s + p.qty, 0);
  const rarities = new Map();
  o.pulls.forEach((p) => rarities.set(p.rarity || 'unbekannt', (rarities.get(p.rarity || 'unbekannt') ?? 0) + p.qty));
  const best = [...o.pulls].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0] ?? null;
  return { value, cards, rarities, best, profit: o.cost != null ? value - o.cost : null };
}

/* ---------- Anzeige ---------- */

const signedEuro = (v) => `${v >= 0 ? '+' : '−'}${euro.format(Math.abs(v))}`;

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
  const add = (s, upcoming) => {
    const li = el('li', null, { class: upcoming ? 'upcoming' : '' });
    const days = Math.round((Date.parse(`${s.date}T12:00:00`) - Date.parse(`${today}T12:00:00`)) / 86_400_000);
    li.append(el('div', null), el('small', upcoming ? (days === 0 ? _t('heute') : _t('in {0}', pl(days, 'Tag', 'Tagen'))) : _t('erschienen')));
    li.firstChild.append(el('strong', s.name), el('small', `${new Date(`${s.date}T12:00:00`).toLocaleDateString(LOCALE)} · ${s.code} · ${pl(s.total, 'Karte', 'Karten')}`));
    els.releaseList.append(li);
  };
  if (soon.length) els.releaseList.append(el('li', _t('Demnächst'), { class: 'cal-head' }));
  soon.forEach((s) => add(s, true));
  if (recent.length) els.releaseList.append(el('li', _t('Zuletzt erschienen'), { class: 'cal-head' }));
  recent.forEach((s) => add(s, false));
}

// Alle Sets mit Datum (für Kalender und Auswahl)
let setListPromise = null;
function loadSetList() {
  if (!setListPromise) {
    setListPromise = (async () => {
      const cached = load('ygo.setList', null);
      if (cached?.list && Date.now() - Date.parse(cached.updated) < 86_400_000) return cached.list;
      const raw = await apiGet('cardsets.php', {});
      if (!Array.isArray(raw)) return cached?.list ?? [];
      const list = raw.filter((s) => s?.set_name && s.tcg_date).map((s) => ({ name: s.set_name, code: s.set_code ?? '', date: s.tcg_date, total: s.num_of_cards ?? 0 }));
      save('ygo.setList', { updated: new Date().toISOString(), list });
      return list;
    })().catch((err) => { setListPromise = null; throw err; });
  }
  return setListPromise;
}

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

function handleBoosterClick(event) {
  const action = event.target.closest('[data-opening]')?.dataset.opening;
  const del = event.target.closest('[data-opening-delete]')?.dataset.openingDelete;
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
  Events.on('card:added', ({ entry, qty }) => recordPull(entry, qty));
  els.openingForm.addEventListener('submit', startOpening);
  els.boosterSection.addEventListener('click', handleBoosterClick);
}
