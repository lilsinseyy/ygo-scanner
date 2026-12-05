import { _t, _tn, LOCALE } from './i18n.js';
import { el, els, errorText, euro, localDay, newId, pl, progressBar, targetClosest, toPrice } from './core.js';
import { withIcon } from './icons.js';
import { entryValue } from './collection.js';
import { markNews } from './nav.js';
import { wishCards } from './collection-list.js';
import { Events } from './events.js';
import { load } from './store.js';
import { showToast } from './toast.js';
import {
  euroWhole, getGoals, GOAL_TYPES, goalProgress, goalReached, MAX_GOALS, saveGoals,
} from './goals-data.js';
import { loadArchetypeCards, loadSetsInfo, ownedEntries, SETS_INFO_KEY, splitCode } from './sets.js';
import { getDecks } from './decks-data.js';

const CHEAP_PRICE = 1; // „günstig“ = bis 1 € (Cardmarket-Durchschnitt)
const VALUE_STEPS = [50, 100, 250, 500, 1000, 2500, 5000, 10000];
const CARD_STEPS = [50, 100, 250, 500, 1000, 2500, 5000];

/** @typedef {import('./goals-data.js').Goal} Goal */
/** @typedef {import('./goals-data.js').GoalProgress} GoalProgress */
/** @typedef {{ type: string, ref: string | number, name: string }} GoalDraft  Ziel vor dem Speichern */

/** @param {GoalDraft} goal */
function goalTitle(goal) {
  switch (goal.type) {
    case 'set': return _t('Set {0} komplett', goal.name ? `${goal.ref} – ${goal.name}` : goal.ref);
    case 'archetype': return _t('Alle „{0}“-Karten', goal.ref);
    case 'deck': return _t('Deck „{0}“ komplett', getDecks().find((d) => d.id === goal.ref)?.name ?? goal.name);
    case 'value': return _t('Sammlung {0} wert', euroWhole.format(Number(goal.ref)));
    default: return _t('{0} Karten sammeln', goal.ref);
  }
}

/* ---------- Erreichte Ziele (still im Hintergrund, ohne Netz) ---------- */

let goalCheckTimer = 0;
function scheduleGoalCheck() {
  clearTimeout(goalCheckTimer);
  goalCheckTimer = setTimeout(checkGoals, 900);
}

async function checkGoals() {
  const goals = getGoals();
  /** @type {Goal[]} */
  const reached = [];
  for (const goal of goals.filter((g) => !g.done)) {
    if (goalReached(await goalProgress(goal, { online: false }))) {
      goal.done = localDay();
      reached.push(goal);
    }
  }
  if (!reached.length) return;
  saveGoals(goals);
  navigator.vibrate?.([40, 60, 40, 60, 120]);
  showToast(_t('Ziel erreicht: {0}!', reached.map(goalTitle).join(', ')), { icon: 'trophy' });
  markNews('sammlung');
}

/* ---------- Vorschläge ---------- */

function goalSuggestions() {
  const goals = getGoals();
  /** @param {string} type @param {string | number} ref */
  const exists = (type, ref) => goals.some((g) => g.type === type && String(g.ref) === String(ref));
  const owned = ownedEntries();
  /** @type {GoalDraft[]} */
  const out = [];
  /** @type {Record<string, import('./sets.js').SetInfo>} */
  const sets = load(SETS_INFO_KEY, null)?.sets ?? {};
  /** @type {Map<string, Set<string>>} */
  const bySet = new Map();
  owned.forEach((e) => {
    const c = splitCode(e.code);
    if (c) bySet.set(c.prefix, (bySet.get(c.prefix) ?? new Set()).add(c.num));
  });
  const bestSet = [...bySet.entries()].filter(([p]) => !exists('set', p))
    .sort((a, b) => b[1].size / (sets[b[0]]?.total ?? 999) - a[1].size / (sets[a[0]]?.total ?? 999))[0];
  if (bestSet) out.push({ type: 'set', ref: bestSet[0], name: sets[bestSet[0]]?.name ?? '' });
  /** @type {Map<string, number>} */
  const arch = new Map();
  owned.filter((e) => e.archetype).forEach((e) => arch.set(e.archetype, (arch.get(e.archetype) ?? 0) + 1));
  const bestArch = [...arch.entries()].filter(([a]) => !exists('archetype', a)).sort((a, b) => b[1] - a[1])[0];
  if (bestArch) out.push({ type: 'archetype', ref: bestArch[0], name: '' });
  const deck = getDecks().find((d) => !exists('deck', d.id));
  if (deck) out.push({ type: 'deck', ref: deck.id, name: deck.name });
  const value = owned.reduce((s, e) => s + entryValue(e), 0);
  const nextValue = VALUE_STEPS.find((v) => v > value && !exists('value', v));
  if (nextValue) out.push({ type: 'value', ref: nextValue, name: '' });
  const cards = owned.reduce((s, e) => s + e.quantity, 0);
  const nextCards = CARD_STEPS.find((v) => v > cards && !exists('cards', v));
  if (nextCards) out.push({ type: 'cards', ref: nextCards, name: '' });
  return out.slice(0, 4);
}

