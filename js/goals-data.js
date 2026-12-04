// Sammelziele: Liste laden und speichern

import { _t, LOCALE } from './i18n.js';
import { newId } from './core.js';
import { Events } from './events.js';
import { load, save } from './store.js';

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
