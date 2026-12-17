import { _t } from './i18n.js';
import { clamp, CONFIG, el, els, euro, progressBar, targetClosest } from './core.js';
import { emptyState, withIcon } from './icons.js';
import { getCollection, sameCard, WISHLIST } from './collection.js';
import { isPhoto, PhotoDB } from './photos.js';
import { entryPicture } from './cardimages.js';
import { CardViewer } from './cardview.js';
import { renderGoals } from './goals.js';
import { collectorMedals, renderCollector } from './collector.js';
import { renderValueView } from './values.js';
import { medalList } from './medals.js';
import { aceEntryId, gameBadges } from './rewards.js';
import { binderStyle, pocketFx, renderBinderStylePicker } from './sleeves.js';
import { isBinderClosed } from './binder-lid.js';
import { filteredCollection, wishCards } from './collection-list.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { apiGet } from './cardapi.js';
import { foilOf, normalizeName } from './cardtext.js';
import { showToast } from './toast.js';
import {
  loadArchetypeCards, loadSetCards, loadSetsInfo, ownedEntries, ownedSetNums, setCardsCache,
  splitCode,
} from './sets.js';

const BINDER_PAGE = 9;

let collectionView = 'list';
let binderPage = 0;
/** @type {string | null} */
let openSetCode = null;

/* Ansicht umschalten */

/** @param {string} view  list, binder, progress oder value */
function showCollectionView(view) {
  collectionView = view;
  /** @type {[string, HTMLElement][]} */ ([['list', els.viewList], ['binder', els.viewBinder], ['progress', els.viewProgress], ['value', els.viewValue]])
    .forEach(([name, button]) => button.setAttribute('aria-pressed', String(name === view)));
  els.collectionList.hidden = view !== 'list';
  els.binderView.hidden = view !== 'binder';
  els.progressView.hidden = view !== 'progress';
  els.valueView.hidden = view !== 'value';
  els.collectionFilters.hidden = view === 'progress' || view === 'value';
  refreshBinder();
}

function refreshBinder() {
  if (!els.binderView) return;
  if (collectionView === 'binder') renderBinder();
  if (collectionView === 'progress') renderProgress();
  if (collectionView === 'value') renderValueView();
}

/* Ordner: 9 Karten pro Seite, eigene Fotos */

let binderRenderSeq = 0;

export async function renderBinder() {
  const list = filteredCollection();
  const pages = Math.max(1, Math.ceil(list.length / BINDER_PAGE));
  binderPage = clamp(binderPage, 0, pages - 1);
  els.binderPageLabel.textContent = _t('Seite {0} / {1}', binderPage + 1, pages);
  updatePager(pages);

  const slots = list.slice(binderPage * BINDER_PAGE, (binderPage + 1) * BINDER_PAGE);
  const grid = els.binderGrid;
  const seq = ++binderRenderSeq;
  const look = binderStyle();
  grid.className = `binder-grid sleeve-host sleeve-${look.sleeve}`;
  els.binderView.dataset.cover = look.cover;
  if (els.binderStyleBox?.open) renderBinderStylePicker();
  const photos = await Promise.all(slots.map(async (e) => {
    const own = await PhotoDB.get(e.id).catch(() => null);
    return (await entryPicture(e, own, scheduleBinderRefresh)).src;
  }));
  // erst wenn alle Bilder da sind, die Seite in einem Rutsch tauschen – vorher bleibt die
  // alte stehen (eine kurz leere Seite ließ den Inhalt darunter nach oben springen)
  if (seq !== binderRenderSeq) return;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < BINDER_PAGE; i++) {
    const e = slots[i];
    const pocket = el('div', null, { class: 'pocket' });
    if (e) {
      pocket.dataset.id = e.id;
      const photo = photos[i];
      if (isPhoto(photo)) {
        pocket.append(el('img', null, { src: photo, alt: e.name, loading: 'lazy' }));
        const foil = foilOf(e.rarity);
        if (foil !== 'plain') pocket.append(el('span', null, { class: 'pocket-foil', 'data-foil': foil, 'aria-hidden': 'true' }));
      } else {
        pocket.classList.add('no-photo');
        // Mini-Karte: Name oben, Code darunter, unten nur das Kamerasymbol (Text passte nicht in die Tasche)
        pocket.append(el('strong', e.name), el('small', e.code || ''), withIcon(el('span', null, { class: 'add-photo', role: 'img', 'aria-label': _t('Foto hinzufügen') }), 'camera'));
      }
      if (e.quantity > 1) pocket.append(el('span', `×${e.quantity}`, { class: 'pocket-qty' }));
      if (e.grading) pocket.append(el('span', _t('PSA ≤{0}', e.grading.ceiling), { class: 'pocket-grade' }));
      if (e.id === aceEntryId()) {
        pocket.classList.add('ace');
        pocket.append(withIcon(el('span', _t('Ass'), { class: 'pocket-ace' }), 'crown'));
      }
      pocket.append(pocketFx());
    } else {
      pocket.classList.add('empty');
    }
    frag.append(pocket);
  }
  if (!list.length) frag.append(el('p', _t('Noch keine Karten in dieser Ansicht.'), { class: 'hint binder-empty' }));
  frag.append(binderRings());
  // der Deckel (zugeklappt oder gerade in Bewegung) bleibt auf der neuen Seite liegen
  const lid = grid.querySelector('.binder-lid');
  if (lid) frag.append(lid);
  grid.replaceChildren(frag);
}

