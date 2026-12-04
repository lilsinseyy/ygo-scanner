// Verkäufe: Liste laden und speichern

import { asArray, clamp, localDay, newId, toPrice } from './core.js';
import { load, save } from './store.js';

export const SALES_KEY = 'ygo.sales';

export function getSales() {
  const list = load(SALES_KEY, []);
  return asArray(list).filter((s) => s && typeof s.name === 'string').map((s) => ({
    id: typeof s.id === 'string' ? s.id : newId(),
    date: typeof s.date === 'string' ? s.date.slice(0, 10) : localDay(),
    name: s.name.slice(0, 120),
    code: String(s.code ?? '').slice(0, 20),
    qty: clamp(Number.parseInt(s.qty, 10) || 1, 1, 999),
    price: toPrice(s.price) ?? 0,
    purchase: toPrice(s.purchase),
  }));
}

/** @param {ReturnType<typeof getSales>} list */
export const saveSales = (list) => save(SALES_KEY, list.slice(-1000));
