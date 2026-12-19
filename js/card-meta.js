// Kartenart und Stufe/Rang/Link-Wert je Karte – für die Sortierungen „Stufe / Rang / Link“ und „Kartenart“.
// Die Angaben stehen in der Kartendatenbank (data/card-index.json, Felder „frames“ und „meta“), die die App für
// die Bilderkennung ohnehin lädt. So geht das Sortieren auch offline und bei 7000 Karten ohne eine Anfrage je Karte.

import { _t } from './i18n.js';
import { loadCardIndex } from './artwork.js';

/** @typedef {{ frame: string, value: number }} CardMeta  frame = Kartenart der API (normal, xyz, spell …), value = Stufe/Rang/Link-Wert oder -1 */
/** @typedef {{ key: string, order: number, label: string }} Section */

/** @type {{ byId: Map<number, CardMeta>, byName: Map<string, number> } | null} */
let loaded = null;
/** @type {Promise<void> | null} */
let loading = null;

export const cardMetaReady = () => loaded !== null;

/**
 * Einmal laden; ohne Datenbank (offline beim allerersten Start, alter Index ohne „meta“) bleibt alles „Ohne Angabe“.
 * @param {() => Promise<any>} [load] nur für Tests austauschbar
 */
export function loadCardMeta(load = loadCardIndex) {
  loading ??= load().then((index) => {
    /** @type {Map<number, CardMeta>} */
    const byId = new Map();
    /** @type {Map<string, number>} */
    const byName = new Map();
    const frames = Array.isArray(index?.frames) ? index.frames : [];
    for (const [id, entry] of Object.entries(index?.meta ?? {})) {
      if (!Array.isArray(entry) || typeof frames[entry[0]] !== 'string') continue;
      byId.set(Number(id), { frame: frames[entry[0]], value: Number.isInteger(entry[1]) ? entry[1] : -1 });
    }
    for (const [id, name] of Object.entries(index?.names ?? {})) byName.set(String(name).toLowerCase(), Number(id));
    loaded = { byId, byName };
  }).catch(() => {
    loaded = { byId: new Map(), byName: new Map() };
  });
  return loading;
}

/** Nur für Tests: vergessen, was geladen war. */
export function resetCardMeta() {
  loaded = null;
  loading = null;
}

/** @param {{ cardId?: number | null, name: string }} entry @returns {CardMeta | null} */
export function cardMeta(entry) {
  if (!loaded) return null;
  const id = entry.cardId ?? loaded.byName.get(entry.name.toLowerCase()); // ohne ID: über den (englischen) Namen
  return id == null ? null : loaded.byId.get(id) ?? null;
}

const isPendulum = (/** @type {string} */ frame) => frame.endsWith('_pendulum');
const baseFrame = (/** @type {string} */ frame) => frame.replace(/_pendulum$/, '');

/**
 * Abschnitt der Sortierung „Stufe / Rang / Link“: erst Stufe 1–12, dann Rang 0–13 (Xyz), dann Link 1–6,
 * dann Zauber, Fallen, Sonstige (Spielmarken, Skills), zuletzt Karten ohne Angabe.
 * @param {{ cardId?: number | null, name: string }} entry @returns {Section}
 */
export function levelSection(entry) {
  const meta = cardMeta(entry);
  const frame = meta ? baseFrame(meta.frame) : '';
  const value = meta?.value ?? -1;
  if (frame === 'spell') return { key: 'spell', order: 400, label: _t('Zauber') };
  if (frame === 'trap') return { key: 'trap', order: 500, label: _t('Fallen') };
  if (frame === 'token' || frame === 'skill') return { key: 'other', order: 600, label: _t('Sonstige') };
  if (!meta || value < 0) return { key: 'none', order: 700, label: _t('Ohne Angabe') };
  if (frame === 'xyz') return { key: `rank${value}`, order: 200 + value, label: _t('Rang {0}', value) };
  if (frame === 'link') return { key: `link${value}`, order: 300 + value, label: _t('Link {0}', value) };
  return { key: `level${value}`, order: 100 + value, label: _t('Stufe {0}', value) };
}

/**
 * Abschnitt der Sortierung „Kartenart“. Pendelmonster stehen zusammen, egal ob normal, Effekt, Xyz …
 * @param {{ cardId?: number | null, name: string }} entry @returns {Section}
 */
export function typeSection(entry) {
  const meta = cardMeta(entry);
  if (!meta) return { key: 'none', order: 99, label: _t('Ohne Angabe') };
  if (isPendulum(meta.frame)) return { key: 'pendulum', order: 8, label: _t('Pendelmonster') };
  /** @type {Record<string, [number, string]>} */
  const types = {
    normal: [1, _t('Normale Monster')],
    effect: [2, _t('Effektmonster')],
    ritual: [3, _t('Ritualmonster')],
    fusion: [4, _t('Fusionsmonster')],
    synchro: [5, _t('Synchromonster')],
    xyz: [6, _t('Xyz-Monster')],
    link: [7, _t('Linkmonster')],
    spell: [9, _t('Zauberkarten')],
    trap: [10, _t('Fallenkarten')],
  };
  const [order, label] = types[meta.frame] ?? [11, _t('Sonstige')];
  return { key: meta.frame in types ? meta.frame : 'other', order, label };
}