// Blättern nur im aufgeschlagenen Ordner
function updatePager(pages = Math.max(1, Math.ceil(filteredCollection().length / BINDER_PAGE))) {
  els.binderPrev.disabled = isBinderClosed() || binderPage === 0;
  els.binderNext.disabled = isBinderClosed() || binderPage >= pages - 1;
}

// Ordnerringe am linken Rand (die Seite hängt darin; beim Umblättern bleiben sie stehen)
function binderRings() {
  const rings = el('div', null, { class: 'binder-rings', 'aria-hidden': 'true' });
  for (let i = 0; i < 3; i++) rings.append(el('span'));
  return rings;
}

// Nachgeladene offizielle Bilder: Seite einmal gesammelt neu zeichnen
let binderRefreshTimer = 0;
function scheduleBinderRefresh() {
  clearTimeout(binderRefreshTimer);
  binderRefreshTimer = setTimeout(() => {
    if (binderFlipping) { scheduleBinderRefresh(); return; }
    if (!els.binderView.hidden) renderBinder();
  }, 400);
}

/* Umblättern: Die alte Seite dreht sich wie ein Blatt im Ordner weg,
   darunter liegt schon die neue. Nur Drehen/Ausblenden → flüssig. */
export let binderFlipping = false;

/** @param {number} dir  1 vor, -1 zurück */
export async function turnBinderPage(dir) {
  const pages = Math.max(1, Math.ceil(filteredCollection().length / BINDER_PAGE));
  const target = binderPage + dir;
  if (binderFlipping || isBinderClosed() || target < 0 || target >= pages) return;
  const grid = els.binderGrid;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (calm || typeof grid.animate !== 'function' || grid.hidden || !grid.offsetWidth) {
    binderPage = target;
    renderBinder();
    return;
  }
  binderFlipping = true;
  const forward = dir > 0;

  // Blatt = Kopie der jetzigen Seite (vorne) + Rückseite der Hülle (hinten)
  const leaf = el('div', null, { class: 'binder-leaf', 'aria-hidden': 'true' });
  const front = /** @type {HTMLElement} */ (grid.cloneNode(true));
  front.removeAttribute('id');
  front.querySelector('.binder-rings')?.remove();
  front.querySelector('.binder-lid')?.remove();
  front.classList.add('leaf-front');
  front.append(el('div', null, { class: 'leaf-shade' }));
  leaf.append(front, el('div', null, { class: 'leaf-back' }));
  Object.assign(leaf.style, {
    top: `${grid.offsetTop}px`, left: `${grid.offsetLeft}px`, width: `${grid.offsetWidth}px`, height: `${grid.offsetHeight}px`,
    transformOrigin: forward ? 'left center' : 'right center',
  });
  grid.parentElement?.append(leaf);

  binderPage = target;
  await renderBinder();

  /** @type {KeyframeAnimationOptions} */
  const timing = { duration: 700, easing: 'cubic-bezier(.4,.05,.25,1)', fill: 'forwards' };
  // Das Blatt hebt sich zuerst an der freien Kante, wölbt sich in der Mitte (leicht schräg) und legt sich ab
  const s = forward ? -1 : 1;
  const turn = leaf.animate([
    { transform: 'perspective(1600px) rotateY(0deg)' },
    { transform: `perspective(1600px) rotateY(${s * 25}deg) skewY(${s * -2}deg) translateZ(8px)`, offset: 0.2 },
    { transform: `perspective(1600px) rotateY(${s * 95}deg) skewY(${s * -4}deg) translateZ(20px)`, offset: 0.55 },
    { transform: `perspective(1600px) rotateY(${s * 160}deg) skewY(${s * -1.5}deg) translateZ(6px)`, offset: 0.85 },
    { transform: `perspective(1600px) rotateY(${s * 180}deg)` },
  ], timing);
  leaf.querySelector('.leaf-shade')?.animate([{ opacity: 0 }, { opacity: 0.5, offset: 0.5 }, { opacity: 0 }], timing);
  grid.animate([{ filter: 'brightness(0.55)' }, { filter: 'brightness(1)' }], { duration: 700, easing: 'ease-out' });
  // am Ende sanft ausblenden statt hart verschwinden
  // Vorder- und Rückseite selbst umschalten, statt sich nur auf „backface-visibility“ zu
  // verlassen: manche Handys zeigen sonst Text der Vorderseite gespiegelt am Rand
  front.animate([{ opacity: 1 }, { opacity: 1, offset: 0.48 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], timing);
  leaf.querySelector('.leaf-back')?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.52 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], timing);
  try {
    await turn.finished;
  } catch {
    /* abgebrochen – egal */
  }
  leaf.remove();
  binderFlipping = false;
}