/* ---------- Ziel anlegen ---------- */

/** @param {string} type @param {string} input @returns {Promise<GoalDraft>} */
async function resolveGoal(type, input) {
  const text = String(input ?? '').trim();
  if (type === 'value' || type === 'cards') {
    const n = Math.round(toPrice(text) ?? 0);
    if (n < 1) throw new Error(_t('Bitte eine Zahl größer als 0 eingeben.'));
    return { type, ref: n, name: '' };
  }
  if (type === 'deck') {
    const deck = getDecks().find((d) => d.id === text);
    if (!deck) throw new Error(_t('Bitte ein Deck wählen.'));
    return { type, ref: deck.id, name: deck.name };
  }
  if (!text) throw new Error(type === 'set' ? _t('Bitte einen Set-Code eingeben.') : _t('Bitte einen Archetyp eingeben.'));
  if (type === 'set') {
    const ref = text.toUpperCase().split(/\s|–|-/)[0];
    const info = (await loadSetsInfo())[ref];
    if (!info) throw new Error(_t('Set „{0}“ nicht gefunden.', ref));
    return { type, ref, name: info.name };
  }
  const cards = await loadArchetypeCards(text).catch(() => []);
  if (!cards.length) throw new Error(_t('Archetyp „{0}“ nicht gefunden – die Namen sind englisch, z. B. Blue-Eyes.', text));
  return { type, ref: text, name: '' };
}

/** @param {GoalDraft} goal */
function addGoal(goal) {
  const goals = getGoals();
  if (goals.some((g) => g.type === goal.type && String(g.ref) === String(goal.ref))) {
    showToast(_t('Dieses Ziel gibt es schon.'));
    return false;
  }
  if (goals.filter((g) => !g.done).length >= MAX_GOALS) {
    showToast(_t('Höchstens {0} Ziele gleichzeitig.', MAX_GOALS));
    return false;
  }
  saveGoals([...goals, { ...goal, id: newId(), done: null }]);
  showToast(_t('Neues Ziel: {0}', goalTitle(goal)), { icon: 'target' });
  els.goalForm.hidden = true;
  renderGoals();
  scheduleGoalCheck();
  return true;
}

/** @param {Event} event */
async function submitGoalForm(event) {
  event.preventDefault();
  const type = els.goalType.value;
  const input = type === 'deck' ? els.goalDeck.value : els.goalRef.value;
  els.goalError.textContent = '';
  els.goalAdd.disabled = true;
  try {
    if (addGoal(await resolveGoal(type, input))) els.goalRef.value = '';
  } catch (err) {
    els.goalError.textContent = errorText(err);
  } finally {
    els.goalAdd.disabled = false;
  }
}

function updateGoalForm() {
  const type = GOAL_TYPES[els.goalType.value];
  els.goalRef.hidden = type.input === 'deck';
  els.goalDeck.hidden = type.input !== 'deck';
  els.goalRef.inputMode = type.input === 'number' ? 'decimal' : 'text';
  els.goalRef.placeholder = type.placeholder?.() ?? '';
  els.goalError.textContent = '';
  const options = els.goalType.value === 'set'
    ? Object.entries(/** @type {Record<string, import('./sets.js').SetInfo>} */ (load(SETS_INFO_KEY, null)?.sets ?? {})).map(([code, s]) => [code, `${code} – ${s.name}`])
    : els.goalType.value === 'archetype'
      ? [...new Set(ownedEntries().map((e) => e.archetype).filter(Boolean))].sort().map((a) => [a, a])
      : [];
  els.goalOptions.replaceChildren(...options.map(([value, label]) => el('option', label, { value })));
  els.goalDeck.replaceChildren(...getDecks().map((d) => el('option', d.name, { value: d.id })));
  if (!getDecks().length) els.goalDeck.append(el('option', _t('Noch keine Decks'), { value: '' }));
}

