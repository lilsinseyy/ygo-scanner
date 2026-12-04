// Drei Stände zusammenführen (Gerät, Google Drive, letzter gemeinsamer Stand). Reine Logik.

/** @typedef {{ id: string }} Item */

/** @param {string} text */
function textHash(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}-${h >>> 0}`;
}

/** @param {unknown} item */
const itemHash = (item) => textHash(JSON.stringify(item));

export const presence = () => '1'; // nur „da / nicht da“ (Verkäufe, Booster-Öffnungen)

/** @param {Item[]} list @param {(item: any) => string} [hash] */
export function hashMap(list, hash = itemHash) {
  /** @type {Record<string, string>} */
  const map = {};
  list.forEach((item) => { map[item.id] = hash(item); });
  return map;
}

/* Kern: drei Stände zusammenführen. Gibt die neue Liste und eine Zählung zurück. */
/**
 * @template {Item} T
 * @param {T[]} local
 * @param {T[]} remote
 * @param {Record<string, string>} [base]  Hashes des letzten gemeinsamen Stands
 * @param {{ hash?: (item: T) => string, resolve?: (local: T, remote: T) => T }} [options]  resolve entscheidet Konflikte
 */
export function merge3(local, remote, base = {}, { hash = itemHash, resolve = (l) => l } = {}) {
  const L = new Map(local.map((x) => [x.id, x]));
  const R = new Map(remote.map((x) => [x.id, x]));
  /** @type {T[]} */
  const result = [];
  /** @type {string[]} */
  const fromRemote = [];
  const count = { added: 0, changed: 0, removed: 0, conflicts: 0 };

  // Reihenfolge: neue Einträge aus Drive vorne (wie frisch hinzugefügt), dann die hiesigen
  R.forEach((r, id) => {
    if (L.has(id)) return;
    if (base[id] && hash(r) === base[id]) {
      count.removed++; // hier gelöscht, in Drive unverändert → bleibt gelöscht
      return;
    }
    result.push(r);
    fromRemote.push(id);
    count.added++;
  });
  L.forEach((l, id) => {
    const r = R.get(id);
    const hl = hash(l);
    if (!r) {
      if (base[id] && hl === base[id]) count.removed++; // in Drive gelöscht, hier unverändert
      else result.push(l);
      return;
    }
    const hr = hash(r);
    if (hl === hr || hr === base[id]) result.push(l);
    else if (hl === base[id]) {
      result.push(r);
      fromRemote.push(id);
      count.changed++;
    } else {
      const winner = resolve(l, r);
      result.push(winner);
      if (winner === r) fromRemote.push(id);
      count.conflicts++;
    }
  });
  return { list: result, fromRemote, count };
}