// Großansicht: mit den Pfeilen durch die Karten des Ordners blättern (in Ordner-Reihenfolge)
/** @param {Event} event */
function handleBinderClick(event) {
  const pocket = targetClosest(event, '.pocket[data-id]');
  if (!pocket) return;
  const list = filteredCollection();
  const entry = list.find((e) => e.id === pocket.dataset.id);
  if (entry) CardViewer.open(entry, { list, onLeave: showPageOf, sleeve: binderStyle().sleeve });
}

// Nach dem Blättern in der Großansicht die Ordnerseite der zuletzt angesehenen Karte aufschlagen
/** @param {CollectionEntry} entry */
function showPageOf(entry) {
  const index = filteredCollection().findIndex((e) => e.id === entry.id);
  const page = Math.floor(index / BINDER_PAGE);
  if (index < 0 || page === binderPage) return;
  binderPage = page;
  renderBinder();
}

/* Fortschritt je Set und Archetyp */

async function renderProgress() {
  const owned = ownedEntries();
  renderCollector();
  renderGoals();
  renderBadges();

  // Sets
  /** @type {Map<string, Set<string>>} */
  const bySet = new Map();
  owned.forEach((e) => {
    const c = splitCode(e.code);
    if (!c) return;
    const nums = bySet.get(c.prefix) ?? new Set();
    nums.add(c.num);
    bySet.set(c.prefix, nums);
  });
  els.setProgress.replaceChildren();
  if (!bySet.size) {
    els.setProgress.append(emptyState(_t('Noch keine Karten mit Set-Code (z. B. LOB-DE005).'), 'target', { label: _t('Karte scannen'), goto: 'scan' }));
  } else {
    /** @type {Record<string, import('./sets.js').SetInfo>} */
    let sets = {};
    try {
      sets = await loadSetsInfo();
    } catch {
      els.setProgress.append(el('li', _t('Set-Daten konnten nicht geladen werden – bist du online?'), { class: 'empty' }));
    }
    [...bySet.entries()]
      .map(([prefix, nums]) => ({ prefix, owned: nums.size, info: sets[prefix] }))
      .sort((a, b) => (b.info ? b.owned / b.info.total : 0) - (a.info ? a.owned / a.info.total : 0))
      .forEach(({ prefix, owned: count, info }) => {
        const li = el('li', null, { class: 'progress-row' });
        const head = el('button', null, { type: 'button', 'data-set': prefix, 'aria-expanded': String(openSetCode === prefix) });
        head.append(el('strong', prefix), el('span', info?.name ?? _t('unbekanntes Set')),
          el('small', info ? `${Math.min(count, info.total)}/${info.total}` : `${count}`));
        li.append(head, progressBar(count, info?.total ?? 0));
        if (openSetCode === prefix) li.append(el('div', _t('Lade fehlende Karten …'), { class: 'missing-box', id: 'missingBox' }));
        els.setProgress.append(li);
      });
    if (openSetCode && sets[openSetCode]) renderMissing(openSetCode, sets[openSetCode], bySet.get(openSetCode) ?? new Set());
  }

  renderArchetypes(owned);
}

