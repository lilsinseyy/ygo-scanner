import { _t } from './i18n.js';
import {
  getCollection, getCollections, sanitizeEntry, saveCollection, saveCollections,
} from './collection.js';
import { currentDeckId, renderDeckEditor, renderDeckList } from './decks.js';
import { buildBackup, dataHash, takeSnapshot } from './backup.js';
import { isPhoto, PhotoDB } from './photos.js';
import { load, save } from './store.js';
import { asArray, present } from './core.js';
import { hashMap, merge3, presence } from './merge.js';
import { getOpenings, OPENINGS_KEY } from './openings.js';
import { getProfile, PROFILE_KEY } from './profile.js';
import { getSales, SALES_KEY } from './sales.js';
import { getDecks, sanitizeDeck, saveDecks } from './decks-data.js';

const SYNC_BASE_KEY = 'ygo.syncBase';

/** @param {unknown} list @returns {any[]} */
const validIdList = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && x.id) : []);

// Stand aus Drive in die App übernehmen; gibt eine Zusammenfassung zurück
/** @param {any} remote  Inhalt der Datei in Google Drive */
export function applyRemoteBackup(remote) {
  const base = load(SYNC_BASE_KEY, null) ?? {};
  const total = { added: 0, changed: 0, removed: 0, conflicts: 0 };
  /** @param {typeof total} c */
  const add = (c) => {
    total.added += c.added;
    total.changed += c.changed;
    total.removed += c.removed;
    total.conflicts += c.conflicts;
  };
  /** @type {string[]} */
  const changes = [];

  const coll = merge3(getCollection(), asArray(remote.collection).map(sanitizeEntry).filter(present), base.collection);
  const decks = merge3(getDecks(), asArray(remote.decks).map(sanitizeDeck).filter(present), base.decks, {
    resolve: (l, r) => (Date.parse(r.updated) > Date.parse(l.updated) ? r : l),
  });
  const folders = merge3(getCollections(), validIdList(remote.collections).map((c) => ({ id: c.id.slice(0, 64), name: String(c.name ?? '').trim().slice(0, 40) || _t('Sammlung') })), base.collections);
  const sales = merge3(getSales(), validIdList(remote.sales), base.sales, { hash: presence });
  const openings = merge3(getOpenings(), validIdList(remote.openings), base.openings, { hash: presence });

  [coll, decks, folders, sales, openings].forEach((m) => add(m.count));
  /** @param {{ fromRemote: string[], count: typeof total }} m */
  const touched = (m) => m.fromRemote.length > 0 || m.count.removed > 0;
  if ([coll, decks, folders, sales, openings].some(touched)) takeSnapshot('vor Abgleich');

  if (touched(folders)) { saveCollections(folders.list); changes.push(_t('Ordner§sync')); }
  if (touched(sales)) save(SALES_KEY, sales.list);
  if (touched(openings)) save(OPENINGS_KEY, openings.list);
  if (touched(decks)) {
    saveDecks(decks.list);
    changes.push(_t('Decks'));
    if (currentDeckId) renderDeckEditor();
    else renderDeckList();
  }
  if (touched(coll)) {
    // Fotos der übernommenen Karten mitnehmen
    if (remote.photos && typeof remote.photos === 'object') {
      coll.fromRemote.forEach((id) => { if (isPhoto(remote.photos[id])) PhotoDB.set(id, remote.photos[id]); });
    }
    saveCollection(coll.list);
    changes.push(_t('Karten'));
  }
  // Spielstand: der weitere gewinnt
  if (remote.game && typeof remote.game === 'object') {
    const xp = Number.isInteger(remote.game.xp) ? remote.game.xp : 0;
    if (xp > getProfile().xp) save(PROFILE_KEY, remote.game);
  }
  return { ...total, changes };
}

// Nach erfolgreichem Abgleich: jetzigen Stand als neue Basis merken
export function saveSyncBase() {
  save(SYNC_BASE_KEY, {
    collection: hashMap(getCollection()),
    decks: hashMap(getDecks()),
    collections: hashMap(getCollections()),
    sales: hashMap(getSales(), presence),
    openings: hashMap(getOpenings(), presence),
  });
}

// Fingerabdruck unabhängig von der Reihenfolge (die darf auf beiden Geräten verschieden sein)
/** @param {{ id: string }[]} list */
const sortById = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
/** @param {{ collection?: { id: string }[], collections?: { id: string }[], decks?: { id: string }[], sales?: { id: string }[] }} data */
function syncHash(data) {
  return dataHash({
    collection: sortById(data.collection ?? []),
    collections: sortById(data.collections ?? []),
    decks: sortById(data.decks ?? []),
    sales: sortById(data.sales ?? []),
  });
}

export const localSyncHash = () => syncHash(buildBackup());

/** @param {any} remote */
export function remoteHash(remote) {
  return syncHash({
    collection: asArray(remote.collection).map(sanitizeEntry).filter(present),
    collections: validIdList(remote.collections).map((c) => ({ id: c.id.slice(0, 64), name: String(c.name ?? '').trim().slice(0, 40) || _t('Sammlung') })),
    decks: asArray(remote.decks).map(sanitizeDeck).filter(present),
    sales: validIdList(remote.sales),
  });
}

/** @param {ReturnType<typeof applyRemoteBackup> | null} report */
export function syncSummary(report) {
  if (!report) return '';
  /** @type {string[]} */
  const parts = [];
  if (report.added) parts.push(_t('{0} neu', report.added));
  if (report.changed) parts.push(_t('{0} geändert', report.changed));
  if (report.removed) parts.push(_t('{0} gelöscht', report.removed));
  if (report.conflicts) parts.push(_t('{0} auf beiden Geräten bearbeitet', report.conflicts));
  return parts.length ? _t('Vom anderen Gerät: {0}.', parts.join(', ')) : _t('Alles auf dem gleichen Stand.');
}
