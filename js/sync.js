'use strict';

/* =========================================================
   YGO Scanner – js/sync.js
   Abgleich zwischen mehreren Handys über dieselbe Datei in
   Google Drive (gleiches Google-Konto).

   Drei-Wege-Abgleich: Für jeden Eintrag wird verglichen, wie er
   beim letzten Abgleich aussah (Basis), wie er jetzt hier aussieht
   und wie er in Drive aussieht. So kommen neue Karten, Änderungen
   UND Löschungen von beiden Seiten richtig an. Haben beide Seiten
   denselben Eintrag verändert, gewinnt die hiesige Version
   (bei Decks die zuletzt bearbeitete).
   ========================================================= */

const SYNC_BASE_KEY = 'ygo.syncBase';

function textHash(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}-${h >>> 0}`;
}

const itemHash = (item) => textHash(JSON.stringify(item));
const presence = () => '1'; // nur „da / nicht da“ (Verkäufe, Booster-Öffnungen)

function hashMap(list, hash = itemHash) {
  const map = {};
  list.forEach((item) => { map[item.id] = hash(item); });
  return map;
}

/* Kern: drei Stände zusammenführen. Gibt die neue Liste und eine Zählung zurück. */
function merge3(local, remote, base = {}, { hash = itemHash, resolve = (l) => l } = {}) {
  const L = new Map(local.map((x) => [x.id, x]));
  const R = new Map(remote.map((x) => [x.id, x]));
  const result = [];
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

const validIdList = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && x.id) : []);

// Stand aus Drive in die App übernehmen; gibt eine Zusammenfassung zurück
function applyRemoteBackup(remote) {
  const base = load(SYNC_BASE_KEY, null) ?? {};
  const total = { added: 0, changed: 0, removed: 0, conflicts: 0 };
  const add = (c) => Object.keys(total).forEach((k) => { total[k] += c[k]; });
  const changes = [];

  const coll = merge3(getCollection(), (Array.isArray(remote.collection) ? remote.collection : []).map(sanitizeEntry).filter(Boolean), base.collection);
  const decks = merge3(getDecks(), (Array.isArray(remote.decks) ? remote.decks : []).map(sanitizeDeck).filter(Boolean), base.decks, {
    resolve: (l, r) => (Date.parse(r.updated) > Date.parse(l.updated) ? r : l),
  });
  const folders = merge3(getCollections(), validIdList(remote.collections).map((c) => ({ id: c.id.slice(0, 64), name: String(c.name ?? '').trim().slice(0, 40) || 'Sammlung' })), base.collections);
  const sales = typeof getSales === 'function' ? merge3(getSales(), validIdList(remote.sales), base.sales, { hash: presence }) : null;
  const openings = typeof getOpenings === 'function' ? merge3(getOpenings(), validIdList(remote.openings), base.openings, { hash: presence }) : null;

  [coll, decks, folders, sales, openings].filter(Boolean).forEach((m) => add(m.count));
  const touched = (m) => m && (m.fromRemote.length || m.count.removed);
  if ([coll, decks, folders, sales, openings].some(touched)) takeSnapshot('vor Abgleich');

  if (touched(folders)) { saveCollections(folders.list); changes.push('Ordner'); }
  if (touched(sales)) save(SALES_KEY, sales.list);
  if (touched(openings)) save(OPENINGS_KEY, openings.list);
  if (touched(decks)) {
    saveDecks(decks.list);
    changes.push('Decks');
    if (typeof renderDeckList === 'function' && els.deckList) {
      if (currentDeckId) renderDeckEditor();
      else renderDeckList();
    }
  }
  if (touched(coll)) {
    // Fotos der übernommenen Karten mitnehmen
    if (remote.photos && typeof remote.photos === 'object') {
      coll.fromRemote.forEach((id) => { if (isPhoto(remote.photos[id])) PhotoDB.set(id, remote.photos[id]); });
    }
    saveCollection(coll.list);
    changes.push('Karten');
  }
  // Spielstand: der weitere gewinnt
  if (remote.game && typeof remote.game === 'object' && typeof getProfile === 'function') {
    const xp = Number.isInteger(remote.game.xp) ? remote.game.xp : 0;
    if (xp > getProfile().xp) save(PROFILE_KEY, remote.game);
  }
  return { ...total, changes };
}

// Nach erfolgreichem Abgleich: jetzigen Stand als neue Basis merken
function saveSyncBase() {
  save(SYNC_BASE_KEY, {
    collection: hashMap(getCollection()),
    decks: hashMap(getDecks()),
    collections: hashMap(getCollections()),
    sales: typeof getSales === 'function' ? hashMap(getSales(), presence) : {},
    openings: typeof getOpenings === 'function' ? hashMap(getOpenings(), presence) : {},
  });
}

// Fingerabdruck unabhängig von der Reihenfolge (die darf auf beiden Geräten verschieden sein)
const sortById = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
function syncHash(data) {
  return dataHash({
    collection: sortById(data.collection ?? []),
    collections: sortById(data.collections ?? []),
    decks: sortById(data.decks ?? []),
    sales: sortById(data.sales ?? []),
  });
}

const localSyncHash = () => syncHash(buildBackup());

function remoteHash(remote) {
  return syncHash({
    collection: (Array.isArray(remote.collection) ? remote.collection : []).map(sanitizeEntry).filter(Boolean),
    collections: validIdList(remote.collections).map((c) => ({ id: c.id.slice(0, 64), name: String(c.name ?? '').trim().slice(0, 40) || 'Sammlung' })),
    decks: (Array.isArray(remote.decks) ? remote.decks : []).map(sanitizeDeck).filter(Boolean),
    sales: validIdList(remote.sales),
  });
}

function syncSummary(report) {
  if (!report) return '';
  const parts = [];
  if (report.added) parts.push(`${report.added} neu`);
  if (report.changed) parts.push(`${report.changed} geändert`);
  if (report.removed) parts.push(`${report.removed} gelöscht`);
  if (report.conflicts) parts.push(`${report.conflicts} auf beiden Geräten bearbeitet`);
  return parts.length ? `Vom anderen Gerät: ${parts.join(', ')}.` : 'Alles auf dem gleichen Stand.';
}
