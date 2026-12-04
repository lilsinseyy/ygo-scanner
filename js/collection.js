/* =========================================================
   YGO Scanner – js/collection.js
   Sammlungen, Wunschliste, Markierungen, Dialoge, Export/Import
   ========================================================= */

import { _t, _tn, LOCALE } from './i18n.js';
import {
  API_LANG, CONDITIONS, CONFIG, EDITIONS, el, els, Events, IS_NATIVE, LANG_NAMES, load, localDay, pl,
  save, session,
} from './core.js';
import { withIcon } from './icons.js';
import { clamp } from './camera.js';
import { nativePlugin } from './recognition.js';
import { fetchCards, normalizeName, pickCard } from './price.js';
import { getHistory, renderHistory } from './history.js';
import { authSummary, sanitizeAuth } from './auth.js';
import { showToast } from './ui.js';
import { getDecks, sanitizeDeck, saveDecks } from './decks.js';
import { backupNow, takeSnapshot } from './backup.js';
import { isPhoto, PhotoDB } from './photos.js';
import { sanitizeGrading } from './grading.js';
import { refreshBinder } from './binder.js';
import { recordPrices } from './values.js';
import { SHOP_TARGET } from './shopping.js';
import { aceEntryId, getProfile, PROFILE_KEY } from './rewards.js';
import { fillLocationSuggestions, getSales, SALES_KEY } from './market.js';
import { getOpenings, OPENINGS_KEY } from './boosters.js';
import { markNews } from './nav.js';

/* ---------- Sammlung ---------- */

export const euro = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'EUR' });

export function newId() {
  return window.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function toPrice(value) {
  const num = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

// Bringt jeden Eintrag (auch aus importierten Backups) in eine sichere, einheitliche Form
export function sanitizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name ?? '').trim().slice(0, 120);
  if (!name) return null;
  const quantity = Math.min(999, Math.max(1, Number.parseInt(raw.quantity, 10) || 1));
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : newId(),
    name,
    code: String(raw.code ?? '').trim().toUpperCase().slice(0, 20),
    rarity: String(raw.rarity ?? '').trim().slice(0, 60),
    language: LANG_NAMES[raw.language] ? raw.language : 'EN',
    condition: CONDITIONS[raw.condition] ? raw.condition : 'NM',
    // ältere Einträge kannten nur "1. Auflage ja/nein"
    edition: EDITIONS[raw.edition] ? raw.edition : (raw.firstEdition ? 'first' : 'unlimited'),
    quantity,
    price: toPrice(raw.price),
    priceManual: Boolean(raw.priceManual),
    priceUpdated: typeof raw.priceUpdated === 'string' ? raw.priceUpdated : null,
    note: String(raw.note ?? '').slice(0, 300),
    auth: sanitizeAuth(raw.auth),
    cardId: Number.isInteger(raw.cardId) ? raw.cardId : null, // Datenbank-ID (für Decks)
    collectionId: typeof raw.collectionId === 'string' && raw.collectionId ? raw.collectionId.slice(0, 64) : MAIN_COLLECTION,
    mark: MARKS[raw.mark] ? raw.mark : '',
    archetype: typeof raw.archetype === 'string' ? raw.archetype.slice(0, 60) : '',
    grading: sanitizeGrading(raw.grading),
    target: toPrice(raw.target), // Preisalarm (nur Wunschliste)
    purchase: toPrice(raw.purchase), // Einkaufspreis pro Stück
    purchased: typeof raw.purchased === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.purchased) ? raw.purchased.slice(0, 10) : null,
    location: String(raw.location ?? '').trim().slice(0, 60), // Lagerort, z. B. „Ordner 2, S. 4“
    kind: raw.kind === 'sealed' ? 'sealed' : 'card', // Einzelkarte oder versiegeltes Produkt
    product: PRODUCTS[raw.product] ? raw.product : (raw.kind === 'sealed' ? 'other' : ''),
    gradeCompany: GRADERS.includes(raw.gradeCompany) ? raw.gradeCompany : '',
    grade: GRADERS.includes(raw.gradeCompany) && /^\d{1,2}(\.5)?$/.test(String(raw.grade ?? '').replace(',', '.')) ? String(raw.grade).replace(',', '.') : '',
    cert: GRADERS.includes(raw.gradeCompany) ? String(raw.cert ?? '').replace(/[^\dA-Za-z-]/g, '').slice(0, 20) : '',
    added: typeof raw.added === 'string' ? raw.added : new Date().toISOString(),
  };
}

/* Mehrere Sammlungen: jede Karte gehört zu genau einer (= wo sie liegt).
   Die Wunschliste ist eine besondere Sammlung für Karten, die du noch nicht hast. */

export const MAIN_COLLECTION = 'main';
export const WISHLIST = 'wishlist';
export const ALL = 'all';
export const MARKS = { trade: _t('Zum Tauschen'), sell: _t('Zu verkaufen') };
const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'ACE'];
const PRODUCTS = { booster: _t('Booster'), display: _t('Display'), structure: _t('Structure Deck'), tin: _t('Tin'), collection: _t('Collection Box'), other: _t('Versiegelt') };

export function getCollections() {
  const data = load(CONFIG.storage.collections, null);
  const list = Array.isArray(data)
    ? data
      .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && c.id !== WISHLIST && c.id !== ALL)
      .map((c) => ({ id: c.id.slice(0, 64), name: c.name.trim().slice(0, 40) || _t('Sammlung') }))
      .map((c) => (c.id === MAIN_COLLECTION && c.name === 'Meine Sammlung' ? { ...c, name: _t(c.name) } : c)) // Standardname in der App-Sprache
    : [];
  if (!list.some((c) => c.id === MAIN_COLLECTION)) list.unshift({ id: MAIN_COLLECTION, name: _t('Meine Sammlung') });
  return list;
}

export function saveCollections(list) {
  save(CONFIG.storage.collections, list);
}

export function collectionName(id) {
  if (id === WISHLIST) return _t('Wunschliste');
  if (id === ALL) return _t('Alle Sammlungen');
  return getCollections().find((c) => c.id === id)?.name ?? _t('Meine Sammlung');
}

