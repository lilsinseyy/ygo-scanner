// Sammelziele: Liste laden und speichern

import { _t, LOCALE } from './i18n.js';
import { newId } from './core.js';
import { entryValue } from './collection.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { normalizeName } from './cardtext.js';
import {
  ARCH_CARDS_KEY, loadArchetypeCards, loadSetCards, loadSetsInfo, ownedEntries, ownedSetNums,
  SETS_INFO_KEY,
} from './sets.js';
import { getDecks } from './decks-data.js';

const GOALS_KEY = 'ygo.goals';

export const MAX_GOALS = 12;

export const euroWhole = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

export const GOAL_TYPES = {
  set: { label: () => _t('Set komplett'), input: 'text', placeholder: () => _t('Set-Code, z. B. LOB') },
  archetype: { label: () => _t('Archetyp komplett'), input: 'text', placeholder: () => _t('z. B. Blue-Eyes') },
  deck: { label: () => _t('Deck komplett'), input: 'deck' },
  value: { label: () => _t('Sammlungswert'), input: 'number', placeholder: () => _t('Betrag in €') },
  cards: { label: () => _t('Anzahl Karten'), input: 'number', placeholder: () => _t('z. B. 1000') },
};

export function getGoals() {
  const raw = load(GOALS_KEY, []);
  return (Array.isArray(raw) ? raw : []).filter((g) => g && GOAL_TYPES[g.type] && g.ref != null).map((g) => ({
    id: typeof g.id === 'string' ? g.id : newId(),
    type: g.type,
    ref: ['value', 'cards'].includes(g.type) ? Math.max(1, Math.round(Number(g.ref)) || 1) : String(g.ref).slice(0, 80),
    name: String(g.name ?? '').slice(0, 80),
    done: typeof g.done === 'string' ? g.done : null,
  })).slice(0, MAX_GOALS);
}

export function saveGoals(goals) {
  save(GOALS_KEY, goals);
  Events.emit('goals:changed');
}

// Wie oft besitzt du eine Karte (ohne Wunschliste)? Nach Datenbank-ID oder Name
function ownedCounter(owned = ownedEntries()) {
  const counts = new Map();
  owned.filter((e) => e.kind !== 'sealed').forEach((e) => {
    [e.cardId != null ? `id:${e.cardId}` : null, `name:${normalizeName(e.name)}`].filter(Boolean)
      .forEach((k) => counts.set(k, (counts.get(k) ?? 0) + e.quantity));
  });
  return (card) => Math.max(counts.get(`id:${card.id}`) ?? 0, counts.get(`name:${normalizeName(card.name)}`) ?? 0);
}

// Kartenlisten: online laden oder (beim stillen Prüfen) nur aus dem Zwischenspeicher
async function goalSetInfo(ref, online) {
  const sets = online ? await loadSetsInfo() : load(SETS_INFO_KEY, null)?.sets;
  return sets?.[ref] ?? null;
}

async function goalArchetypeCards(ref, online) {
  if (online) return loadArchetypeCards(ref);
  return load(ARCH_CARDS_KEY, {})?.[ref]?.cards ?? null;
}

/* Ergebnis: { have, total, money?, missing? } – missing = fehlende Karten mit Preis, falls bekannt */
export async function goalProgress(goal, { online = true } = {}) {
  const owned = ownedEntries();
  const count = ownedCounter(owned);
  switch (goal.type) {
    case 'set': {
      const info = await goalSetInfo(goal.ref, online);
      if (!info) return null;
      const nums = ownedSetNums(goal.ref, owned);
      const result = { have: Math.min(nums.size, info.total), total: info.total };
      if (online) result.missing = (await loadSetCards(goal.ref, info)).filter((c) => !nums.has(c.num)).map((c) => ({ ...c, need: 1 }));
      return result;
    }
    case 'archetype': {
      const cards = await goalArchetypeCards(goal.ref, online);
      if (!cards?.length) return null;
      const missing = cards.filter((c) => !count(c)).map((c) => ({ ...c, need: 1 }));
      return { have: cards.length - missing.length, total: cards.length, missing };
    }
    case 'deck': {
      const deck = getDecks().find((d) => d.id === goal.ref);
      if (!deck) return null;
      const need = new Map();
      ['main', 'extra', 'side'].forEach((part) => deck[part].forEach((c) => {
        const prev = need.get(c.id);
        need.set(c.id, { ...c, qty: (prev?.qty ?? 0) + c.qty });
      }));
      const rows = [...need.values()];
      const missing = rows.map((c) => ({ ...c, need: Math.max(0, c.qty - count(c)) })).filter((c) => c.need > 0);
      const total = rows.reduce((s, c) => s + c.qty, 0);
      return { have: total - missing.reduce((s, c) => s + c.need, 0), total, missing };
    }
    case 'value': {
      const value = owned.reduce((s, e) => s + entryValue(e), 0);
      return { have: Math.min(value, goal.ref), total: goal.ref, money: true };
    }
    default: {
      const cards = owned.filter((e) => e.kind !== 'sealed').reduce((s, e) => s + e.quantity, 0);
      return { have: Math.min(cards, goal.ref), total: goal.ref };
    }
  }
}

export const goalReached = (p) => p != null && p.total > 0 && p.have >= p.total;
