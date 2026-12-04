/* =========================================================
   YGO Scanner – js/binder.js
   Digitaler Sammelordner: deine eigenen Fotos auf 3×3-Seiten,
   Fortschritt je Set und Archetyp, fehlende Karten auf die
   Wunschliste und Orden.
   ========================================================= */

import { _t, _tn } from './i18n.js';
import { CONFIG, el, els, Events, load, save } from './core.js';
import { withIcon } from './icons.js';
import { clamp, loadImage } from './camera.js';
import { apiGet } from './recognition.js';
import { normalizeName } from './price.js';
import {
  euro, filteredCollection, getCollection, mergeInto, newId, sameCard, sanitizeEntry, saveCollection,
  toPrice, WISHLIST,
} from './collection.js';
import { showToast } from './ui.js';
import { enhanceCardPhoto, isPhoto, PhotoDB } from './photos.js';
import { CARD_IMAGE_MODE_KEY, cardImageMode, entryPicture, renderCardImageSwitch } from './cardimages.js';
import { CardViewer } from './cardview.js';
import { renderGoals } from './goals.js';
import { collectorMedals, renderCollector } from './collector.js';
import { renderValueView } from './values.js';
import { medalList } from './medals.js';
import { aceEntryId, gameBadges } from './rewards.js';
import { binderStyle, renderBinderStylePicker } from './sleeves.js';

const BINDER_PAGE = 9;
export const SETS_INFO_KEY = 'ygo.setsInfo';
export const ARCH_CARDS_KEY = 'ygo.archetypeCards';
const WEEK = 7 * 86_400_000;

let collectionView = 'list';
let binderPage = 0;
let setsInfoPromise = null;
let openSetCode = null;

/* Hilfen */

// LOB-DE005 → { prefix: 'LOB', num: '005' }; Speed Duel: SGX1-DEA01 → { prefix: 'SGX1', num: 'A01' }
export function splitCode(code) {
  const m = /^([A-Z0-9]+)-[A-Z]{0,2}([A-Z]?\d{2,4})$/.exec(String(code ?? '').toUpperCase());
  if (!m) return null;
  return { prefix: m[1], num: /^\d/.test(m[2]) ? m[2].padStart(3, '0') : m[2] };
}

export const ownedEntries = () => getCollection().filter((e) => e.collectionId !== WISHLIST);

export function loadSetsInfo() {
  if (!setsInfoPromise) {
    setsInfoPromise = (async () => {
      const cached = load(SETS_INFO_KEY, null);
      if (cached?.sets && Date.now() - Date.parse(cached.updated) < WEEK) return cached.sets;
      const list = await apiGet('cardsets.php', {});
      if (!Array.isArray(list)) return cached?.sets ?? {};
      const sets = {};
      list.forEach((s) => {
        const prefix = String(s?.set_code ?? '').toUpperCase();
        if (!prefix || !s.num_of_cards) return;
        // gleicher Code bei mehreren Sets: das größte gilt
        if (!sets[prefix] || sets[prefix].total < s.num_of_cards) {
          sets[prefix] = { name: s.set_name, total: s.num_of_cards, date: s.tcg_date ?? '' };
        }
      });
      save(SETS_INFO_KEY, { updated: new Date().toISOString(), sets });
      return sets;
    })().catch((err) => {
      setsInfoPromise = null;
      throw err;
    });
  }
  return setsInfoPromise;
}

export function progressBar(owned, total) {
  const pct = total ? Math.min(100, Math.round((100 * owned) / total)) : 0;
  const bar = el('div', null, { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(owned) });
  const fill = el('span');
  fill.style.width = `${pct}%`;
  bar.append(fill);
  if (pct === 100) bar.classList.add('complete');
  return bar;
}

/* Ansicht umschalten */

function showCollectionView(view) {
  collectionView = view;
  [['list', els.viewList], ['binder', els.viewBinder], ['progress', els.viewProgress], ['value', els.viewValue]]
    .forEach(([name, button]) => button.setAttribute('aria-pressed', String(name === view)));
  els.collectionList.hidden = view !== 'list';
  els.binderView.hidden = view !== 'binder';
  els.progressView.hidden = view !== 'progress';
  els.valueView.hidden = view !== 'value';
  els.collectionFilters.hidden = view === 'progress' || view === 'value';
  refreshBinder();
}