session.activeCollection = load(CONFIG.storage.activeCollection, MAIN_COLLECTION);

// Wohin neue Karten gehen: die angezeigte Sammlung, sonst die zuletzt gewählte
export function defaultTarget() {
  if (session.activeCollection !== ALL) return session.activeCollection;
  const last = load(CONFIG.storage.target, MAIN_COLLECTION);
  return last === WISHLIST || getCollections().some((c) => c.id === last) ? last : MAIN_COLLECTION;
}

export function fillCollectionOptions(select, { includeAll = false, includeWishlist = true, exclude = null, value = null } = {}) {
  select.replaceChildren();
  if (includeAll) select.append(el('option', _t('Alle Sammlungen'), { value: ALL }));
  getCollections().filter((c) => c.id !== exclude).forEach((c) => select.append(el('option', c.name, { value: c.id })));
  if (includeWishlist && exclude !== WISHLIST) select.append(el('option', _t('★ Wunschliste'), { value: WISHLIST }));
  if (value && [...select.options].some((o) => o.value === value)) select.value = value;
}

function renderCollectionPicker() {
  if (session.activeCollection !== ALL && session.activeCollection !== WISHLIST && !getCollections().some((c) => c.id === session.activeCollection)) {
    session.activeCollection = MAIN_COLLECTION;
  }
  fillCollectionOptions(els.collectionSelect, { includeAll: true, value: session.activeCollection });
  const fixed = session.activeCollection === ALL || session.activeCollection === WISHLIST;
  els.collRename.disabled = fixed;
  const seriesTo = els.seriesTarget.value || load(CONFIG.storage.target, MAIN_COLLECTION);
  fillCollectionOptions(els.seriesTarget);
  els.seriesTarget.append(el('option', _t('Einkaufsliste'), { value: SHOP_TARGET }));
  if ([...els.seriesTarget.options].some((o) => o.value === seriesTo)) els.seriesTarget.value = seriesTo;
}

// Fügt einen Eintrag hinzu oder erhöht einen gleichen in derselben Sammlung
export function mergeInto(collection, entry) {
  const existing = collection.find((e) => mergeKey(e) === mergeKey(entry));
  if (existing) {
    existing.quantity = Math.min(999, existing.quantity + entry.quantity);
    if (entry.price != null) {
      existing.price = entry.price;
      existing.priceManual = entry.priceManual;
      existing.priceUpdated = entry.priceUpdated;
    }
    if (entry.auth) existing.auth = entry.auth;
    if (entry.cardId != null) existing.cardId = entry.cardId;
    if (entry.archetype) existing.archetype = entry.archetype;
    if (entry.grading) existing.grading = entry.grading;
    if (entry.purchase != null) {
      const oldQty = existing.quantity - entry.quantity;
      existing.purchase = existing.purchase != null
        ? Math.round(((existing.purchase * oldQty + entry.purchase * entry.quantity) / existing.quantity) * 100) / 100
        : entry.purchase;
      existing.purchased = entry.purchased ?? existing.purchased;
    }
    if (entry.location && !existing.location) existing.location = entry.location;
    return existing;
  }
  collection.unshift(entry);
  return entry;
}

export const sameCard = (a, b) => (a.cardId != null && b.cardId != null
  ? a.cardId === b.cardId
  : normalizeName(a.name) === normalizeName(b.name));

// Bekommst du eine Karte, verschwindet sie (in dieser Anzahl) von der Wunschliste
export function removeFromWishlist(collection, card, qty) {
  let left = qty;
  let removed = 0;
  collection
    .filter((e) => e.collectionId === WISHLIST && sameCard(e, card))
    .forEach((e) => {
      const take = Math.min(left, e.quantity);
      e.quantity -= take;
      left -= take;
      removed += take;
    });
  return { list: collection.filter((e) => e.quantity > 0), removed };
}

export function getCollection() {
  const data = load(CONFIG.storage.collection, []);
  if (!Array.isArray(data)) return [];
  const list = data.map(sanitizeEntry).filter(Boolean);
  // Einträge ohne feste ID/Datum einmalig festschreiben – sonst bekämen sie bei jedem Lesen neue Werte
  if (data.some((e) => e && (typeof e.id !== 'string' || !e.id || typeof e.added !== 'string'))) save(CONFIG.storage.collection, list);
  return list;
}

export function saveCollection(collection) {
  save(CONFIG.storage.collection, collection);
  renderCollection();
  Events.emit('collection:changed');
}

export function mergeKey(e) {
  return [e.collectionId, e.name.toLowerCase(), e.code, e.language, e.condition, e.edition, e.kind, e.product, e.gradeCompany, e.grade, e.cert || (e.gradeCompany ? e.id : '')].join('|');
}

export function entryValue(e) {
  return (e.price ?? 0) * e.quantity;
}

function setCollectionStatus(text) {
  els.collectionStatus.textContent = text;
}

/* Dialog */

let dialogKind = 'card';

function setDialogKind(kind) {
  dialogKind = kind;
  els.fKind.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
  els.cardDialog.querySelectorAll('.card-only').forEach((n) => { n.hidden = kind !== 'card'; });
  els.cardDialog.querySelectorAll('.sealed-only').forEach((n) => { n.hidden = kind !== 'sealed'; });
  els.fNameLabel.textContent = kind === 'sealed' ? _t('Produktname *') : _t('Kartenname *');
  els.fName.placeholder = kind === 'sealed' ? _t('z. B. Legend of Blue Eyes Booster') : '';
}

function updateGradeFields() {
  const graded = Boolean(els.fGradeCompany.value);
  els.fGrade.hidden = !graded;
  els.fCert.hidden = !graded;
}

