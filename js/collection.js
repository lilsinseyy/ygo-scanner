// Sammlungsdaten: Einträge prüfen, laden, speichern und zusammenführen

import { _t } from './i18n.js';
import { CONDITIONS, CONFIG, EDITIONS, el, LANG_NAMES, newId, present, session, toPrice } from './core.js';
import { Events } from './events.js';
import { load, save, Store } from './store.js';
import { normalizeName } from './cardtext.js';

/* ---------- Sammlung ---------- */

/** @type {string | null} */
let batchTime = null;

/** Zeit für Einträge ohne Datum (ältere Daten): im selben Einlesen für alle gleich – sonst hinge ihre
 *  Reihenfolge unter „Neueste zuerst“ davon ab, ob dabei zufällig eine Millisekunde verstrich. */
function undatedTime() {
  if (!batchTime) {
    batchTime = new Date().toISOString();
    queueMicrotask(() => { batchTime = null; });
  }
  return batchTime;
}

// Bringt jeden Eintrag (auch aus importierten Backups) in eine sichere, einheitliche Form
/** @typedef {NonNullable<ReturnType<typeof sanitizeEntry>>} CollectionEntry */

/** @param {any} raw */
export function sanitizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = trimmed(raw.name, 120);
  if (!name) return null;
  return {
    id: shortId(raw.id) ?? newId(),
    name,
    code: trimmed(raw.code, 20).toUpperCase(),
    rarity: trimmed(raw.rarity, 60),
    language: LANG_NAMES[raw.language] ? raw.language : 'EN',
    condition: CONDITIONS[raw.condition] ? raw.condition : 'NM',
    // ältere Einträge kannten nur "1. Auflage ja/nein"
    edition: EDITIONS[raw.edition] ? raw.edition : (raw.firstEdition ? 'first' : 'unlimited'),
    quantity: Math.min(999, Math.max(1, Number.parseInt(raw.quantity, 10) || 1)),
    ...sanitizePriceFields(raw),
    note: String(raw.note ?? '').slice(0, 300),
    auth: sanitizeAuth(raw.auth),
    cardId: Number.isInteger(raw.cardId) ? raw.cardId : null, // Datenbank-ID (für Decks)
    // Bild-ID eines alternativen Artworks; null = Standard-Artwork (dessen Bild-ID ist die Karten-ID)
    imageId: Number.isInteger(raw.imageId) && raw.imageId !== raw.cardId ? raw.imageId : null,
    collectionId: shortId(raw.collectionId) ?? MAIN_COLLECTION,
    mark: MARKS[raw.mark] ? raw.mark : '',
    archetype: typeof raw.archetype === 'string' ? raw.archetype.slice(0, 60) : '',
    grading: sanitizeGrading(raw.grading),
    target: toPrice(raw.target), // Preisalarm (nur Wunschliste)
    purchase: toPrice(raw.purchase),
    purchased: typeof raw.purchased === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.purchased) ? raw.purchased.slice(0, 10) : null,
    location: trimmed(raw.location, 60), // Lagerort, z. B. „Ordner 2, S. 4“
    ...sanitizeKindFields(raw),
    added: typeof raw.added === 'string' ? raw.added : undatedTime(),
  };
}

/** @param {unknown} value @param {number} max */
function trimmed(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

/** @param {unknown} value @returns {string | null} */
function shortId(value) {
  return typeof value === 'string' && value ? value.slice(0, 64) : null;
}

// Preis, ob von Hand eingetragen, wie sicher (siehe printPrice) und wann zuletzt aktualisiert
/** @param {any} raw */
function sanitizePriceFields(raw) {
  const priceManual = Boolean(raw.priceManual);
  /** @type {PriceKind} */
  const priceKind = !priceManual && (raw.priceKind === 'estimate' || raw.priceKind === 'min') ? raw.priceKind : '';
  return {
    price: toPrice(raw.price),
    priceManual,
    priceKind,
    priceUpdated: typeof raw.priceUpdated === 'string' ? raw.priceUpdated : null,
  };
}

// Karte oder versiegeltes Produkt; bei Karten von einer Grading-Firma: Note und Zertifikat
/** @param {any} raw */
function sanitizeKindFields(raw) {
  const sealed = raw.kind === 'sealed';
  const graded = GRADERS.includes(raw.gradeCompany);
  const grade = String(raw.grade ?? '').replace(',', '.');
  return {
    kind: sealed ? 'sealed' : 'card',
    product: PRODUCTS[raw.product] ? raw.product : (sealed ? 'other' : ''),
    gradeCompany: graded ? raw.gradeCompany : '',
    grade: graded && /^\d{1,2}(\.5)?$/.test(grade) ? grade : '',
    cert: graded ? String(raw.cert ?? '').replace(/[^\dA-Za-z-]/g, '').slice(0, 20) : '',
  };
}

/* Mehrere Sammlungen: jede Karte gehört zu genau einer (= wo sie liegt).
   Die Wunschliste ist eine besondere Sammlung für Karten, die du noch nicht hast. */

export const MAIN_COLLECTION = 'main';
export const WISHLIST = 'wishlist';
export const ALL = 'all';
/** @type {Record<string, string>} */
export const MARKS = { trade: _t('Zum Tauschen'), sell: _t('Zu verkaufen') };
export const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'TAG', 'ACE'];
/** @type {Record<string, string>} */
export const PRODUCTS = { booster: _t('Booster'), display: _t('Display'), structure: _t('Structure Deck'), tin: _t('Tin'), collection: _t('Collection Box'), other: _t('Versiegelt') };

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