export function refreshBinder() {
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
  els.binderPrev.disabled = binderPage === 0;
  els.binderNext.disabled = binderPage >= pages - 1;

  const slots = list.slice(binderPage * BINDER_PAGE, (binderPage + 1) * BINDER_PAGE);
  const grid = els.binderGrid;
  const seq = ++binderRenderSeq;
  const look = binderStyle();
  grid.className = `binder-grid sleeve-${look.sleeve}`;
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
      if (isPhoto(photos[i])) {
        pocket.append(el('img', null, { src: photos[i], alt: e.name, loading: 'lazy' }));
      } else {
        pocket.classList.add('no-photo');
        pocket.append(el('strong', e.name), el('small', e.code || ''), withIcon(el('small', _t('Foto hinzufügen'), { class: 'add-photo' }), 'camera'));
      }
      if (e.quantity > 1) pocket.append(el('span', `×${e.quantity}`, { class: 'pocket-qty' }));
      if (e.grading) pocket.append(el('span', _t('PSA ≤{0}', e.grading.ceiling), { class: 'pocket-grade' }));
      if (e.id === aceEntryId()) {
        pocket.classList.add('ace');
        pocket.append(withIcon(el('span', _t('Ass'), { class: 'pocket-ace' }), 'crown'));
      }
    } else {
      pocket.classList.add('empty');
    }
    frag.append(pocket);
  }
  if (!list.length) frag.append(el('p', _t('Noch keine Karten in dieser Ansicht.'), { class: 'hint binder-empty' }));
  frag.append(binderRings());
  grid.replaceChildren(frag);
}

// Ordnerringe am linken Rand (die Seite hängt darin; beim Umblättern bleiben sie stehen)
function binderRings() {
  const rings = el('div', null, { class: 'binder-rings', 'aria-hidden': 'true' });
  for (let i = 0; i < 3; i++) rings.append(el('span'));
  return rings;
}

// Nachgeladene offizielle Bilder: Seite einmal gesammelt neu zeichnen
let binderRefreshTimer = null;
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

export async function turnBinderPage(dir) {
  const pages = Math.max(1, Math.ceil(filteredCollection().length / BINDER_PAGE));
  const target = binderPage + dir;
  if (binderFlipping || target < 0 || target >= pages) return;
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
  const front = grid.cloneNode(true);
  front.removeAttribute('id');
  front.querySelector('.binder-rings')?.remove();
  front.classList.add('leaf-front');
  front.append(el('div', null, { class: 'leaf-shade' }));
  leaf.append(front, el('div', null, { class: 'leaf-back' }));
  Object.assign(leaf.style, {
    top: `${grid.offsetTop}px`, left: `${grid.offsetLeft}px`, width: `${grid.offsetWidth}px`, height: `${grid.offsetHeight}px`,
    transformOrigin: forward ? 'left center' : 'right center',
  });
  grid.parentElement.append(leaf);

  binderPage = target;
  await renderBinder();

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
  leaf.querySelector('.leaf-shade').animate([{ opacity: 0 }, { opacity: 0.5, offset: 0.5 }, { opacity: 0 }], timing);
  grid.animate([{ filter: 'brightness(0.55)' }, { filter: 'brightness(1)' }], { duration: 700, easing: 'ease-out' });
  // am Ende sanft ausblenden statt hart verschwinden
  // Vorder- und Rückseite selbst umschalten, statt sich nur auf „backface-visibility“ zu
  // verlassen: manche Handys zeigen sonst Text der Vorderseite gespiegelt am Rand
  front.animate([{ opacity: 1 }, { opacity: 1, offset: 0.48 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], timing);
  leaf.querySelector('.leaf-back').animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.52 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], timing);
  try {
    await turn.finished;
  } catch {
    /* abgebrochen – egal */
  }
  leaf.remove();
  binderFlipping = false;
}

// Karte, für die gerade ein eigenes Foto ausgewählt wird
let photoTarget = null;

// Antippen einer Hülle: Karte groß ansehen („Karte in der Hand“), dort auch eigenes Foto
function handleBinderClick(event) {
  const pocket = event.target.closest('.pocket[data-id]');
  if (!pocket) return;
  const entry = getCollection().find((e) => e.id === pocket.dataset.id);
  if (entry) CardViewer.open(entry);
}