function openCardDialog(prefill = {}, id = null) {
  session.editingId = id;
  els.dialogTitle.textContent = id ? _t('Karte bearbeiten') : _t('Karte hinzufügen');
  els.fName.value = prefill.name ?? '';
  els.fCode.value = prefill.code ?? '';
  els.fRarity.value = prefill.rarity ?? '';
  els.fLanguage.value = LANG_NAMES[prefill.language] ? prefill.language : els.language.value;
  els.fCondition.value = CONDITIONS[prefill.condition] ? prefill.condition : 'NM';
  els.fQuantity.value = prefill.quantity ?? 1;
  els.fPrice.value = prefill.price != null ? prefill.price.toFixed(2) : '';
  els.fEdition.value = EDITIONS[prefill.edition] ? prefill.edition : (prefill.firstEdition ? 'first' : 'unlimited');
  els.fNote.value = prefill.note ?? '';
  els.fTarget.value = prefill.target != null ? prefill.target.toFixed(2) : '';
  els.fPurchase.value = prefill.purchase != null ? prefill.purchase.toFixed(2) : '';
  setDialogKind(prefill.kind === 'sealed' ? 'sealed' : 'card');
  els.fProduct.value = PRODUCTS[prefill.product] ? prefill.product : 'booster';
  els.fGradeCompany.value = GRADERS.includes(prefill.gradeCompany) ? prefill.gradeCompany : '';
  els.fGrade.value = prefill.grade ?? '';
  els.fCert.value = prefill.cert ?? '';
  updateGradeFields();
  els.fPurchased.value = prefill.purchased ?? '';
  els.fLocation.value = prefill.location ?? '';
  fillLocationSuggestions();
  els.formError.textContent = '';
  session.dialogApiPrice = prefill.priceManual ? null : (prefill.price ?? null);
  session.dialogAuth = prefill.auth ?? null;
  session.dialogCardId = prefill.cardId ?? null;
  session.dialogExtra = { photo: isPhoto(prefill.photo) ? prefill.photo : null, archetype: prefill.archetype ?? '', grading: prefill.grading ?? null };
  fillCollectionOptions(els.fCollection, { value: prefill.collectionId ?? defaultTarget() });
  els.fMark.value = MARKS[prefill.mark] ? prefill.mark : '';
  els.fTargetRow.hidden = els.fCollection.value !== WISHLIST;

  if (typeof els.cardDialog.showModal === 'function') {
    els.cardDialog.showModal();
  } else {
    els.cardDialog.setAttribute('open', ''); // sehr alte Browser
  }
  els.fName.focus();
}

function closeCardDialog() {
  if (typeof els.cardDialog.close === 'function') els.cardDialog.close();
  else els.cardDialog.removeAttribute('open');
  session.editingId = null;
}

// Eingaben im Kartendialog prüfen; bei Fehler Hinweis zeigen und null zurückgeben
function readCardForm() {
  const name = els.fName.value.trim();
  const quantity = Number.parseInt(els.fQuantity.value, 10);
  const priceRaw = els.fPrice.value.trim();
  const price = priceRaw === '' ? null : toPrice(priceRaw);
  const fail = (text, field) => {
    els.formError.textContent = text;
    field.focus();
    return null;
  };
  if (!name) return fail(_t('Bitte einen Kartennamen eingeben.'), els.fName);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) return fail(_t('Anzahl muss zwischen 1 und 999 liegen.'), els.fQuantity);
  if (priceRaw !== '' && price == null) return fail(_t('Bitte einen gültigen Preis eingeben.'), els.fPrice);
  return { name, quantity, price };
}

// Aus den Formularfeldern einen bereinigten Sammlungseintrag bauen
function buildEntryFromForm({ name, quantity, price }) {
  const priceManual = price != null && price !== session.dialogApiPrice;
  const hasPurchase = els.fPurchase.value.trim() !== '';
  return sanitizeEntry({
    id: session.editingId ?? newId(),
    name,
    code: els.fCode.value,
    rarity: els.fRarity.value,
    language: els.fLanguage.value,
    condition: els.fCondition.value,
    edition: els.fEdition.value,
    quantity,
    price,
    priceManual,
    priceUpdated: price != null && !priceManual ? new Date().toISOString() : null,
    note: els.fNote.value,
    auth: session.dialogAuth,
    cardId: session.dialogCardId,
    archetype: session.dialogExtra.archetype,
    grading: session.dialogExtra.grading,
    collectionId: els.fCollection.value,
    mark: els.fMark.value,
    target: els.fCollection.value === WISHLIST ? els.fTarget.value : null,
    purchase: hasPurchase ? els.fPurchase.value : null,
    purchased: hasPurchase ? (els.fPurchased.value || localDay()) : null,
    location: els.fLocation.value,
    kind: dialogKind,
    product: dialogKind === 'sealed' ? els.fProduct.value : '',
    gradeCompany: dialogKind === 'card' ? els.fGradeCompany.value : '',
    grade: els.fGrade.value,
    cert: els.fCert.value,
  });
}

// Bearbeiten: Eintrag ersetzen, dabei Hinzufügedatum und ermittelte Daten behalten
function replaceEntry(collection, data) {
  const index = collection.findIndex((e) => e.id === session.editingId);
  if (index === -1) {
    collection.unshift(data);
  } else {
    data.added = collection[index].added;
    data.archetype = data.archetype || collection[index].archetype;
    data.grading = data.grading ?? collection[index].grading;
    collection[index] = data;
  }
  setCollectionStatus(_t('„{0}“ aktualisiert.', data.name));
  return collection;
}

// Neu: gleiche Karte (Sammlung, Name, Set, Sprache, Zustand, Auflage) → Anzahl erhöhen; Wunschliste abhaken
function addEntry(collection, data) {
  const before = collection.find((e) => mergeKey(e) === mergeKey(data));
  const merged = mergeInto(collection, data);
  if (session.dialogExtra.photo) PhotoDB.set(merged.id, session.dialogExtra.photo);
  Events.emit('card:added', { entry: data, qty: data.quantity });
  const where = collectionName(data.collectionId);
  setCollectionStatus(before
    ? _t('„{0}“ war schon in „{1}“ – jetzt {2}×.', data.name, where, merged.quantity)
    : _t('„{0}“ zu „{1}“ hinzugefügt.', data.name, where));
  save(CONFIG.storage.target, data.collectionId);
  if (data.collectionId === WISHLIST) return collection;
  const result = removeFromWishlist(collection, data, data.quantity);
  if (result.removed) showToast(_t('★ {0}× {1} von der Wunschliste gestrichen', result.removed, data.name));
  return result.list;
}

