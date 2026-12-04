// Decks: prüfen, laden, speichern und mit der Sammlung abgleichen

import { _t } from './i18n.js';
import { clamp, CONFIG, newId, present, toPrice } from './core.js';
import { getCollection, WISHLIST } from './collection.js';
import { load, save } from './store.js';
import { normalizeName } from './cardtext.js';

export const DECK_LIMITS = { main: [40, 60], extra: [0, 15], side: [0, 15] };

const EXTRA_FRAMES = ['fusion', 'synchro', 'xyz', 'link', 'fusion_pendulum', 'synchro_pendulum', 'xyz_pendulum'];

export const isExtraCard = (card) => EXTRA_FRAMES.includes(card.frameType)
  || /fusion|synchro|xyz|link/i.test(card.type ?? '');

// Nur das Nötigste einer Karte im Deck speichern
export function deckCardFromApi(card) {
  return {
    id: card.id,
    name: card.name,
    type: card.type ?? '',
    extra: isExtraCard(card),
    price: toPrice(card.card_prices?.[0]?.cardmarket_price),
  };
}

export function sanitizeDeckCard(raw) {
  if (!raw || !Number.isInteger(raw.id)) return null;
  return {
    id: raw.id,
    name: String(raw.name ?? _t('Karte {0}', raw.id)).slice(0, 120),
    type: String(raw.type ?? '').slice(0, 60),
    extra: Boolean(raw.extra),
    price: toPrice(raw.price),
    qty: clamp(Number.parseInt(raw.qty, 10) || 1, 1, 3),
  };
}

/** @typedef {ReturnType<typeof deckFrom>} Deck */

export function sanitizeDeck(raw) {
  return raw && typeof raw === 'object' ? deckFrom(raw) : null;
}

// Deck aus einem Objekt; fehlende oder kaputte Felder bekommen Standardwerte
export function deckFrom(raw) {
  const part = (list) => (Array.isArray(list) ? list.map(sanitizeDeckCard).filter(present) : []);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : newId(),
    name: String(raw.name ?? _t('Deck')).trim().slice(0, 60) || _t('Deck'),
    main: part(raw.main),
    extra: part(raw.extra),
    side: part(raw.side),
    starters: Array.isArray(raw.starters) ? [...new Set(raw.starters.filter(Number.isInteger))].slice(0, 60) : [],
    going: raw.going === 'second' ? 'second' : 'first',
    updated: typeof raw.updated === 'string' ? raw.updated : new Date().toISOString(),
  };
}

/** @returns {Deck[]} */
export function getDecks() {
  const data = load(CONFIG.storage.decks, []);
  if (!Array.isArray(data)) return [];
  const list = data.map(sanitizeDeck).filter(present);
  if (data.some((d) => d && (typeof d.id !== 'string' || !d.id || typeof d.updated !== 'string'))) save(CONFIG.storage.decks, list);
  return list;
}

/** @param {Deck[]} decks */
export function saveDecks(decks) {
  save(CONFIG.storage.decks, decks);
}

export function updateDeck(id, change) {
  const decks = getDecks();
  const deck = decks.find((d) => d.id === id);
  if (!deck) return null;
  change(deck);
  deck.updated = new Date().toISOString();
  saveDecks(decks);
  return deck;
}

export const partCount = (list) => list.reduce((sum, c) => sum + c.qty, 0);

// Zählt über alle Sammlungen – ohne Wunschliste und ohne Karten "zu verkaufen"
export function ownedCount(card, collection) {
  const name = normalizeName(card.name);
  return collection
    .filter((e) => e.collectionId !== WISHLIST && e.mark !== 'sell')
    .filter((e) => (e.cardId != null ? e.cardId === card.id : normalizeName(e.name) === name))
    .reduce((sum, e) => sum + e.quantity, 0);
}

export function missingCards(deck) {
  const collection = getCollection();
  const needed = new Map();
  ['main', 'extra', 'side'].forEach((part) => deck[part].forEach((c) => {
    const n = needed.get(c.id) ?? { ...c, qty: 0 };
    n.qty += c.qty;
    needed.set(c.id, n);
  }));
  return [...needed.values()]
    .map((c) => ({ ...c, owned: ownedCount(c, collection), missing: Math.max(0, c.qty - ownedCount(c, collection)) }))
    .filter((c) => c.missing > 0);
}