/** @param {string} prefix @param {import('./sets.js').SetInfo} info @param {Set<string>} ownedNums */
async function renderMissing(prefix, info, ownedNums) {
  const box = document.getElementById('missingBox');
  if (!box) return;
  let cards;
  try {
    cards = await loadSetCards(prefix, info);
  } catch {
    box.textContent = _t('Fehlende Karten konnten nicht geladen werden.');
    return;
  }
  const missing = cards.filter((c) => !ownedNums.has(c.num));
  box.replaceChildren();
  const cost = missing.reduce((sum, c) => sum + (c.price ?? 0), 0);
  const top = el('div', null, { class: 'missing-head' });
  top.append(missing.length ? el('small', _t('{0} fehlen · ca. {1}', missing.length, euro.format(cost))) : withIcon(el('small', _t('Set komplett!')), 'trophy'));
  if (missing.length) top.append(el('button', _t('★ Alle auf Wunschliste'), { type: 'button', 'data-wish-all': prefix }));
  const mode = el('div', null, { class: 'segmented set-mode', role: 'group', 'aria-label': _t('Ansicht') });
  [['stamps', _t('Stempelkarte')], ['missing', _t('Nur fehlende')]].forEach(([id, label]) => {
    mode.append(el('button', label, { type: 'button', 'data-set-mode': id, 'aria-pressed': String(setBoxMode === id) }));
  });
  box.append(top, mode);
  if (setBoxMode === 'stamps') {
    box.append(stampCard(cards, ownedNums));
    return;
  }
  if (!missing.length) return;
  const ul = el('ul', null, { class: 'missing-list' });
  missing.forEach((c) => {
    const li = el('li');
    const text = el('div');
    text.append(el('strong', c.name), el('small', [c.code, c.rarity].filter(Boolean).join(' · ')));
    li.append(text, el('span', c.price != null ? euro.format(c.price) : '–', { class: 'price' }),
      el('button', _t('+ Wunsch'), { type: 'button', 'data-wish': c.num, 'aria-label': _t('{0} auf die Wunschliste', c.name) }));
    ul.append(li);
  });
  box.append(ul);
}

/* Stempelkarte: alle Karten eines Sets als Raster – fehlende blass, Tippen setzt sie auf die Wunschliste */

const SET_BOX_MODE_KEY = 'ygo.setBoxMode';
let setBoxMode = load(SET_BOX_MODE_KEY, 'stamps') === 'missing' ? 'missing' : 'stamps';
/** @param {number} id */
const SMALL_IMAGE_URL = (id) => `https://images.ygoprodeck.com/images/cards_small/${id}.jpg`;