function handleCardSubmit(event) {
  event.preventDefault();
  const input = readCardForm();
  if (!input) return;
  const data = buildEntryFromForm(input);
  const collection = session.editingId ? replaceEntry(getCollection(), data) : addEntry(getCollection(), data);
  saveCollection(collection);
  closeCardDialog();
  markNews('sammlung');
}

/* Liste */

export function filteredCollection() {
  const query = els.collectionSearch.value.trim().toLowerCase();
  const lang = els.filterLanguage.value;
  const sort = els.sortCollection.value;

  const mark = els.filterMark.value;
  const edition = els.filterEdition.value;
  const list = entriesInView().filter((e) => {
    if (edition && e.edition !== edition) return false;
    if (lang && e.language !== lang) return false;
    if (mark === 'none' ? e.mark : mark && e.mark !== mark) return false;
    if (!query) return true;
    return [e.name, e.code, e.rarity, e.note, e.location].some((v) => v.toLowerCase().includes(query));
  });

  const byName = (a, b) => a.name.localeCompare(b.name, 'de');
  const sorters = {
    date: (a, b) => b.added.localeCompare(a.added),
    name: byName,
    value: (a, b) => entryValue(b) - entryValue(a) || byName(a, b),
    set: (a, b) => (a.code || '~').localeCompare(b.code || '~') || byName(a, b),
  };
  return list.sort(sorters[sort] ?? sorters.date);
}

// Einträge der gewählten Sammlung ("Alle" = alle außer Wunschliste)
function entriesInView() {
  const all = getCollection();
  return session.activeCollection === ALL
    ? all.filter((e) => e.collectionId !== WISHLIST)
    : all.filter((e) => e.collectionId === session.activeCollection);
}

function renderStats() {
  const collection = entriesInView();
  els.statValueLabel.textContent = session.activeCollection === WISHLIST ? _t('Kosten') : session.activeCollection === ALL ? _t('Gesamtwert (alle)') : _t('Wert');
  const cards = collection.reduce((sum, e) => sum + e.quantity, 0);
  const value = collection.reduce((sum, e) => sum + entryValue(e), 0);
  els.statCards.textContent = cards;
  els.statUnique.textContent = collection.length;
  els.statValue.textContent = euro.format(value);

  const hasEntries = collection.length > 0;
  const hasAny = getCollection().length > 0;
  els.updatePrices.disabled = !hasAny;
  els.exportCsv.disabled = !hasAny;
  els.exportBackup.disabled = !hasAny;
  els.shareList.disabled = !hasEntries;
}

/* Große Sammlungen: nur eine Seite zeichnen, der Rest kommt beim Herunterscrollen dazu */
const COLLECTION_PAGE = 60;
let collectionShown = COLLECTION_PAGE;
let collectionViewKey = '';
let collectionPage = null;
let collectionObserver = null;

export function renderCollection() {
  const gameProfile = getProfile();
  const ace = gameProfile ? aceEntryId(gameProfile) : null;
  renderCollectionPicker();
  renderStats();
  refreshBinder();
  const list = filteredCollection();
  els.collectionList.replaceChildren();
  collectionObserver?.disconnect();
  // Neuer Filter/Ordner → wieder oben mit der ersten Seite beginnen
  const viewKey = [session.activeCollection, els.collectionSearch.value, els.filterLanguage.value, els.sortCollection.value, els.filterMark.value, els.filterEdition.value].join('|');
  if (viewKey !== collectionViewKey) {
    collectionViewKey = viewKey;
    collectionShown = COLLECTION_PAGE;
  }
  collectionPage = { list, ace, gameProfile };

  if (!list.length) {
    const empty = entriesInView().length === 0
      ? (session.activeCollection === WISHLIST
        ? _t('Die Wunschliste ist leer. Füge Karten hinzu oder übernimm fehlende Karten aus einem Deck.')
        : _t('Noch keine Karten. Scanne eine Karte oder füge sie manuell hinzu.'))
      : _t('Keine Treffer für diesen Filter.');
    els.collectionList.append(el('li', empty, { class: 'empty' }));
    return;
  }

  appendCollectionItems(0, collectionShown);
}

function appendCollectionItems(from, to) {
  const { list, ace, gameProfile } = collectionPage;
  els.collectionList.querySelector('.load-more')?.remove();
  const frag = document.createDocumentFragment();
  list.slice(from, to).forEach((e) => frag.append(collectionItem(e, ace, gameProfile)));
  els.collectionList.append(frag);
  const rest = list.length - to;
  if (rest <= 0) return;
  const more = el('li', null, { class: 'load-more' });
  more.append(el('button', _t('Weitere {0} anzeigen ({1} übrig)', Math.min(COLLECTION_PAGE, rest), rest), { type: 'button', 'data-action': 'more' }));
  els.collectionList.append(more);
  if ('IntersectionObserver' in window) {
    collectionObserver?.disconnect();
    collectionObserver = new IntersectionObserver((items) => {
      if (items.some((i) => i.isIntersecting)) showMoreCollection();
    }, { rootMargin: '600px 0px' });
    collectionObserver.observe(more);
  }
}

function showMoreCollection() {
  if (!collectionPage) return;
  collectionObserver?.disconnect();
  const from = collectionShown;
  collectionShown += COLLECTION_PAGE;
  appendCollectionItems(from, collectionShown);
}

