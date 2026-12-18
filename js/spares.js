import { _t, _tn } from './i18n.js';
import { el, els, euro, newId, pl, present, targetClosest } from './core.js';
import { withIcon } from './icons.js';
import { getCollection, MARKS, saveCollection, WISHLIST } from './collection.js';
import { markNews } from './nav.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { normalizeName } from './cardtext.js';
import { showToast } from './toast.js';
import { DECK_PARTS, getDecks } from './decks-data.js';

const SPARE_KEEP_KEY = 'ygo.spareKeep';
const spareKeep = () => (load(SPARE_KEEP_KEY, 1) === 3 ? 3 : 1);

// Wie oft brauchen deine Decks eine Karte höchstens? Schlüssel id:… und name:…
export function deckNeeds() {
  /** @type {Map<string, number>} */
  const needs = new Map();
  getDecks().forEach((deck) => {
    /** @type {Map<string, number>} */
    const inDeck = new Map();
    DECK_PARTS.forEach((part) => deck[part].forEach((c) => {
      [`id:${c.id}`, `name:${normalizeName(c.name)}`].forEach((k) => inDeck.set(k, (inDeck.get(k) ?? 0) + c.qty));
    }));
    inDeck.forEach((qty, k) => needs.set(k, Math.max(needs.get(k) ?? 0, qty)));
  });
  return needs;
}

// Einzelkarten (ohne Wunschliste, versiegelte Produkte und gegradete Karten) nach Karte gruppiert
export function spareGroups(collection = getCollection(), keep = spareKeep()) {
  const needs = deckNeeds();
  /** @type {Map<string, { key: string, name: string, entries: CollectionEntry[], total: number }>} */
  const groups = new Map();
  collection
    .filter((e) => e.collectionId !== WISHLIST && e.kind !== 'sealed' && !e.gradeCompany)
    .forEach((e) => {
      const key = Number.isInteger(e.cardId) ? `id:${e.cardId}` : `name:${normalizeName(e.name)}`;
      const g = groups.get(key) ?? { key, name: e.name, entries: [], total: 0 };
      g.entries.push(e);
      g.total += e.quantity;
      groups.set(key, g);
    });
  return [...groups.values()]
    .map((g) => {
      const need = Math.max(needs.get(g.key) ?? 0, needs.get(`name:${normalizeName(g.name)}`) ?? 0);
      const kept = Math.max(keep, need);
      const priced = g.entries.map((e) => e.price).filter(present);
      const price = priced.length ? Math.min(...priced) : null; // vorsichtig: das günstigste Exemplar
      /** @param {string} mark */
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
/** @typedef {ReturnType<typeof spareGroups>[number]} SpareGroup */

/** @param {CollectionEntry[]} collection @param {SpareGroup} group @param {string} mark  trade oder sell */
function markSpares(collection, group, mark) {
  /** @param {CollectionEntry[]} list */
  const sum = (list) => list.reduce((s, e) => s + e.quantity, 0);
  const same = sum(group.entries.filter((e) => e.mark === mark));
  const other = group.entries.filter((e) => e.mark && e.mark !== mark);
  let need = group.spare - same;
  if (need <= 0) return 0;
  /** @param {CollectionEntry[]} entries @param {number} count */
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

/** @param {string} mark */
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

/** @param {string} key @param {string} mark */
function markOneSpare(key, mark) {
  const collection = getCollection();
  const group = spareGroups(collection).find((g) => g.key === key);
  if (!group || !markSpares(collection, group, mark)) return;
  saveCollection(collection);
  showToast(_t('„{0}“: {1}', group.name, MARKS[mark]));
}

/* Große Sammlungen: nur eine Seite zeichnen (wie die Sammlungsliste), der Rest beim Herunterscrollen.
   Bei 7000 Karten waren es fast 3000 Zeilen – neu gebaut bei jeder Änderung, auch wenn niemand hinsah. */
const SPARE_PAGE = 60;
let sparesShown = SPARE_PAGE;
/** @type {SpareGroup[]} */
let spareRows = [];
/** @type {IntersectionObserver | null} */
let sparesObserver = null;

function renderSpares() {
  // versteckt (anderer Bereich offen): nichts zeichnen – beim Öffnen kommt view:shown
  if (!els.spareList || els.spareList.offsetParent === null) return;
  const keep = spareKeep();
  els.spareKeep.value = String(keep);
  const groups = spareGroups(undefined, keep);
  const copies = groups.reduce((s, g) => s + g.spare, 0);
  const value = groups.reduce((s, g) => s + (g.price ?? 0) * g.spare, 0);
  els.spareSummary.textContent = groups.length
    ? _t('{0} · {1} verschiedene · zusammen ca. {2}', pl(copies, 'Karte', 'Karten'), groups.length, euro.format(value))
    : _t('Keine doppelten Karten – alles wird gebraucht.');
  els.spareActions.hidden = !groups.length;
  spareRows = groups;
  els.spareList.replaceChildren();
  appendSpares(0, sparesShown);
}

/** @param {number} from @param {number} to */
function appendSpares(from, to) {
  sparesObserver?.disconnect();
  els.spareList.querySelector('.load-more')?.remove();
  const keep = spareKeep();
  els.spareList.append(...spareRows.slice(from, to).map((g) => spareItem(g, keep)));
  const rest = spareRows.length - to;
  if (rest <= 0) return;
  const more = el('li', null, { class: 'load-more' });
  more.append(el('button', _t('Weitere {0} anzeigen ({1} übrig)', Math.min(SPARE_PAGE, rest), rest), { type: 'button', 'data-spares-more': '' }));
  els.spareList.append(more);
  if ('IntersectionObserver' in window) {
    sparesObserver = new IntersectionObserver((items) => {
      if (items.some((i) => i.isIntersecting)) showMoreSpares();
    }, { rootMargin: '600px 0px' });
    sparesObserver.observe(more);
  }
}

function showMoreSpares() {
  const from = sparesShown;
  sparesShown += SPARE_PAGE;
  appendSpares(from, sparesShown);
}

/** @param {SpareGroup} g @param {number} keep */
function spareItem(g, keep) {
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
  return li;
}

export function initSpares() {
  if (!els.spareList) return;
  els.spareKeep.addEventListener('change', () => {
    save(SPARE_KEEP_KEY, Number(els.spareKeep.value) === 3 ? 3 : 1);
    sparesShown = SPARE_PAGE; // andere Liste: wieder mit der ersten Seite beginnen
    renderSpares();
  });
  els.spareMarkTrade.addEventListener('click', () => markAllSpares('trade'));
  els.spareMarkSell.addEventListener('click', () => markAllSpares('sell'));
  els.spareList.addEventListener('click', (event) => {
    if (targetClosest(event, '[data-spares-more]')) showMoreSpares();
    const button = targetClosest(event, 'button[data-spare]');
    if (button) markOneSpare(button.dataset.spare ?? '', button.dataset.mark ?? 'trade');
  });
  Events.on('collection:changed', renderSpares);
  Events.on('view:shown', renderSpares); // Decks können sich geändert haben
  renderSpares();
}