/** @param {{ id: string, name: string }[]} list */
export function saveCollections(list) {
  save(CONFIG.storage.collections, list);
}

/** @param {string} id */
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

// Neuer Eintrag aus bekannten Werten (ein fehlender Name wäre ein Programmfehler)
/** @param {Record<string, unknown>} fields */
export function newEntry(fields) {
  const entry = sanitizeEntry(fields);
  if (!entry) throw new Error('Karte ohne Namen');
  return entry;
}

// Fügt einen Eintrag hinzu oder erhöht einen gleichen in derselben Sammlung
/** @param {CollectionEntry[]} collection @param {CollectionEntry} entry */
export function mergeInto(collection, entry) {
  const existing = collection.find((e) => mergeKey(e) === mergeKey(entry));
  if (existing) {
    existing.quantity = Math.min(999, existing.quantity + entry.quantity);
    if (entry.price != null) {
      existing.price = entry.price;
      existing.priceManual = entry.priceManual;
      existing.priceKind = entry.priceKind;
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

/** @param {CardRef} a @param {CardRef} b */
export const sameCard = (a, b) => (a.cardId != null && b.cardId != null
  ? a.cardId === b.cardId
  : normalizeName(a.name) === normalizeName(b.name));

/**
 * Schlüssel „welche Karte ist das?“ – gleich über alle Sprachen, Zustände und Auflagen.
 * Gleich sind Karten mit derselben Datenbank-ID (Spiegelkraft = Mirror Force). Einträge ohne ID
 * (z. B. von Hand eingetragen) gehören dazu, wenn ihr Name in der Sammlung nur zu einer ID passt;
 * sonst zählt der Name. Versiegelte Produkte bleiben einzeln.
 * @param {CollectionEntry[]} collection  Einträge, aus denen Name → ID gelernt wird
 * @returns {(e: Pick<CollectionEntry, 'id' | 'name' | 'cardId' | 'kind'>) => string}
 */
export function cardKeys(collection) {
  /** @type {Map<string, Set<number>>} */
  const idsByName = new Map();
  collection.forEach((e) => {
    if (e.kind !== 'card' || e.cardId == null) return;
    const name = normalizeName(e.name);
    const ids = idsByName.get(name) ?? new Set();
    ids.add(e.cardId);
    idsByName.set(name, ids);
  });
  return (e) => {
    if (e.kind !== 'card') return `item:${e.id}`;
    if (e.cardId != null) return `id:${e.cardId}`;
    const name = normalizeName(e.name);
    const ids = idsByName.get(name);
    return ids?.size === 1 ? `id:${[...ids][0]}` : `name:${name}`;
  };
}

/**
 * Wie oft du eine Karte besitzt – alle Sammlungen außer der Wunschliste, alle Sprachen.
 * Zu verkaufende Karten zählen mit (sie gehören dir noch).
 * @param {{ cardId: number | null, name: string }} card
 * @param {CollectionEntry[]} collection
 * @returns {{ total: number, byLanguage: [string, number][] }}  Sprachen: meiste zuerst
 */
export function ownedSummary(card, collection) {
  const own = collection.filter((e) => e.collectionId !== WISHLIST);
  const keyOf = cardKeys(own);
  const wanted = new Set([keyOf({ id: '', name: card.name, cardId: card.cardId, kind: 'card' })]);
  // Karte mit ID: auch Einträge ohne ID mit genau diesem Namen (deren Name zu keiner ID gehört)
  if (card.cardId != null) wanted.add(`name:${normalizeName(card.name)}`);
  /** @type {Map<string, number>} */
  const byLanguage = new Map();
  let total = 0;
  own.forEach((e) => {
    if (!wanted.has(keyOf(e))) return;
    total += e.quantity;
    byLanguage.set(e.language, (byLanguage.get(e.language) ?? 0) + e.quantity);
  });
  return { total, byLanguage: [...byLanguage].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
}

// Bekommst du eine Karte, verschwindet sie (in dieser Anzahl) von der Wunschliste
/** @param {CollectionEntry[]} collection @param {CardRef} card @param {number} qty */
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

/** @returns {CollectionEntry[]} */
/** Zuletzt eingelesener Stand: gespeicherter Text und die daraus geprüften Einträge
 *  @type {{ json: string | null, list: CollectionEntry[] }} */
let parsed = { json: null, list: [] };

/** Gespeicherte Sammlung, nur neu eingelesen und geprüft, wenn sich ihr Text geändert hat. Bei 7000 Karten
 *  kostete jedes Einlesen spürbar (≈ 3 MB JSON plus Prüfung), und ein einziges Speichern löste bis zu
 *  12 Aufrufe aus, der Start 20 (gemessen). */
function storedCollection() {
  const key = CONFIG.storage.collection;
  const json = Store.get(key);
  if (json === parsed.json) return parsed.list;
  let data;
  try {
    data = json ? JSON.parse(json) : [];
  } catch {
    data = [];
  }
  const list = Array.isArray(data) ? data.map(sanitizeEntry).filter(present) : [];
  parsed = { json, list };
  // Einträge ohne feste ID/Datum einmalig festschreiben – sonst bekämen sie bei jedem Lesen neue Werte
  if (Array.isArray(data) && data.some((e) => e && (typeof e.id !== 'string' || !e.id || typeof e.added !== 'string'))) {
    save(key, list);
    parsed = { json: Store.get(key), list };
  }
  return list;
}

/** @param {CollectionEntry} e @returns {CollectionEntry} */
const copyEntry = (e) => ({ ...e, auth: e.auth && { ...e.auth }, grading: e.grading && { ...e.grading } });

// Liefert Kopien: Aufrufer dürfen sie verändern (und dann speichern), ohne den gemerkten Stand anzutasten
export function getCollection() {
  return storedCollection().map(copyEntry);
}

/** @param {CollectionEntry[]} collection */
export function saveCollection(collection) {
  save(CONFIG.storage.collection, collection);
  Events.emit('collection:changed'); // die Liste zeichnet sich daraufhin neu
}

/** @param {CollectionEntry} e */
export function mergeKey(e) {
  return [e.collectionId, e.name.toLowerCase(), e.code, e.rarity.toLowerCase(), e.imageId ?? '', e.language, e.condition, e.edition,
    e.kind, e.product, e.gradeCompany, e.grade, e.cert || (e.gradeCompany ? e.id : '')].join('|');
}

/** @param {CollectionEntry} e */
export function entryValue(e) {
  return (e.price ?? 0) * e.quantity;
}

/** @param {any} raw */
export function sanitizeAuth(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.verdict !== 'string') return null;
  /** @param {any} v */
  const pct = (v) => (Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : null);
  return {
    verdict: raw.verdict.slice(0, 60),
    level: ['good', 'warn', 'bad'].includes(raw.level) ? raw.level : null,
    score: pct(raw.score),
    coverage: pct(raw.coverage),
    date: typeof raw.date === 'string' ? raw.date.slice(0, 30) : null,
  };
}

/** @param {any} raw */
export function sanitizeGrading(raw) {
  if (!raw || typeof raw !== 'object') return null;
  /** @param {any} v */
  const pct = (v) => (Number.isFinite(v) && v >= 50 && v <= 100 ? Math.round(v) : null);
  const ceiling = Number.isInteger(raw.ceiling) && raw.ceiling >= 1 && raw.ceiling <= 10 ? raw.ceiling : null;
  if (!ceiling) return null;
  return {
    lr: pct(raw.lr), tb: pct(raw.tb), backLr: pct(raw.backLr), backTb: pct(raw.backTb),
    ceiling, date: typeof raw.date === 'string' ? raw.date.slice(0, 30) : null,
  };
}

/**
 * @param {HTMLSelectElement} select
 * @param {{ includeAll?: boolean, includeWishlist?: boolean, exclude?: string | null, value?: string | null }} [options]
 */
export function fillCollectionOptions(select, { includeAll = false, includeWishlist = true, exclude = null, value = null } = {}) {
  select.replaceChildren();
  if (includeAll) select.append(el('option', _t('Alle Sammlungen'), { value: ALL }));
  getCollections().filter((c) => c.id !== exclude).forEach((c) => select.append(el('option', c.name, { value: c.id })));
  if (includeWishlist && exclude !== WISHLIST) select.append(el('option', _t('★ Wunschliste'), { value: WISHLIST }));
  if (value && [...select.options].some((o) => o.value === value)) select.value = value;
}