function collectionItem(e, ace, gameProfile) {
  const li = el('li', null, { class: 'card-entry' });

  const info = el('div', null, { class: 'card-info' });
  info.append(el('strong', e.name));
  const meta = [
    e.code,
    e.rarity,
    LANG_NAMES[e.language],
    CONDITIONS[e.condition],
    EDITIONS[e.edition],
  ].filter(Boolean).join(' · ');
  if (meta) info.append(el('small', meta));
  const tags = el('div', null, { class: 'entry-tags' });
  if (session.activeCollection === ALL) tags.append(el('span', collectionName(e.collectionId), { class: 'tag' }));
  if (e.mark) tags.append(el('span', MARKS[e.mark], { class: `tag tag-${e.mark}` }));
  if (e.id === ace) tags.append(withIcon(el('span', _t('Ass'), { class: 'tag tag-ace' }), 'crown'));
  if (e.kind === 'sealed') tags.append(withIcon(el('span', PRODUCTS[e.product] ?? _t('Versiegelt'), { class: 'tag tag-sealed' }), 'box'));
  if (e.gradeCompany) {
    const label = `${e.gradeCompany}${e.grade ? ` ${e.grade}` : ''}`;
    if (e.gradeCompany === 'PSA' && e.cert) {
      const link = el('a', `${label} · #${e.cert}`, { class: 'tag tag-graded', href: `https://www.psacard.com/cert/${encodeURIComponent(e.cert)}`, target: '_blank', rel: 'noopener' });
      tags.append(link);
    } else {
      tags.append(el('span', `${label}${e.cert ? ` · #${e.cert}` : ''}`, { class: 'tag tag-graded' }));
    }
  }
  const cardWins = gameProfile?.cardWins[e.id];
  if (cardWins) tags.append(withIcon(el('span', _tn(cardWins, '{0} Sieg', '{0} Siege'), { class: 'tag tag-wins' }), 'swords'));
  if (tags.childElementCount) info.append(tags);
  if (e.auth) {
    const score = e.auth.score != null ? ` (${e.auth.score} %)` : '';
    info.append(el('small', _t('Check: {0}{1}', e.auth.verdict, score), { class: `auth-badge auth-${e.auth.level ?? 'none'}` }));
  }
  if (e.grading) {
    const g = e.grading;
    const lvl = g.ceiling >= 9 ? 'good' : g.ceiling >= 7 ? 'warn' : 'bad';
    info.append(el('small', _t('Grading: max. PSA {0}{1}', g.ceiling, g.lr ? ` · ${g.lr}/${100 - g.lr}` : ''), { class: `auth-badge auth-${lvl}` }));
  }
  if (e.location) info.append(withIcon(el('small', e.location, { class: 'location' }), 'pin'));
  if (e.purchase != null && e.collectionId !== WISHLIST) {
    const diff = e.price != null ? (e.price - e.purchase) * e.quantity : null;
    info.append(el('small', _t('Gekauft für {0}{1}', euro.format(e.purchase), diff != null ? ` · ${diff >= 0 ? '+' : '−'}${euro.format(Math.abs(diff))}` : ''),
      { class: diff == null ? 'purchase' : diff >= 0 ? 'purchase up' : 'purchase down' }));
  }
  if (e.note) info.append(el('small', e.note, { class: 'note' }));

  const value = el('div', null, { class: 'card-value' });
  if (e.price != null) {
    value.append(
      el('strong', euro.format(entryValue(e))),
      el('small', `${e.quantity} × ${euro.format(e.price)}${e.priceManual ? ' (manuell)' : ''}`),
    );
  } else {
    value.append(el('strong', '–'), el('small', _t('{0} × kein Preis', e.quantity)));
  }

  const actions = el('div', null, { class: 'card-actions' });
  actions.append(
    el('button', '−', { type: 'button', 'data-action': 'dec', 'data-id': e.id, 'aria-label': _t('Anzahl von {0} verringern', e.name) }),
    el('span', String(e.quantity), { class: 'qty', 'aria-label': _t('Anzahl') }),
    el('button', '+', { type: 'button', 'data-action': 'inc', 'data-id': e.id, 'aria-label': _t('Anzahl von {0} erhöhen', e.name) }),
    el('button', _t('Bearbeiten'), { type: 'button', 'data-action': 'edit', 'data-id': e.id }),
    el('button', e.collectionId === WISHLIST ? _t('Habe ich ✓') : _t('Verschieben'), { type: 'button', 'data-action': 'move', 'data-id': e.id }),
    el('button', _t('Löschen'), { type: 'button', 'data-action': 'delete', 'data-id': e.id, class: 'danger' }),
  );

  li.append(info, value, actions);
  return li;
}

function handleCollectionClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'more') {
    showMoreCollection();
    return;
  }
  const collection = getCollection();
  const entry = collection.find((e) => e.id === id);
  if (!entry) return;

  switch (action) {
    case 'inc':
      entry.quantity = Math.min(999, entry.quantity + 1);
      saveCollection(collection);
      break;
    case 'dec':
      if (entry.quantity > 1) {
        entry.quantity -= 1;
        saveCollection(collection);
      } else if (window.confirm(_t('„{0}“ aus der Sammlung entfernen?', entry.name))) {
        saveCollection(collection.filter((e) => e.id !== id));
        setCollectionStatus(_t('„{0}“ entfernt.', entry.name));
        PhotoDB.remove(id);
      }
      break;
    case 'edit':
      openCardDialog(entry, entry.id);
      break;
    case 'move':
      openMoveDialog(entry);
      break;
    case 'delete':
      if (window.confirm(_t('„{0}“ ({1}×) aus der Sammlung löschen?', entry.name, entry.quantity))) {
        saveCollection(collection.filter((e) => e.id !== id));
        setCollectionStatus(_t('„{0}“ gelöscht.', entry.name));
        PhotoDB.remove(id);
      }
      break;
  }
}

/* Verschieben (auch Teilmengen) */

export let movingId = null;

function openMoveDialog(entry) {
  movingId = entry.id;
  const fromWishlist = entry.collectionId === WISHLIST;
  els.moveDialog.querySelector('h2').textContent = fromWishlist ? _t('Karte bekommen – wohin?') : _t('Verschieben');
  els.moveCard.textContent = `${entry.name} · ${entry.quantity}× in „${collectionName(entry.collectionId)}“`;
  fillCollectionOptions(els.moveTarget, { exclude: entry.collectionId, includeWishlist: !fromWishlist, value: defaultTarget() });
  els.moveQty.max = entry.quantity;
  els.moveQty.value = entry.quantity;
  els.moveSell.hidden = fromWishlist;
  els.moveDialog.showModal();
}

