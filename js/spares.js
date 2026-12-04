/* =========================================================
   YGO Scanner – js/spares.js
   Doppelte Karten: was du öfter hast, als du brauchst.
   Behalten wird je Karte 1 Exemplar (oder ein Playset aus 3)
   bzw. so viele, wie dein größtes Deck davon braucht.
   Der Rest lässt sich mit einem Tipp als „Zum Tauschen“ oder
   „Zu verkaufen“ markieren – passende Einträge werden dafür geteilt.
   ========================================================= */

import { _t, _tn } from './i18n.js';
import { el, els, Events, load, pl, save } from './core.js';
import { withIcon } from './icons.js';
import { normalizeName } from './price.js';
import { euro, getCollection, MARKS, newId, saveCollection, WISHLIST } from './collection.js';
import { showToast } from './ui.js';
import { getDecks } from './decks.js';
import { markNews } from './nav.js';

const SPARE_KEEP_KEY = 'ygo.spareKeep';
const spareKeep = () => (load(SPARE_KEEP_KEY, 1) === 3 ? 3 : 1);

// Größter Bedarf je Karte in einem einzelnen Deck
export function deckNeeds() {
  const needs = new Map();
  getDecks().forEach((deck) => {
    const inDeck = new Map();
    ['main', 'extra', 'side'].forEach((part) => deck[part].forEach((c) => {
      [`id:${c.id}`, `name:${normalizeName(c.name)}`].forEach((k) => inDeck.set(k, (inDeck.get(k) ?? 0) + c.qty));
    }));
    inDeck.forEach((qty, k) => needs.set(k, Math.max(needs.get(k) ?? 0, qty)));
  });
  return needs;
}

// Einzelkarten (ohne Wunschliste, versiegelte Produkte und gegradete Karten) nach Karte gruppiert
export function spareGroups(collection = getCollection(), keep = spareKeep()) {
  const needs = deckNeeds();
  const groups = new Map();
  collection
    .filter((e) => e.collectionId !== WISHLIST && e.kind !== 'sealed' && !e.gradeCompany)
    .forEach((e) => {
      const key = Number.isInteger(e.cardId) ? `id:${e.cardId}` : `name:${normalizeName(e.name)}`;
      if (!groups.has(key)) groups.set(key, { key, name: e.name, entries: [], total: 0 });
      const g = groups.get(key);
      g.entries.push(e);
      g.total += e.quantity;
    });
  return [...groups.values()]
    .map((g) => {
      const need = Math.max(needs.get(g.key) ?? 0, needs.get(`name:${normalizeName(g.name)}`) ?? 0);
      const kept = Math.max(keep, need);
      const priced = g.entries.filter((e) => e.price != null);
      const price = priced.length ? Math.min(...priced.map((e) => e.price)) : null; // vorsichtig: das günstigste Exemplar
      const marked = (mark) => g.entries.filter((e) => e.mark === mark).reduce((s, e) => s + e.quantity, 0);
      const codes = [...new Set(g.entries.map((e) => e.code).filter(Boolean))];
      return { ...g, need, kept, spare: g.total - kept, price, codes, trade: marked('trade'), sell: marked('sell') };
    })
    .filter((g) => g.spare > 0)
    .sort((a, b) => (b.price ?? 0) * b.spare - (a.price ?? 0) * a.spare || a.name.localeCompare(b.name));
}

/* Markieren: so viele Exemplare wie überzählig bekommen die Markierung.
   Schon anders markierte Überzählige werden umgestellt, behaltene Exemplare bleiben unmarkiert;
   Einträge mit mehr Exemplaren werden dafür aufgeteilt. */
function markSpares(collection, group, mark) {
  const sum = (list) => list.reduce((s, e) => s + e.quantity, 0);
  const same = sum(group.entries.filter((e) => e.mark === mark));
  const other = group.entries.filter((e) => e.mark && e.mark !== mark);
  let need = group.spare - same;
  if (need <= 0) return 0;
  const take = (entries, count) => {
    let left = count;
    for (const entry of entries) {
      if (left <= 0) break;
      const real = collection.find((e) => e.id === entry.id);
      if (!real) continue;
      if (real.quantity <= left) {
        real.mark = mark;
        left -= real.quantity;
      } else {
        real.quantity -= left;
        collection.splice(collection.indexOf(real) + 1, 0, { ...real, id: newId(), quantity: left, mark });
        left = 0;
      }
    }
    return count - left;
  };
  // unmarkierte nur, soweit sie wirklich überzählig sind – die günstigsten zuerst
  const free = group.entries.filter((e) => !e.mark).sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
  const fromFree = take(free, Math.min(need, Math.max(0, group.spare - same - sum(other))));
  need -= fromFree;
  return fromFree + take(other, need);
}