export function startBinderPhoto(id) {
  photoTarget = id;
  els.binderPhoto.click();
}

async function handleBinderPhoto(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !photoTarget || !file.type.startsWith('image/')) return;
  const img = await loadImage(file);
  await PhotoDB.set(photoTarget, enhanceCardPhoto(img));
  photoTarget = null;
  if (cardImageMode() === 'official') {
    save(CARD_IMAGE_MODE_KEY, 'own'); // eigenes Foto soll man sofort sehen
    renderCardImageSwitch();
  }
  renderBinder();
  showToast(_t('Foto gespeichert.'));
}

/* Fortschritt je Set und Archetyp */

export async function renderProgress() {
  const owned = ownedEntries();
  renderCollector();
  renderGoals();
  renderBadges();

  // Sets
  const bySet = new Map();
  owned.forEach((e) => {
    const c = splitCode(e.code);
    if (!c) return;
    if (!bySet.has(c.prefix)) bySet.set(c.prefix, new Set());
    bySet.get(c.prefix).add(c.num);
  });
  els.setProgress.replaceChildren();
  if (!bySet.size) {
    els.setProgress.append(el('li', _t('Noch keine Karten mit Set-Code (z. B. LOB-DE005).'), { class: 'empty' }));
  } else {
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
    if (openSetCode && sets[openSetCode]) renderMissing(openSetCode, sets[openSetCode], bySet.get(openSetCode));
  }

  renderArchetypes(owned);
}

const setCardsCache = new Map();
const apiPrice = (card) => toPrice(card.card_prices?.[0]?.cardmarket_price) || null;

// Alle Karten eines Sets (je Nummer einmal), für Stempelkarte und Sammelziele
export async function loadSetCards(prefix, info) {
  if (setCardsCache.has(prefix)) return setCardsCache.get(prefix);
  const res = await apiGet('cardinfo.php', { cardset: info.name });
  const cards = [];
  (res?.data ?? []).forEach((card) => {
    (card.card_sets ?? []).filter((s) => s.set_name === info.name).forEach((s) => {
      const c = splitCode(s.set_code);
      if (!c || cards.some((x) => x.num === c.num)) return;
      cards.push({ num: c.num, code: s.set_code, name: card.name, id: card.id, rarity: s.set_rarity ?? '', archetype: card.archetype ?? '', price: apiPrice(card) });
    });
  });
  cards.sort((a, b) => a.num.localeCompare(b.num));
  setCardsCache.set(prefix, cards);
  return cards;
}

// Nummern eines Sets, die du besitzt
export function ownedSetNums(prefix, owned = ownedEntries()) {
  return new Set(owned.map((e) => splitCode(e.code)).filter((c) => c?.prefix === prefix).map((c) => c.num));
}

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
const SMALL_IMAGE_URL = (id) => `https://images.ygoprodeck.com/images/cards_small/${id}.jpg`;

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

export function wishCards(cards) {
  const collection = getCollection();
  let added = 0;
  cards.forEach((c) => {
    const wished = collection.some((e) => e.collectionId === WISHLIST && sameCard(e, { name: c.name, cardId: c.id }));
    if (wished) return;
    mergeInto(collection, sanitizeEntry({
      id: newId(), name: c.name, cardId: c.id, code: c.code, rarity: c.rarity, archetype: c.archetype,
      quantity: 1, price: c.price, language: els.language.value, condition: 'NM', collectionId: WISHLIST,
    }));
    added++;
  });
  saveCollection(collection);
  showToast(added ? _tn(added, '★ {0} Karte auf die Wunschliste gesetzt', '★ {0} Karten auf die Wunschliste gesetzt') : _t('Steht schon auf der Wunschliste.'));
}