function handleMove(event) {
  event.preventDefault();
  const collection = getCollection();
  const entry = collection.find((e) => e.id === movingId);
  const target = els.moveTarget.value;
  const qty = clamp(Number.parseInt(els.moveQty.value, 10) || 1, 1, entry?.quantity ?? 1);
  if (!entry || !target) return;
  entry.quantity -= qty;
  mergeInto(collection, sanitizeEntry({ ...entry, id: newId(), quantity: qty, collectionId: target, added: new Date().toISOString() }));
  saveCollection(collection.filter((e) => e.quantity > 0));
  els.moveDialog.close();
  showToast(`${qty}× ${entry.name} → ${collectionName(target)}`);
}

/* Sammlungen anlegen, umbenennen, löschen */

let collDialogMode = 'new';

function openCollDialog(mode) {
  collDialogMode = mode;
  els.collDialogTitle.textContent = mode === 'new' ? _t('Neue Sammlung') : _t('Sammlung umbenennen');
  els.collName.value = mode === 'new' ? '' : collectionName(session.activeCollection);
  els.collError.textContent = '';
  els.collectionMenuBox.hidden = true;
  els.collDialog.showModal();
  els.collName.focus();
}

function handleCollSubmit(event) {
  event.preventDefault();
  const name = els.collName.value.trim().slice(0, 40);
  const list = getCollections();
  if (!name) {
    els.collError.textContent = _t('Bitte einen Namen eingeben.');
    return;
  }
  const clash = list.find((c) => c.name.toLowerCase() === name.toLowerCase()
    && (collDialogMode === 'new' || c.id !== session.activeCollection)); // beim Umbenennen darf der eigene Name bleiben
  if (clash || [_t('Wunschliste'), 'wunschliste'].some((w) => w.toLowerCase() === name.toLowerCase())) {
    els.collError.textContent = _t('Diesen Namen gibt es schon.');
    return;
  }
  if (collDialogMode === 'new') {
    const id = newId();
    list.push({ id, name });
    session.activeCollection = id;
  } else {
    const current = list.find((c) => c.id === session.activeCollection);
    if (current) current.name = name;
  }
  saveCollections(list);
  save(CONFIG.storage.activeCollection, session.activeCollection);
  els.collDialog.close();
  renderCollection();
}

function deleteActiveCollection() {
  els.collectionMenuBox.hidden = true;
  // Feste Sammlungen: erklären statt still nichts zu tun
  const why = {
    [ALL]: _t('„Alle Sammlungen“ ist nur eine Ansicht. Wähle oben die Sammlung, die du löschen willst.'),
    [WISHLIST]: _t('Die Wunschliste kann nicht gelöscht werden – du kannst aber einzelne Karten daraus entfernen.'),
    [MAIN_COLLECTION]: _t('„{0}“ ist deine Hauptsammlung und bleibt immer bestehen. Du kannst sie umbenennen; löschen lassen sich nur selbst angelegte Sammlungen.', collectionName(MAIN_COLLECTION)),
  }[session.activeCollection];
  if (why) {
    window.alert(why);
    return;
  }
  const name = collectionName(session.activeCollection);
  const count = getCollection().filter((e) => e.collectionId === session.activeCollection).length;
  const question = count
    ? _tn(count, 'Sammlung „{1}“ löschen? Ihr Eintrag wird nach „Meine Sammlung“ verschoben.', 'Sammlung „{1}“ löschen? Ihre {0} Einträge werden nach „Meine Sammlung“ verschoben.', name)
    : _t('Sammlung „{0}“ löschen?', name);
  if (!window.confirm(question)) return;
  takeSnapshot('vor Löschen einer Sammlung');
  const collection = getCollection();
  const moved = [];
  collection.forEach((e) => {
    if (e.collectionId === session.activeCollection) moved.push({ ...e, collectionId: MAIN_COLLECTION });
  });
  const rest = collection.filter((e) => e.collectionId !== session.activeCollection);
  moved.forEach((e) => mergeInto(rest, e));
  saveCollections(getCollections().filter((c) => c.id !== session.activeCollection));
  session.activeCollection = MAIN_COLLECTION;
  save(CONFIG.storage.activeCollection, session.activeCollection);
  saveCollection(rest);
  setCollectionStatus(_t('Sammlung „{0}“ gelöscht.', name));
}

/* Liste als Text teilen (z. B. Tausch- oder Wunschliste per WhatsApp) */

async function shareList() {
  const list = filteredCollection();
  if (!list.length) return;
  const mark = els.filterMark.value;
  const title = session.activeCollection === WISHLIST
    ? _t('Suche (Wunschliste)')
    : MARKS[mark] ? `${MARKS[mark]} (${collectionName(session.activeCollection)})` : collectionName(session.activeCollection);
  const lines = [...list].sort((a, b) => a.name.localeCompare(b.name, 'de')).map((e) => {
    const details = [e.code, LANG_NAMES[e.language], CONDITIONS[e.condition], EDITIONS[e.edition]].filter(Boolean).join(', ');
    return `${e.quantity}× ${e.name}${details ? ` (${details})` : ''}`;
  });
  const text = [`${title}:`, ...lines, '', _t('– erstellt mit YGO Scanner')].join('\n');
  await shareText(title, text);
}

// Text teilen (Android-Teilen-Menü / Browser) oder notfalls in die Zwischenablage
export async function shareText(title, text) {
  try {
    if (IS_NATIVE && nativePlugin('Share')?.share) {
      await nativePlugin('Share').share({ title, text, dialogTitle: _t('Liste teilen') });
    } else if (navigator.share) {
      await navigator.share({ title, text });
    } else {
      await navigator.clipboard.writeText(text);
      showToast(_t('Liste in die Zwischenablage kopiert.'));
    }
  } catch (err) {
    if (err?.name !== 'AbortError' && !/cancel/i.test(err?.message ?? '')) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(_t('Liste in die Zwischenablage kopiert.'));
      } catch {
        setCollectionStatus(_t('Teilen nicht möglich.'));
      }
    }
  }
}