/* ---------- Anzeige ---------- */

/** @type {string | null} */
let openGoalId = null;
let goalsRun = 0;

/** @param {Goal} goal @param {GoalProgress} p @returns {(string | { cheap: true, text: string })[]} */
function goalHints(goal, p) {
  /** @type {(string | { cheap: true, text: string })[]} */
  const hints = [];
  if (p.money) {
    if (!goalReached(p)) hints.push(_t('Noch {0} bis zum Ziel.', euro.format(p.total - p.have)));
    return hints;
  }
  if (!p.missing) {
    if (!goalReached(p) && goal.type === 'cards') hints.push(_t('Noch {0} bis zum Ziel.', pl(p.total - p.have, 'Karte', 'Karten')));
    return hints;
  }
  if (!p.missing.length) return hints;
  const cost = p.missing.reduce((s, c) => s + (c.price ?? 0) * c.need, 0);
  const missingCount = p.missing.reduce((s, c) => s + c.need, 0);
  hints.push(cost ? _t('Es fehlen {0} · ca. {1}', pl(missingCount, 'Karte', 'Karten'), euro.format(cost)) : _t('Es fehlen {0}', pl(missingCount, 'Karte', 'Karten')));
  const cheap = p.missing.flatMap((c) => (c.price != null && c.price <= CHEAP_PRICE ? [{ name: c.name, price: c.price }] : []))
    .sort((a, b) => a.price - b.price);
  if (cheap.length) {
    const names = cheap.slice(0, 3).map((c) => `${c.name} (${euro.format(c.price)})`).join(', ');
    hints.push({ cheap: true, text: _tn(cheap.length, 'Günstig zu haben: {0} fehlende Karte bis 1 € – {1}', 'Günstig zu haben: {0} fehlende Karten bis 1 € – {1}', names) });
  }
  return hints;
}

/** @param {Goal} goal @param {GoalProgress} p */
function renderGoalMissing(goal, p) {
  const ul = el('ul', null, { class: 'missing-list goal-missing' });
  [...(p.missing ?? [])].sort((a, b) => (a.price ?? 999) - (b.price ?? 999)).forEach((c) => {
    const li = el('li');
    const text = el('div');
    text.append(el('strong', c.need > 1 ? `${c.need}× ${c.name}` : c.name), el('small', [c.code, c.rarity].filter(Boolean).join(' · ')));
    li.append(text, el('span', c.price != null ? euro.format(c.price) : '–', { class: 'price' }),
      el('button', _t('+ Wunsch'), { type: 'button', 'data-goal-wish': String(c.id), 'data-goal': goal.id, 'aria-label': _t('{0} auf die Wunschliste', c.name) }));
    ul.append(li);
  });
  return ul;
}

/** @param {Goal} goal @param {GoalProgress | null | undefined} p  undefined = wird noch geladen */
function renderGoalRow(goal, p) {
  const li = el('li', null, { class: goal.done ? 'goal-row done' : 'goal-row', 'data-goal-row': goal.id });
  const head = el('div', null, { class: 'progress-head' });
  const amount = p ? (p.money ? `${euro.format(p.have)} / ${euroWhole.format(p.total)}` : `${p.have}/${p.total}`) : '…';
  head.append(withIcon(el('strong', goalTitle(goal)), goal.done ? 'trophy' : 'target'), el('small', amount),
    el('button', '✕', { type: 'button', class: 'goal-remove', 'data-goal-remove': goal.id, 'aria-label': _t('Ziel „{0}“ löschen', goalTitle(goal)) }));
  const done = goal.done ? 1 : 0;
  li.append(head, progressBar(p?.have ?? done, p?.total ?? done), ...goalRowHints(goal, p));
  if (p?.missing?.length) {
    const open = openGoalId === goal.id;
    const actions = el('div', null, { class: 'goal-actions' });
    actions.append(
      el('button', open ? _t('Fehlende ausblenden') : _t('Fehlende anzeigen'), { type: 'button', 'data-goal-open': goal.id, 'aria-expanded': String(open) }),
      el('button', _t('★ Alle auf Wunschliste'), { type: 'button', 'data-goal-wish-all': goal.id }),
    );
    li.append(actions);
    if (open) li.append(renderGoalMissing(goal, p));
  }
  return li;
}