function handleProgressClick(event) {
  const setButton = event.target.closest('[data-set]');
  if (setButton) {
    openSetCode = openSetCode === setButton.dataset.set ? null : setButton.dataset.set;
    renderProgress();
    return;
  }
  const modeButton = event.target.closest('[data-set-mode]');
  if (modeButton) {
    setBoxMode = modeButton.dataset.setMode;
    save(SET_BOX_MODE_KEY, setBoxMode);
    renderProgress();
    return;
  }
  const cards = setCardsCache.get(openSetCode) ?? [];
  const stamp = event.target.closest('[data-stamp]');
  if (stamp) {
    handleStamp(stamp, cards);
    return;
  }
  const one = event.target.closest('[data-wish]');
  if (one) {
    wishCards(cards.filter((c) => c.num === one.dataset.wish));
    one.disabled = true;
    one.textContent = '★';
    return;
  }
  if (event.target.closest('[data-wish-all]')) {
    const ownedNums = ownedSetNums(openSetCode);
    wishCards(cards.filter((c) => !ownedNums.has(c.num)));
  }
}

/* Archetypen */

let archetypeFill = null;
// Ältere Einträge kennen ihren Archetyp noch nicht – einmalig nachladen (bis 50 IDs pro Anfrage)
export async function fillArchetypes() {
  const collection = getCollection();
  const checked = load('ygo.archetypeChecked', []);
  const ids = [...new Set(collection.filter((e) => e.cardId != null && !e.archetype && !checked.includes(e.cardId)).map((e) => e.cardId))].slice(0, 50);
  if (!ids.length) return false;
  const res = await apiGet('cardinfo.php', { id: ids.join(',') }).catch(() => null);
  if (!res) return false;
  const map = new Map((res?.data ?? []).map((c) => [c.id, c.archetype ?? '']));
  collection.forEach((e) => {
    if (map.has(e.cardId) && map.get(e.cardId)) e.archetype = map.get(e.cardId).slice(0, 60);
  });
  save('ygo.archetypeChecked', [...new Set([...checked, ...ids])].slice(-2000));
  save(CONFIG.storage.collection, collection);
  return true;
}

// Alle Karten eines Archetyps (eine Woche zwischengespeichert), für Fortschritt und Sammelziele
export async function loadArchetypeCards(name) {
  const cache = load(ARCH_CARDS_KEY, {}) ?? {};
  const hit = cache[name];
  if (hit && Array.isArray(hit.cards) && Date.now() - Date.parse(hit.updated) < WEEK) return hit.cards;
  const res = await apiGet('cardinfo.php', { archetype: name });
  const cards = (res?.data ?? []).map((card) => ({ id: card.id, name: card.name, archetype: name, price: apiPrice(card) }));
  if (cards.length) {
    cache[name] = { cards, updated: new Date().toISOString() };
    save(ARCH_CARDS_KEY, cache);
  }
  return cards;
}

async function archetypeTotal(name) {
  const cards = await loadArchetypeCards(name).catch(() => []);
  return cards.length || null;
}

async function renderArchetypes(owned) {
  const checked = new Set(load('ygo.archetypeChecked', []));
  if (!archetypeFill && owned.some((e) => e.cardId != null && !e.archetype && !checked.has(e.cardId))) {
    archetypeFill = fillArchetypes().finally(() => { archetypeFill = null; });
    if (await archetypeFill) owned = ownedEntries();
  }
  const groups = new Map();
  owned.filter((e) => e.archetype).forEach((e) => {
    if (!groups.has(e.archetype)) groups.set(e.archetype, new Set());
    groups.get(e.archetype).add(e.cardId ?? normalizeName(e.name));
  });
  els.archetypeProgress.replaceChildren();
  if (!groups.size) {
    els.archetypeProgress.append(el('li', _t('Noch keine Archetypen – neue Scans werden automatisch zugeordnet.'), { class: 'empty' }));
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

// Orden in Gruppen: Sammlung (in Stufen, siehe collector.js) und Kartenspiel
function renderBadges() {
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
  els.viewList.addEventListener('click', () => showCollectionView('list'));
  els.viewBinder.addEventListener('click', () => showCollectionView('binder'));
  els.viewProgress.addEventListener('click', () => showCollectionView('progress'));
  els.viewValue.addEventListener('click', () => showCollectionView('value'));
  els.binderPrev.addEventListener('click', () => turnBinderPage(-1));
  els.binderNext.addEventListener('click', () => turnBinderPage(1));
  // Wischen blättert wie in einem echten Ordner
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
  els.binderPhoto.addEventListener('change', handleBinderPhoto);
  els.progressView.addEventListener('click', handleProgressClick);
}