/* Preise aktualisieren */

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function updateAllPrices() {
  const collection = getCollection();
  // Gegradete Karten und versiegelte Produkte haben eigene Preise – nicht mit dem Kartenpreis überschreiben
  const targets = collection.filter((e) => !e.priceManual && !e.gradeCompany && e.kind !== 'sealed');
  if (!targets.length) {
    setCollectionStatus(_t('Alle Preise sind manuell gesetzt – nichts zu aktualisieren.'));
    return;
  }
  if (!navigator.onLine) {
    setCollectionStatus(_t('Keine Internetverbindung.'));
    return;
  }

  // Jede Karte nur einmal abfragen, auch wenn sie mehrfach in der Sammlung ist
  const groups = new Map();
  targets.forEach((e) => {
    const key = `${e.name.toLowerCase()}|${e.language}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });

  els.updatePrices.disabled = true;
  let done = 0;
  let updated = 0;
  let failed = 0;
  const now = new Date().toISOString();

  for (const entries of groups.values()) {
    done++;
    setCollectionStatus(_t('Aktualisiere Preise… {0}/{1}', done, groups.size));
    try {
      const { name, language } = entries[0];
      let cards = await fetchCards(name, language);
      if (!cards.length && API_LANG[language]) cards = await fetchCards(name, 'EN');
      const card = cards.length ? pickCard(cards, name) : null;
      const price = toPrice(card?.card_prices?.[0]?.cardmarket_price);
      if (price != null && price > 0) {
        entries.forEach((e) => { e.price = price; e.priceUpdated = now; });
        recordPrices(entries.map((e) => ({ card: e, price })));
        updated += entries.length;
      } else {
        failed += entries.length;
      }
    } catch {
      failed += entries.length;
    }
    await sleep(120); // API schonen (Limit: 20 Anfragen/Sekunde)
  }

  saveCollection(collection);
  els.updatePrices.disabled = false;
  setCollectionStatus(
    _tn(updated, '{0} Preis aktualisiert', '{0} Preise aktualisiert') +
    (failed ? _t(', {0} nicht gefunden', failed) : '') +
    _t('. Manuelle Preise wurden nicht verändert.'),
  );
}

/* Export & Import */

// In der Android-App gibt es keine Browser-Downloads → Datei speichern und Teilen-Menü öffnen
async function shareFileNative(filename, content) {
  const { Filesystem, Share } = window.Capacitor.Plugins;
  const file = await Filesystem.writeFile({ path: filename, data: content, directory: 'CACHE', encoding: 'utf8' });
  await Share.share({ title: filename, files: [file.uri], dialogTitle: _t('Datei speichern oder teilen') });
}

export function downloadFile(filename, content, type) {
  if (IS_NATIVE) {
    shareFileNative(filename, content).catch((err) => {
      if (!/cancel/i.test(err?.message ?? '')) setCollectionStatus(_t('Export fehlgeschlagen: {0}', err.message));
    });
    return;
  }
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = el('a', null, { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


function exportCsv() {
  const collection = getCollection();
  if (!collection.length) return;

  const esc = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@]/.test(text)) text = `'${text}`; // schützt vor Formel-Ausführung in Excel
    return `"${text.replace(/"/g, '""')}"`;
  };
  const num = (value) => (value == null ? '' : value.toFixed(2).replace('.', ','));

  const header = [_t('Sammlung'), _t('Markierung'), _t('Name'), _t('Set-Code'), _t('Seltenheit'), _t('Sprache'), _t('Zustand'), _t('Auflage'), _t('Anzahl'), _t('Preis/Stück (€)'), _t('Gesamt (€)'), _t('Preis manuell'), _t('Preis vom'), _t('Echtheits-Check'), _t('Notiz'), _t('Hinzugefügt'), _t('Einkaufspreis/Stück (€)'), _t('Gekauft am'), _t('Lagerort')];
  const rows = collection.map((e) => [
    esc(collectionName(e.collectionId)), esc(MARKS[e.mark] ?? ''),
    esc(e.name), esc(e.code), esc(e.rarity), esc(LANG_NAMES[e.language]), esc(CONDITIONS[e.condition]),
    esc(EDITIONS[e.edition]), e.quantity, num(e.price), num(e.price == null ? null : entryValue(e)),
    e.priceManual ? _t('Ja') : _t('Nein'), e.priceUpdated ? e.priceUpdated.slice(0, 10) : '',
    esc(e.auth ? `${e.auth.verdict}${e.auth.score != null ? ` (${e.auth.score} %)` : ''}` : ''), esc(e.note), e.added.slice(0, 10),
    num(e.purchase), e.purchased ?? '', esc(e.location),
  ].join(';'));

  // BOM + Semikolon, damit Excel (deutsch) Umlaute und Spalten richtig erkennt
  downloadFile(`ygo-sammlung-${localDay()}.csv`, `﻿${[header.join(';'), ...rows].join('\r\n')}`, 'text/csv;charset=utf-8');
  setCollectionStatus(_t('CSV exportiert.'));
}

// Vollständiges Backup (Sammlungen, Decks, Historie) – siehe js/backup.js
function exportBackup() {
  backupNow();
}

export async function importBackup(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  try {
    if (file.size > 80 * 1024 * 1024) throw new Error(_t('Datei ist zu groß.'));
    importBackupData(JSON.parse(await file.text()));
  } catch (err) {
    setCollectionStatus(_t('Import fehlgeschlagen: {0}', err instanceof SyntaxError ? _t('Datei ist kein gültiges JSON.') : err.message));
  }
}

// Backup-Inhalt übernehmen (aus Datei, Android-Sicherung oder Google Drive); wirft bei ungültigen Daten
// Listen mit ID zusammenführen: Vorhandenes bleibt, nur neue IDs kommen dazu
function mergeById(current, incoming) {
  const known = new Map(current.map((x) => [x.id, x]));
  incoming.forEach((x) => { if (x && typeof x.id === 'string' && !known.has(x.id)) known.set(x.id, x); });
  return [...known.values()];
}

// Nebendaten aus dem Backup: Spielstand, Verkäufe, Öffnungen, Fotos, Sammlungsnamen, Historie
function importBackupExtras(data, entries) {
  // Spielstand (Rang, Siege) übernehmen, wenn er weiter ist als der aktuelle
  if (data?.game && typeof data.game === 'object') {
    const incomingXp = Number.isInteger(data.game.xp) ? data.game.xp : 0;
    if (incomingXp > getProfile().xp) save(PROFILE_KEY, data.game);
  }
  if (Array.isArray(data?.sales)) save(SALES_KEY, mergeById(getSales(), data.sales));
  if (Array.isArray(data?.openings)) save(OPENINGS_KEY, mergeById(getOpenings(), data.openings));
  if (data?.photos && typeof data.photos === 'object') {
    entries.forEach((e) => { if (isPhoto(data.photos[e.id])) PhotoDB.set(e.id, data.photos[e.id]); });
  }
  // Sammlungs-Namen übernehmen (bestehende bleiben)
  if (Array.isArray(data?.collections)) {
    const known = getCollections();
    data.collections
      .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && ![WISHLIST, ALL].includes(c.id))
      .forEach((c) => {
        if (!known.some((k) => k.id === c.id)) known.push({ id: c.id.slice(0, 64), name: c.name.trim().slice(0, 40) || _t('Sammlung') });
      });
    saveCollections(known);
  }
  if (Array.isArray(data?.history) && !getHistory().length) {
    save(CONFIG.storage.history, data.history
      .filter((h) => h && typeof h.date === 'string' && !Number.isNaN(Date.parse(h.date)))
      .slice(0, CONFIG.maxHistory));
    renderHistory();
  }
}