function markAllSpares(mark) {
  const collection = getCollection();
  const groups = spareGroups(collection);
  const count = groups.reduce((sum, g) => sum + markSpares(collection, g, mark), 0);
  if (!count) {
    showToast(_t('Schon alles markiert.'));
    return;
  }
  saveCollection(collection);
  showToast(_tn(count, '{0} Karte markiert: {1}', '{0} Karten markiert: {1}', MARKS[mark]));
  markNews('sammlung');
}

function markOneSpare(key, mark) {
  const collection = getCollection();
  const group = spareGroups(collection).find((g) => g.key === key);
  if (!group || !markSpares(collection, group, mark)) return;
  saveCollection(collection);
  showToast(_t('„{0}“: {1}', group.name, MARKS[mark]));
}

function renderSpares() {
  if (!els.spareList) return;
  const keep = spareKeep();
  els.spareKeep.value = String(keep);
  const groups = spareGroups(undefined, keep);
  els.spareList.replaceChildren();
  const copies = groups.reduce((s, g) => s + g.spare, 0);
  const value = groups.reduce((s, g) => s + (g.price ?? 0) * g.spare, 0);
  els.spareSummary.textContent = groups.length
    ? _t('{0} · {1} verschiedene · zusammen ca. {2}', pl(copies, 'Karte', 'Karten'), groups.length, euro.format(value))
    : _t('Keine doppelten Karten – alles wird gebraucht.');
  els.spareActions.hidden = !groups.length;
  groups.forEach((g) => {
    const li = el('li', null, { class: 'spare-item' });
    const text = el('div');
    const done = Math.max(g.trade, g.sell) >= g.spare;
    text.append(
      el('strong', `${g.spare}× ${g.name}`),
      el('small', [
        g.codes.slice(0, 2).join(', '),
        g.need > keep ? _t('du hast {0}, ein Deck braucht {1}', g.total, g.need) : _t('du hast {0}, behältst {1}', g.total, g.kept),
      ].filter(Boolean).join(' · ')),
    );
    if (done) text.append(el('small', g.trade >= g.spare ? `✓ ${MARKS.trade}` : `✓ ${MARKS.sell}`, { class: 'spare-done' }));
    const actions = el('div', null, { class: 'spare-buttons' });
    actions.append(
      el('button', '⇄', { type: 'button', 'data-spare': g.key, 'data-mark': 'trade', title: MARKS.trade, 'aria-label': `${MARKS.trade}: ${g.name}`, 'aria-pressed': String(g.trade >= g.spare) }),
      withIcon(el('button', null, { type: 'button', 'data-spare': g.key, 'data-mark': 'sell', title: MARKS.sell, 'aria-label': `${MARKS.sell}: ${g.name}`, 'aria-pressed': String(g.sell >= g.spare) }), 'euro'),
    );
    li.append(text, el('span', g.price != null ? euro.format(g.price * g.spare) : '–', { class: 'mover-value' }), actions);
    els.spareList.append(li);
  });
}

export function initSpares() {
  if (!els.spareList) return;
  els.spareKeep.addEventListener('change', () => {
    save(SPARE_KEEP_KEY, Number(els.spareKeep.value) === 3 ? 3 : 1);
    renderSpares();
  });
  els.spareMarkTrade.addEventListener('click', () => markAllSpares('trade'));
  els.spareMarkSell.addEventListener('click', () => markAllSpares('sell'));
  els.spareList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-spare]');
    if (button) markOneSpare(button.dataset.spare, button.dataset.mark);
  });
  Events.on('collection:changed', renderSpares);
  Events.on('view:shown', renderSpares); // Decks können sich geändert haben
  renderSpares();
}