/** @param {import('./sets.js').SetCard[]} cards @param {Set<string>} ownedNums */
function stampCard(cards, ownedNums) {
  const wished = getCollection().filter((e) => e.collectionId === WISHLIST);
  const grid = el('div', null, { class: 'stamp-grid' });
  cards.forEach((c) => {
    const owned = ownedNums.has(c.num);
    const onWish = !owned && wished.some((e) => sameCard(e, { name: c.name, cardId: c.id }));
    const stamp = el('button', null, {
      type: 'button',
      class: `stamp ${owned ? 'owned' : 'missing'}${onWish ? ' wished' : ''}`,
      'data-stamp': c.num,
      'aria-label': `${c.code} ${c.name} – ${owned ? _t('vorhanden') : onWish ? _t('auf der Wunschliste') : _t('fehlt')}`,
    });
    const img = el('img', null, { src: SMALL_IMAGE_URL(c.id), alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.remove(), { once: true });
    stamp.append(el('span', c.num, { class: 'stamp-num' }), img);
    if (onWish) stamp.append(el('span', '★', { class: 'stamp-star' }));
    grid.append(stamp);
  });
  return grid;
}

/** @param {HTMLElement} button @param {import('./sets.js').SetCard[]} cards */
function handleStamp(button, cards) {
  const card = cards.find((c) => c.num === button.dataset.stamp);
  if (!card) return;
  if (button.classList.contains('owned')) {
    const entry = ownedEntries().find((e) => {
      const c = splitCode(e.code);
      return c?.prefix === openSetCode && c.num === card.num;
    });
    if (entry) CardViewer.open(entry);
    return;
  }
  if (button.classList.contains('wished')) {
    showToast(_t('Steht schon auf der Wunschliste.'));
    return;
  }
  wishCards([card]);
  button.classList.add('wished');
  button.append(el('span', '★', { class: 'stamp-star' }));
}

/** @param {Event} event */
function handleProgressClick(event) {
  const setButton = targetClosest(event, '[data-set]');
  if (setButton) {
    openSetCode = openSetCode === setButton.dataset.set ? null : setButton.dataset.set ?? null;
    renderProgress();
    return;
  }
  const modeButton = targetClosest(event, '[data-set-mode]');
  if (modeButton) {
    setBoxMode = modeButton.dataset.setMode === 'missing' ? 'missing' : 'stamps';
    save(SET_BOX_MODE_KEY, setBoxMode);
    renderProgress();
    return;
  }
  if (!openSetCode) return;
  const cards = setCardsCache.get(openSetCode) ?? [];
  const stamp = targetClosest(event, '[data-stamp]');
  if (stamp) {
    handleStamp(stamp, cards);
    return;
  }
  const one = /** @type {HTMLButtonElement | null} */ (targetClosest(event, '[data-wish]'));
  if (one) {
    wishCards(cards.filter((c) => c.num === one.dataset.wish));
    one.disabled = true;
    one.textContent = '★';
    return;
  }
  if (targetClosest(event, '[data-wish-all]')) {
    const ownedNums = ownedSetNums(openSetCode);
    wishCards(cards.filter((c) => !ownedNums.has(c.num)));
  }
}

/* Archetypen */

/** @type {Promise<boolean> | null} */
let archetypeFill = null;
// Ältere Einträge kennen ihren Archetyp noch nicht – einmalig nachladen (bis 50 IDs pro Anfrage)
export async function fillArchetypes() {
  const collection = getCollection();
  const checked = load('ygo.archetypeChecked', []);
  const ids = [...new Set(collection.filter((e) => e.cardId != null && !e.archetype && !checked.includes(e.cardId)).map((e) => e.cardId))].slice(0, 50);
  if (!ids.length) return false;
  const res = await apiGet('cardinfo.php', { id: ids.join(',') }).catch(() => null);
  if (!res) return false;
  /** @type {Map<number, string>} */
  const map = new Map((res?.data ?? []).map((/** @type {ApiCard} */ c) => [c.id, c.archetype ?? '']));
  collection.forEach((e) => {
    const archetype = e.cardId != null ? map.get(e.cardId) : '';
    if (archetype) e.archetype = archetype.slice(0, 60);
  });
  save('ygo.archetypeChecked', [...new Set([...checked, ...ids])].slice(-2000));
  save(CONFIG.storage.collection, collection);
  return true;
}

/** @param {string} name */
async function archetypeTotal(name) {
  const cards = await loadArchetypeCards(name).catch(() => []);
  return cards.length || null;
}

/** @param {CollectionEntry[]} owned */
async function renderArchetypes(owned) {
  const checked = new Set(load('ygo.archetypeChecked', []));
  if (!archetypeFill && owned.some((e) => e.cardId != null && !e.archetype && !checked.has(e.cardId))) {
    archetypeFill = fillArchetypes().finally(() => { archetypeFill = null; });
    if (await archetypeFill) owned = ownedEntries();
  }
  /** @type {Map<string, Set<number | string>>} */
  const groups = new Map();
  owned.filter((e) => e.archetype).forEach((e) => {
    const cards = groups.get(e.archetype) ?? new Set();
    cards.add(e.cardId ?? normalizeName(e.name));
    groups.set(e.archetype, cards);
  });
  els.archetypeProgress.replaceChildren();
  if (!groups.size) {
    els.archetypeProgress.append(emptyState(_t('Noch keine Archetypen – neue Scans werden automatisch zugeordnet.'), 'sparkle'));
    return;
  }
  const top = [...groups.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 12);
  const rows = top.map(([name, cards]) => {
    const li = el('li', null, { class: 'progress-row' });
    const head = el('div', null, { class: 'progress-head' });
    const count = el('small', `${cards.size}/…`);
    head.append(el('strong', name), count);
    const barHolder = el('div');
    barHolder.append(progressBar(0, 0));
    li.append(head, barHolder);
    els.archetypeProgress.append(li);
    return { name, owned: cards.size, count, barHolder };
  });
  for (const row of rows) {
    const total = await archetypeTotal(row.name);
    if (!total) { row.count.textContent = `${row.owned}`; continue; }
    row.count.textContent = `${Math.min(row.owned, total)}/${total}`;
    row.barHolder.replaceChildren(progressBar(row.owned, total));
  }
}

/* Orden (Zeichnung in medals.js) */

function renderBadges() {
  /** @type {[string, import('./medals.js').Medal[]][]} */
  const groups = [
    [_t('Sammlung'), collectorMedals()],
    [_t('Kartenspiel'), gameBadges()],
  ];
  const all = groups.flatMap(([, list]) => list);
  els.badges.replaceChildren(...groups.flatMap(([title, list]) => [
    el('h4', `${title} · ${list.filter((b) => b.done).length}/${list.length}`, { class: 'medal-group-title' }),
    medalList(list),
  ]));
  els.badgesCount.textContent = `${all.filter((b) => b.done).length}/${all.length}`;
}

export function initBinder() {
  localStorage.removeItem('ygo.archetypeTotals'); // alter Zwischenspeicher, ersetzt durch ygo.archetypeCards
  Events.on('looks:changed', refreshBinder);
  Events.on('collection:shown', refreshBinder);
  Events.on('goals:changed', refreshBinder);
  els.viewList.addEventListener('click', () => showCollectionView('list'));
  els.viewBinder.addEventListener('click', () => showCollectionView('binder'));
  els.viewProgress.addEventListener('click', () => showCollectionView('progress'));
  els.viewValue.addEventListener('click', () => showCollectionView('value'));
  Events.on('binder:lid', () => updatePager());
  els.binderPrev.addEventListener('click', () => turnBinderPage(-1));
  els.binderNext.addEventListener('click', () => turnBinderPage(1));
  // Wischen blättert wie in einem echten Ordner
  /** @type {{ x: number, y: number } | null} */
  let touch = null;
  els.binderGrid.addEventListener('touchstart', (event) => {
    const t = event.touches[0];
    touch = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  els.binderGrid.addEventListener('touchend', (event) => {
    if (!touch) return;
    const t = event.changedTouches[0];
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) turnBinderPage(dx < 0 ? 1 : -1);
  }, { passive: true });
  els.binderGrid.addEventListener('click', handleBinderClick);
  els.progressView.addEventListener('click', handleProgressClick);
}