// Gleiche ID → überschreiben, neue ID → hinzufügen (mehrfacher Import erzeugt keine Duplikate)
function upsertById(current, incoming) {
  const byId = new Map(current.map((x) => [x.id, x]));
  let added = 0;
  incoming.forEach((x) => {
    if (!byId.has(x.id)) added++;
    byId.set(x.id, x);
  });
  return { list: [...byId.values()], added, replaced: incoming.length - added };
}

export function importBackupData(data) {
  const incoming = Array.isArray(data) ? data : data?.collection;
  const incomingDecks = Array.isArray(data?.decks) ? data.decks.map(sanitizeDeck).filter(Boolean) : [];
  if (!Array.isArray(incoming) && !incomingDecks.length) throw new Error(_t('Keine gültige Backup-Datei.'));
  const entries = (incoming ?? []).map(sanitizeEntry).filter(Boolean);
  if (!entries.length && !incomingDecks.length) throw new Error(_t('Backup enthält keine Karten und keine Decks.'));
  takeSnapshot('vor Import'); // falls der Import etwas durcheinanderbringt

  const cards = upsertById(getCollection(), entries);
  importBackupExtras(data, entries);
  const decks = upsertById(getDecks(), incomingDecks);
  if (incomingDecks.length) saveDecks(decks.list);
  saveCollection(cards.list);

  const message = _t('Backup geladen: {0} neu, {1} aktualisiert', pl(cards.added, 'Karte', 'Karten'), cards.replaced)
    + (incomingDecks.length ? `, ${pl(incomingDecks.length, 'Deck', 'Decks')} (${decks.added} neu)` : '') + '.';
  setCollectionStatus(message);
  showToast(message);
  return message;
}

export function initCollection() {
  renderCollection();
  els.addFromPrice.addEventListener('click', () => {
    if (session.lastLookup) openCardDialog({ ...session.lastLookup, auth: authSummary() });
  });
  els.addManual.addEventListener('click', () => openCardDialog({ name: els.cardName.value.trim() }));
  els.collectionSearch.addEventListener('input', renderCollection);
  els.filterLanguage.addEventListener('change', renderCollection);
  els.sortCollection.addEventListener('change', renderCollection);
  els.collectionList.addEventListener('click', handleCollectionClick);
  els.collectionSelect.addEventListener('change', () => {
    session.activeCollection = els.collectionSelect.value;
    save(CONFIG.storage.activeCollection, session.activeCollection);
    els.collectionMenuBox.hidden = true;
    renderCollection();
  });
  els.collectionMenu.addEventListener('click', () => {
    els.collectionMenuBox.hidden = !els.collectionMenuBox.hidden;
    els.collectionMenu.setAttribute('aria-expanded', String(!els.collectionMenuBox.hidden));
  });
  els.collNew.addEventListener('click', () => openCollDialog('new'));
  els.collRename.addEventListener('click', () => openCollDialog('rename'));
  els.collDelete.addEventListener('click', deleteActiveCollection);
  els.collForm.addEventListener('submit', handleCollSubmit);
  els.collCancel.addEventListener('click', () => els.collDialog.close());
  els.moveForm.addEventListener('submit', handleMove);
  els.moveCancel.addEventListener('click', () => els.moveDialog.close());
  els.filterMark.addEventListener('change', renderCollection);
  els.filterEdition.addEventListener('change', renderCollection);
  els.shareList.addEventListener('click', shareList);
  els.seriesTarget.addEventListener('change', () => save(CONFIG.storage.target, els.seriesTarget.value));
  els.updatePrices.addEventListener('click', updateAllPrices);
  els.exportCsv.addEventListener('click', exportCsv);
  els.exportBackup.addEventListener('click', exportBackup);
  els.importBackup.addEventListener('change', importBackup);
  els.cardForm.addEventListener('submit', handleCardSubmit);
  els.cancelDialog.addEventListener('click', closeCardDialog);
  els.fKind.addEventListener('click', (event) => {
    const button = event.target.closest('[data-kind]');
    if (button) setDialogKind(button.dataset.kind);
  });
  els.fGradeCompany.addEventListener('change', updateGradeFields);
  els.addSealed.addEventListener('click', () => openCardDialog({ kind: 'sealed' }));
  els.cardDialog.addEventListener('close', () => { session.editingId = null; });
  // Tippen auf den abgedunkelten Hintergrund schließt den Dialog
  els.cardDialog.addEventListener('click', (event) => {
    if (event.target === els.cardDialog) closeCardDialog();
  });

  // Änderungen aus einem anderen Tab übernehmen
  window.addEventListener('ygo-store', ({ detail }) => {
    if (detail.key === CONFIG.storage.collection) renderCollection();
  });
}
