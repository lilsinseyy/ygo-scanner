// Kartendialog: Karte hinzufügen oder bearbeiten

import { _t } from './i18n.js';
import {
  $$, CONDITIONS, CONFIG, EDITIONS, els, LANG_NAMES, localDay, newId, session, targetClosest,
  toPrice,
} from './core.js';
import {
  collectionName, defaultTarget, fillCollectionOptions, getCollection, GRADERS, MARKS, mergeInto,
  mergeKey, newEntry, PRODUCTS, removeFromWishlist, saveCollection, WISHLIST,
} from './collection.js';
import { authSummary } from './auth.js';
import { isPhoto, PhotoDB } from './photos.js';
import { fillLocationSuggestions } from './market.js';
import { markNews } from './nav.js';
import { Events } from './events.js';
import { save } from './store.js';
import { showToast } from './toast.js';

/** @type {CollectionEntry['auth']} Check-Ergebnis, das mit dem Dialog gespeichert wird */
let dialogAuth = null;
/** @type {number | null} Datenbank-ID der Karte im Dialog */
let dialogCardId = null;
/** @type {{ photo?: string | null, archetype?: string, grading?: CollectionEntry['grading'], priceKind?: PriceKind }} wird mit dem Dialog gespeichert */
let dialogExtra = {};
/** @type {string | null} ID des Eintrags, der im Dialog bearbeitet wird */
let editingId = null;
/** @type {number | null} vorbefüllter API-Preis, um manuelle Änderungen zu erkennen */
let dialogApiPrice = null;

let dialogKind = 'card';

/** @param {string} kind  card oder sealed */
function setDialogKind(kind) {
  dialogKind = kind;
  $$('[data-kind]', els.fKind).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
  $$('.card-only', els.cardDialog).forEach((n) => { n.hidden = kind !== 'card'; });
  $$('.sealed-only', els.cardDialog).forEach((n) => { n.hidden = kind !== 'sealed'; });
  els.fNameLabel.textContent = kind === 'sealed' ? _t('Produktname *') : _t('Kartenname *');
  els.fName.placeholder = kind === 'sealed' ? _t('z. B. Legend of Blue Eyes Booster') : '';
}

function updateGradeFields() {
  const graded = Boolean(els.fGradeCompany.value);
  els.fGrade.hidden = !graded;
  els.fCert.hidden = !graded;
}

/** @param {Record<string, any>} [prefill]  Eintrag, Preisabfrage oder einzelne Felder @param {string | null} [id]  beim Bearbeiten */
export function openCardDialog(prefill = {}, id = null) {
  editingId = id;
  els.dialogTitle.textContent = id ? _t('Karte bearbeiten') : _t('Karte hinzufügen');
  fillCardFields(prefill);
  fillKindFields(prefill);
  fillMoneyFields(prefill);
  rememberHiddenData(prefill);
  fillCollectionOptions(els.fCollection, { value: prefill.collectionId ?? defaultTarget() });
  els.fMark.value = MARKS[prefill.mark] ? prefill.mark : '';
  els.fTargetRow.hidden = els.fCollection.value !== WISHLIST;
  els.formError.textContent = '';

  if (typeof els.cardDialog.showModal === 'function') {
    els.cardDialog.showModal();
  } else {
    els.cardDialog.setAttribute('open', ''); // sehr alte Browser
  }
  els.fName.focus();
}

/** @param {Record<string, any>} prefill */
function fillCardFields(prefill) {
  els.fName.value = prefill.name ?? '';
  els.fCode.value = prefill.code ?? '';
  els.fRarity.value = prefill.rarity ?? '';
  els.fLanguage.value = LANG_NAMES[prefill.language] ? prefill.language : els.language.value;
  els.fCondition.value = CONDITIONS[prefill.condition] ? prefill.condition : 'NM';
  els.fQuantity.value = prefill.quantity ?? 1;
  els.fEdition.value = EDITIONS[prefill.edition] ? prefill.edition : (prefill.firstEdition ? 'first' : 'unlimited');
  els.fNote.value = prefill.note ?? '';
}

// Karte oder Versiegeltes; Grading-Firma, Note und Zertifikat
/** @param {Record<string, any>} prefill */
function fillKindFields(prefill) {
  setDialogKind(prefill.kind === 'sealed' ? 'sealed' : 'card');
  els.fProduct.value = PRODUCTS[prefill.product] ? prefill.product : 'booster';
  els.fGradeCompany.value = GRADERS.includes(prefill.gradeCompany) ? prefill.gradeCompany : '';
  els.fGrade.value = prefill.grade ?? '';
  els.fCert.value = prefill.cert ?? '';
  updateGradeFields();
}

// Preis, Wunschpreis, Einkauf und Lagerort
/** @param {Record<string, any>} prefill */
function fillMoneyFields(prefill) {
  /** @param {number | null | undefined} value */
  const money = (value) => (value != null ? value.toFixed(2) : '');
  els.fPrice.value = money(prefill.price);
  els.fTarget.value = money(prefill.target);
  els.fPurchase.value = money(prefill.purchase);
  els.fPurchased.value = prefill.purchased ?? '';
  els.fLocation.value = prefill.location ?? '';
  fillLocationSuggestions();
}