// Hinweise unter dem Balken: erreicht am …, Ladefehler oder Tipps zum Fortschritt
/** @param {Goal} goal @param {GoalProgress | null | undefined} p */
function goalRowHints(goal, p) {
  /** @param {string} text */
  const hint = (text) => el('small', text, { class: 'goal-hint' });
  const hints = [];
  if (goal.done) hints.push(hint(_t('Erreicht am {0}', new Date(goal.done).toLocaleDateString(LOCALE))));
  if (p === null) hints.push(hint(_t('Daten konnten nicht geladen werden – bist du online?')));
  if (p) goalHints(goal, p).forEach((h) => hints.push(typeof h === 'string' ? hint(h) : withIcon(el('small', h.text, { class: 'goal-hint cheap' }), 'bulb')));
  return hints;
}

/** @type {Map<string, GoalProgress | null>} */
const goalCache = new Map();

export async function renderGoals() {
  if (!els.goalList) return;
  const run = ++goalsRun;
  const goals = getGoals();
  els.goalSuggest.replaceChildren(...goalSuggestions().map((s, i) => el('button', `+ ${goalTitle(s)}`, { type: 'button', 'data-goal-suggest': String(i) })));
  els.goalSuggest.hidden = !els.goalSuggest.children.length;
  els.goalEmpty.hidden = goals.length > 0;
  // erst sofort mit „…“ zeichnen, dann die Fortschritte nachreichen
  els.goalList.replaceChildren(...goals.map((g) => renderGoalRow(g, goalCache.get(g.id))));
  const results = await Promise.all(goals.map((g) => goalProgress(g).catch(() => null)));
  if (run !== goalsRun) return;
  goals.forEach((g, i) => goalCache.set(g.id, results[i]));
  const order = goals.map((g, i) => ({ g, p: results[i] }))
    .sort((a, b) => Number(Boolean(a.g.done)) - Number(Boolean(b.g.done)) || (b.p ? b.p.have / b.p.total : 0) - (a.p ? a.p.have / a.p.total : 0));
  els.goalList.replaceChildren(...order.map(({ g, p }) => renderGoalRow(g, p)));
  if (goals.some((g, i) => !g.done && goalReached(results[i]))) scheduleGoalCheck();
}

/** @param {Event} event */
function handleGoalClick(event) {
  const target = /** @type {HTMLButtonElement | null} */ (targetClosest(event, 'button'));
  if (!target) return;
  const { goalOpen, goalRemove, goalWishAll, goalWish, goalSuggest } = target.dataset;
  if (goalSuggest != null) {
    addGoal(goalSuggestions()[Number(goalSuggest)]);
  } else if (goalOpen) {
    openGoalId = openGoalId === goalOpen ? null : goalOpen;
    renderGoals();
  } else if (goalRemove) {
    const goal = getGoals().find((g) => g.id === goalRemove);
    if (goal && window.confirm(_t('Ziel „{0}“ löschen?', goalTitle(goal)))) {
      saveGoals(getGoals().filter((g) => g.id !== goalRemove));
      renderGoals();
    }
  } else if (goalWishAll) {
    wishCards(goalCache.get(goalWishAll)?.missing ?? []);
  } else if (goalWish) {
    const card = goalCache.get(target.dataset.goal ?? '')?.missing?.find((c) => String(c.id) === goalWish);
    if (card) wishCards([card]);
    target.disabled = true;
    target.textContent = '★';
  }
}

export function initGoals() {
  if (!els.goalList) return;
  els.goalType.replaceChildren(...Object.entries(GOAL_TYPES).map(([id, t]) => el('option', t.label(), { value: id })));
  els.goalNew.addEventListener('click', () => {
    els.goalForm.hidden = !els.goalForm.hidden;
    if (!els.goalForm.hidden) {
      updateGoalForm();
      loadSetsInfo().then(() => { if (els.goalType.value === 'set') updateGoalForm(); }).catch(() => {});
    }
  });
  els.goalType.addEventListener('change', updateGoalForm);
  els.goalForm.addEventListener('submit', submitGoalForm);
  els.goalSection.addEventListener('click', handleGoalClick);
  Events.on('collection:changed', scheduleGoalCheck);
}
