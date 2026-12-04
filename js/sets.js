// Sets: Set-Infos aus der Datenbank, Kartennummern und was du davon besitzt

import { loadOnce, toPrice } from './core.js';
import { getCollection, WISHLIST } from './collection.js';
import { load, save } from './store.js';
import { apiGet } from './cardapi.js';

export const SETS_INFO_KEY = 'ygo.setsInfo';

export const ARCH_CARDS_KEY = 'ygo.archetypeCards';

// LOB-DE005 → { prefix: 'LOB', num: '005' }; Speed Duel: SGX1-DEA01 → { prefix: 'SGX1', num: 'A01' }
/** @typedef {{ name: string, total: number, date: string }} SetInfo */
/** @typedef {{ num: string, code: string, name: string, id: number, rarity: string, archetype: string, price: number | null }} SetCard */

/** @param {string | null | undefined} code */
export function splitCode(code) {
  const m = /^([A-Z0-9]+)-[A-Z]{0,2}([A-Z]?\d{2,4})$/.exec(String(code ?? '').toUpperCase());
  if (!m) return null;
  return { prefix: m[1], num: /^\d/.test(m[2]) ? m[2].padStart(3, '0') : m[2] };
}

export const ownedEntries = () => getCollection().filter((e) => e.collectionId !== WISHLIST);

/** @type {() => Promise<Record<string, SetInfo>>} */
export const loadSetsInfo = loadOnce(async () => {
  const cached = load(SETS_INFO_KEY, null);
  if (cached?.sets && Date.now() - Date.parse(cached.updated) < WEEK) return cached.sets;
  const list = await apiGet('cardsets.php', {});
  if (!Array.isArray(list)) return cached?.sets ?? {};
  /** @type {Record<string, SetInfo>} */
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
});

/** @param {string} prefix @param {SetInfo} info @returns {Promise<SetCard[]>} */
export async function loadSetCards(prefix, info) {
  const known = setCardsCache.get(prefix);
  if (known) return known;
  const res = await apiGet('cardinfo.php', { cardset: info.name });
  /** @type {SetCard[]} */
  const cards = [];
  (res?.data ?? []).forEach((/** @type {ApiCard} */ card) => {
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

/** @param {string} prefix */
export function ownedSetNums(prefix, owned = ownedEntries()) {
  return new Set(owned.flatMap((e) => {
    const code = splitCode(e.code);
    return code && code.prefix === prefix ? [code.num] : [];
  }));
}

// Alle Karten eines Archetyps (eine Woche zwischengespeichert), für Fortschritt und Sammelziele
/** @param {string} name @returns {Promise<{ id: number, name: string, archetype: string, price: number | null }[]>} */
export async function loadArchetypeCards(name) {
  const cache = load(ARCH_CARDS_KEY, {}) ?? {};
  const hit = cache[name];
  if (hit && Array.isArray(hit.cards) && Date.now() - Date.parse(hit.updated) < WEEK) return hit.cards;
  const res = await apiGet('cardinfo.php', { archetype: name });
  const cards = (res?.data ?? []).map((/** @type {ApiCard} */ card) => ({ id: card.id, name: card.name, archetype: name, price: apiPrice(card) }));
  if (cards.length) {
    cache[name] = { cards, updated: new Date().toISOString() };
    save(ARCH_CARDS_KEY, cache);
  }
  return cards;
}

const WEEK = 7 * 86_400_000;

/** @type {Map<string, SetCard[]>} */
export const setCardsCache = new Map();

/** @param {ApiCard} card */
export const apiPrice = (card) => toPrice(card.card_prices?.[0]?.cardmarket_price) || null;
