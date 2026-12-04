// Booster-Öffnungen: Liste laden und speichern

import { asArray, clamp, newId, toPrice } from './core.js';
import { Events } from './events.js';
import { load, save } from './store.js';

export const OPENINGS_KEY = 'ygo.openings';

export function getOpenings() {
  const list = load(OPENINGS_KEY, []);
  return asArray(list).filter((o) => o && typeof o.set === 'string').map((o) => ({
    id: typeof o.id === 'string' ? o.id : newId(),
    set: o.set.slice(0, 120),
    packs: clamp(Number.parseInt(o.packs, 10) || 1, 1, 999),
    cost: toPrice(o.cost),
    start: typeof o.start === 'string' ? o.start : new Date().toISOString(),
    end: typeof o.end === 'string' ? o.end : null,
    pulls: asArray(o.pulls).filter((p) => p && typeof p.name === 'string').map((p) => ({
      name: p.name.slice(0, 120), code: String(p.code ?? '').slice(0, 20), rarity: String(p.rarity ?? '').slice(0, 60),
      price: toPrice(p.price), qty: clamp(Number.parseInt(p.qty, 10) || 1, 1, 999),
    })),
  }));
}

/** @param {ReturnType<typeof getOpenings>} list */
export const saveOpenings = (list) => {
  save(OPENINGS_KEY, list.slice(-200));
  Events.emit('openings:changed');
};