// Was nicht im Formular steht, aber mit dem Eintrag gespeichert wird
/** @param {Record<string, any>} prefill */
function rememberHiddenData(prefill) {
  dialogApiPrice = prefill.priceManual ? null : (prefill.price ?? null);
  dialogAuth = prefill.auth ?? null;
  dialogCardId = prefill.cardId ?? null;
  dialogExtra = { photo: isPhoto(prefill.photo) ? prefill.photo : null, archetype: prefill.archetype ?? '', grading: prefill.grading ?? null, priceKind: prefill.priceKind ?? '' };
}

function closeCardDialog() {
  if (typeof els.cardDialog.close === 'function') els.cardDialog.close();
  else els.cardDialog.removeAttribute('open');
  editingId = null;
}

// Eingaben im Kartendialog prüfen; bei Fehler Hinweis zeigen und null zurückgeben
function readCardForm() {
  const name = els.fName.value.trim();
  const quantity = Number.parseInt(els.fQuantity.value, 10);
  const priceRaw = els.fPrice.value.trim();
  const price = priceRaw === '' ? null : toPrice(priceRaw);
  /** @param {string} text @param {HTMLElement} field */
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

/** @param {{ name: string, quantity: number, price: number | null }} input */
function buildEntryFromForm({ name, quantity, price }) {
  const priceManual = price != null && price !== dialogApiPrice;
  const hasPurchase = els.fPurchase.value.trim() !== '';
  return newEntry({
    id: editingId ?? newId(),
    name,
    code: els.fCode.value,
    rarity: els.fRarity.value,
    language: els.fLanguage.value,
    condition: els.fCondition.value,
    edition: els.fEdition.value,
    quantity,
    price,
    priceManual,
    priceKind: priceManual ? '' : dialogExtra.priceKind,
    priceUpdated: price != null && !priceManual ? new Date().toISOString() : null,
    note: els.fNote.value,
    auth: dialogAuth,
    cardId: dialogCardId,
    archetype: dialogExtra.archetype,
    grading: dialogExtra.grading,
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
/** @param {CollectionEntry[]} collection @param {CollectionEntry} data */
function replaceEntry(collection, data) {
  const index = collection.findIndex((e) => e.id === editingId);
  if (index === -1) {
    collection.unshift(data);
  } else {
    data.added = collection[index].added;
    data.archetype = data.archetype || collection[index].archetype;
    data.grading = data.grading ?? collection[index].grading;
    collection[index] = data;
  }
  els.collectionStatus.textContent = _t('„{0}“ aktualisiert.', data.name);
  return collection;
}

// Neu: gleiche Karte (Sammlung, Name, Set, Sprache, Zustand, Auflage) → Anzahl erhöhen; Wunschliste abhaken
/** @param {CollectionEntry[]} collection @param {CollectionEntry} data */
function addEntry(collection, data) {
  const before = collection.find((e) => mergeKey(e) === mergeKey(data));
  const merged = mergeInto(collection, data);
  if (dialogExtra.photo) PhotoDB.set(merged.id, dialogExtra.photo);
  Events.emit('card:added', { entry: data, qty: data.quantity });
  const where = collectionName(data.collectionId);
  els.collectionStatus.textContent = before
    ? _t('„{0}“ war schon in „{1}“ – jetzt {2}×.', data.name, where, merged.quantity)
    : _t('„{0}“ zu „{1}“ hinzugefügt.', data.name, where);
  save(CONFIG.storage.target, data.collectionId);
  if (data.collectionId === WISHLIST) return collection;
  const result = removeFromWishlist(collection, data, data.quantity);
  if (result.removed) showToast(_t('★ {0}× {1} von der Wunschliste gestrichen', result.removed, data.name));
  return result.list;
}

/** @param {Event} event */
function handleCardSubmit(event) {
  event.preventDefault();
  const input = readCardForm();
  if (!input) return;
  const data = buildEntryFromForm(input);
  const collection = editingId ? replaceEntry(getCollection(), data) : addEntry(getCollection(), data);
  saveCollection(collection);
  closeCardDialog();
  markNews('sammlung');
}

export function initCardDialog() {
  els.addFromPrice.addEventListener('click', () => {
    if (session.lastLookup) openCardDialog({ ...session.lastLookup, auth: authSummary() });
  });
  els.addManual.addEventListener('click', () => openCardDialog({ name: els.cardName.value.trim() }));
  els.cardForm.addEventListener('submit', handleCardSubmit);
  els.cancelDialog.addEventListener('click', closeCardDialog);
  els.fKind.addEventListener('click', (event) => {
    const button = targetClosest(event, '[data-kind]');
    if (button) setDialogKind(button.dataset.kind ?? 'card');
  });
  els.fGradeCompany.addEventListener('change', updateGradeFields);
  els.addSealed.addEventListener('click', () => openCardDialog({ kind: 'sealed' }));
  els.cardDialog.addEventListener('close', () => { editingId = null; });
  // Tippen auf den abgedunkelten Hintergrund schließt den Dialog
  els.cardDialog.addEventListener('click', (event) => {
    if (event.target === els.cardDialog) closeCardDialog();
  });
}

