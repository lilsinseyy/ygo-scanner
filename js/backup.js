import { _t, _tn, LOCALE } from './i18n.js';
import {
  APP_VERSION, CONFIG, el, els, errorText, IS_NATIVE, localDay, nativePlugin, pl, present, takeFile,
  targetClosest,
} from './core.js';
import { getHistory, renderHistory } from './history.js';
import {
  ALL, getCollection, getCollections, sanitizeEntry, saveCollection, saveCollections, WISHLIST,
} from './collection.js';
import { BACKUP_PHOTO_SIDE, isPhoto, PhotoDB, shrinkPhoto } from './photos.js';
import { markNews } from './nav.js';
import { logError } from './errorlog.js';
import { forget, idbKV, load, save, Store } from './store.js';
import { showToast } from './toast.js';
import { downloadFile, writeTextInChunks } from './files.js';
import { getOpenings, OPENINGS_KEY } from './openings.js';
import { getProfile, PROFILE_KEY } from './profile.js';
import { getSales, SALES_KEY } from './sales.js';
import { getDecks, sanitizeDeck, saveDecks } from './decks-data.js';
import { emptyState } from './icons.js';

const BACKUP = {
  remindAfterDays: 14,
  maxSnapshots: 7,
  docsFolder: 'YGO Scanner',
};

const BACKUP_KEYS = {
  last: 'ygo.lastBackup',
  snapshots: 'ygo.snapshots',     // alt (bis 1.56): Schnappschüsse komplett – wird beim Start umgezogen
  autoDocs: 'ygo.autoDocs',       // tägliche Sicherung in Dokumente (nur App)
  lastDocsHash: 'ygo.lastDocsHash',
};

/* Inhalt eines Backups */

export function buildBackup() {
  return {
    app: 'ygo-scanner',
    version: 2,
    appVersion: APP_VERSION,
    exported: new Date().toISOString(),
    collection: getCollection(),
    collections: getCollections(),
    decks: getDecks(),
    history: getHistory(),
    game: getProfile(),
    sales: getSales(),
    openings: getOpenings(),
  };
}

// Kurzer Fingerabdruck des Datenstands (um unveränderte Stände nicht doppelt zu sichern)
/** @typedef {ReturnType<typeof buildBackup>} Backup */

/** @param {{ collection: unknown[], collections: unknown[], decks: unknown[], sales?: unknown[] }} backup */
export function dataHash(backup) {
  const text = JSON.stringify([backup.collection, backup.collections, backup.decks, backup.sales ?? []]);
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}-${h >>> 0}`;
}

/** @param {Backup} b */
export const hasData = (b) => b.collection.length > 0 || b.decks.length > 0;

/** @param {string | null} iso */
function daysSince(iso) {
  if (!iso) return Infinity;
  return Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
}

export function markBackedUp() {
  save(BACKUP_KEYS.last, new Date().toISOString());
  renderBackupStatus();
}

/* Jetzt sichern: Datei teilen (App) bzw. herunterladen (Browser) */

// Datei-Backups enthalten auch deine Kartenfotos (Schnappschüsse im Browser-Speicher nicht – zu groß)
/** @param {Backup} backup */
export async function withPhotos(backup, maxSide = BACKUP_PHOTO_SIDE) {
  const ids = new Set(backup.collection.map((e) => e.id));
  /** @type {Record<string, string>} */
  const photos = {};
  for (const [id, url] of Object.entries(await PhotoDB.all())) {
    if (ids.has(id) && isPhoto(url)) photos[id] = await shrinkPhoto(url, maxSide);
  }
  return { ...backup, photos };
}

export async function backupNow() {
  const backup = await withPhotos(buildBackup());
  downloadFile(`ygo-backup-${localDay()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  markBackedUp();
  showToast(_t('Backup erstellt – speichere die Datei z. B. in Google Drive oder schick sie dir per Mail.'));
}

/* Automatische Schnappschüsse auf dem Gerät (Schutz vor versehentlichem Löschen)
   Die Liste (Datum, Anzahl …) liegt im normalen Speicher, die eigentlichen Daten in
   einer eigenen Datenbank – so muss die App beim Start keine Megabytes einlesen. */

const SNAPSHOT_INDEX_KEY = 'ygo.snapshotIndex';
const SnapshotDB = idbKV('ygo-snapshots', 'snap');

export function getSnapshots() {
  const list = load(SNAPSHOT_INDEX_KEY, []);
  return Array.isArray(list) ? list.filter((s) => s && typeof s.date === 'string' && typeof s.id === 'string') : [];
}

export function takeSnapshot(reason = 'täglich') {
  const backup = buildBackup();
  if (!hasData(backup)) return false;
  const list = getSnapshots();
  const hash = dataHash(backup);
  if (list[0]?.hash === hash) return false; // nichts geändert seit dem letzten Stand
  /** @type {{ id: string, date: string, reason: string, hash: string, cards: number, decks: number, data?: Backup }} */
  const meta = {
    id: `${backup.exported}-${Math.random().toString(36).slice(2, 6)}`,
    date: backup.exported,
    reason,
    hash,
    cards: backup.collection.reduce((sum, e) => sum + e.quantity, 0),
    decks: backup.decks.length,
  };
  const all = [meta, ...list];
  if (Store.mode !== 'idb') {
    // Einfacher Speicher (ohne Datenbank): Daten direkt in der Liste, bei Platzmangel ältere opfern
    meta.data = backup;
    for (let keep = BACKUP.maxSnapshots; keep >= 1; keep--) {
      if (save(SNAPSHOT_INDEX_KEY, all.slice(0, keep), { quiet: keep > 1 })) return true;
    }
    return false;
  }
  save(SNAPSHOT_INDEX_KEY, all.slice(0, BACKUP.maxSnapshots));
  SnapshotDB.set(meta.id, backup);
  all.slice(BACKUP.maxSnapshots).forEach((old) => SnapshotDB.remove(old.id));
  return true;
}

// Ältere Versionen speicherten alle Schnappschüsse komplett im normalen Speicher → umziehen
async function migrateSnapshots() {
  const old = load(BACKUP_KEYS.snapshots, null);
  if (!Array.isArray(old) || Store.mode !== 'idb') return;
  const index = [];
  for (const [i, snap] of old.entries()) {
    if (!snap?.data || typeof snap.date !== 'string') continue;
    const id = `${snap.date}-alt${i}`;
    await SnapshotDB.set(id, snap.data);
    index.push({ id, date: snap.date, reason: snap.reason ?? 'täglich', hash: snap.hash, cards: snap.cards ?? 0, decks: snap.decks ?? 0 });
  }
  save(SNAPSHOT_INDEX_KEY, [...getSnapshots(), ...index].slice(0, BACKUP.maxSnapshots));
  forget(BACKUP_KEYS.snapshots);
}

function dailySnapshot() {
  const last = getSnapshots()[0];
  if (!last || localDay(new Date(last.date)) !== localDay()) takeSnapshot('täglich');
}

// Einen Stand komplett zurückholen (vorher den aktuellen sichern)
/** @param {number} index */
export async function restoreSnapshot(index) {
  const snap = getSnapshots()[index];
  if (!snap) return;
  const when = new Date(snap.date).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
  if (!window.confirm(_t('Stand vom {0} wiederherstellen?\n\nDer jetzige Stand wird vorher als Schnappschuss gesichert.', when))) return;
  const data = snap.data ?? await SnapshotDB.get(snap.id);
  if (!data) {
    showToast(_t('Dieser Schnappschuss ist leider nicht mehr vorhanden.'));
    return;
  }
  takeSnapshot('vor Wiederherstellen');
  saveCollections(Array.isArray(data.collections) ? data.collections : []);
  saveDecks(Array.isArray(data.decks) ? data.decks.map(sanitizeDeck).filter(present) : []);
  if (Array.isArray(data.history)) save(CONFIG.storage.history, data.history.slice(0, CONFIG.maxHistory));
  saveCollection((data.collection ?? []).map(sanitizeEntry).filter(present));
  renderHistory();
  renderBackupStatus();
  showToast(_t('Stand vom {0} wiederhergestellt.', when));
}

/* Android-App: täglich automatisch in "Dokumente/YGO Scanner" sichern */

async function autoBackupToDocuments() {
  if (!IS_NATIVE || !load(BACKUP_KEYS.autoDocs, true)) return;
  const fs = nativePlugin('Filesystem');
  if (!fs?.writeFile) return;
  const plain = buildBackup();
  if (!hasData(plain)) return;
  const backup = await withPhotos(plain);
  const hash = `${dataHash(plain)}:${Object.keys(backup.photos).length}`;
  if (load(BACKUP_KEYS.lastDocsHash, null) === hash) return; // schon gesichert
  const text = JSON.stringify(backup, null, 2);
  try {
    // Tagesdatei (Verlauf) + "aktuell" (immer der neueste Stand)
    for (const name of [`ygo-backup-${localDay()}.json`, 'ygo-backup-aktuell.json']) {
      // stückweise: mit vielen Fotos ist die Datei so groß, dass ein einziger Aufruf die App zum Absturz brachte
      await writeTextInChunks(fs, { path: `${BACKUP.docsFolder}/${name}`, directory: 'DOCUMENTS', text, recursive: true });
    }
    save(BACKUP_KEYS.lastDocsHash, hash);
    markBackedUp();
    els.autoDocsStatus.textContent = _t('Zuletzt automatisch gesichert: {0} (Dokumente/{1}).', new Date().toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }), BACKUP.docsFolder);
  } catch (err) {
    els.autoDocsStatus.textContent = _t('Automatische Sicherung nicht möglich: {0}. Nutze „Jetzt sichern“.', errorText(err));
  }
}

/* Anzeige */

function renderBackupStatus() {
  const backup = buildBackup();
  const days = daysSince(load(BACKUP_KEYS.last, null));
  els.backupStatus.textContent = days === Infinity
    ? _t('Noch keine Sicherung außerhalb der App.')
    : days === 0 ? _t('Letzte Sicherung: heute.') : _tn(days, 'Letzte Sicherung: vor {0} Tag.', 'Letzte Sicherung: vor {0} Tagen.');
  const overdue = hasData(backup) && days >= BACKUP.remindAfterDays;
  els.backupStatus.classList.toggle('warn', overdue);

  // Erinnerung im Sammlungs-Bereich + Punkt am Zahnrad
  els.backupReminder.hidden = !overdue;
  els.backupReminderText.textContent = days === Infinity
    ? _t('Deine Sammlung ist noch nie gesichert worden.')
    : _t('Deine letzte Sicherung ist {0} Tage her.', days);
  if (overdue) markNews('einstellungen');

  // Schnappschüsse
  els.snapshotList.replaceChildren();
  const snaps = getSnapshots();
  if (!snaps.length) {
    els.snapshotList.append(emptyState(_t('Noch keine Schnappschüsse.'), 'box'));
    return;
  }
  const fmt = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
  snaps.forEach((snap, i) => {
    const li = el('li', null, { class: 'snapshot' });
    const info = el('div');
    info.append(
      el('strong', fmt.format(new Date(snap.date))),
      el('small', `${pl(snap.cards, 'Karte', 'Karten')} · ${pl(snap.decks, 'Deck', 'Decks')} · ${_t(snap.reason)}`),
    );
    const button = el('button', _t('Wiederherstellen'), { type: 'button', 'data-snapshot': String(i) });
    li.append(info, button);
    els.snapshotList.append(li);
  });
}

export function initBackup() {
  els.backupNow.addEventListener('click', backupNow);
  els.backupReminderButton.addEventListener('click', backupNow);
  els.backupRestoreFile.addEventListener('change', importBackup);
  els.snapshotList.addEventListener('click', (event) => {
    const button = targetClosest(event, '[data-snapshot]');
    if (button) restoreSnapshot(Number(button.dataset.snapshot));
  });

  if (IS_NATIVE) {
    els.autoDocsRow.hidden = false;
    els.autoDocs.checked = Boolean(load(BACKUP_KEYS.autoDocs, true));
    els.autoDocs.addEventListener('change', () => {
      save(BACKUP_KEYS.autoDocs, els.autoDocs.checked);
      if (els.autoDocs.checked) autoBackupToDocuments();
    });
    // Beim Verlassen der App den neuesten Stand sichern
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) autoBackupToDocuments();
    });
  }

  migrateSnapshots().catch((error) => logError('Schnappschüsse umziehen', error)).finally(() => {
    dailySnapshot();
    renderBackupStatus();
  });
  autoBackupToDocuments();
  renderBackupStatus();
}

/** @param {Event} event */
export async function importBackup(event) {
  const file = takeFile(event);
  if (!file) return;

  try {
    if (file.size > 80 * 1024 * 1024) throw new Error(_t('Datei ist zu groß.'));
    importBackupData(JSON.parse(await file.text()));
  } catch (err) {
    els.collectionStatus.textContent = _t('Import fehlgeschlagen: {0}', err instanceof SyntaxError ? _t('Datei ist kein gültiges JSON.') : errorText(err));
  }
}

// Listen mit ID zusammenführen: Vorhandenes bleibt, nur neue IDs kommen dazu
/** @template {{ id: string }} T @param {T[]} current @param {any[]} incoming @returns {T[]} */
export function mergeById(current, incoming) {
  const known = new Map(current.map((x) => [x.id, x]));
  incoming.forEach((x) => { if (x && typeof x.id === 'string' && !known.has(x.id)) known.set(x.id, x); });
  return [...known.values()];
}

// Nebendaten aus dem Backup: Spielstand, Verkäufe, Öffnungen, Fotos, Sammlungsnamen, Historie
/** @param {any} data  Inhalt der Backup-Datei @param {CollectionEntry[]} entries */
function importBackupExtras(data, entries) {
  // Spielstand (Rang, Siege) übernehmen, wenn er weiter ist als der aktuelle
  if (data?.game && typeof data.game === 'object') {
    const incomingXp = Number.isInteger(data.game.xp) ? data.game.xp : 0;
    if (incomingXp > getProfile().xp) save(PROFILE_KEY, data.game);
  }
  if (Array.isArray(data?.sales)) save(SALES_KEY, mergeById(getSales(), data.sales));
  if (Array.isArray(data?.openings)) save(OPENINGS_KEY, mergeById(getOpenings(), data.openings));
  if (data?.photos && typeof data.photos === 'object') {
    entries.forEach((e) => { if (isPhoto(data.photos[e.id])) PhotoDB.set(e.id, data.photos[e.id]); });
  }
  // Sammlungs-Namen übernehmen (bestehende bleiben)
  if (Array.isArray(data?.collections)) {
    const known = getCollections();
    data.collections
      .filter((/** @type {any} */ c) => c && typeof c.id === 'string' && typeof c.name === 'string' && ![WISHLIST, ALL].includes(c.id))
      .forEach((/** @type {{ id: string, name: string }} */ c) => {
        if (!known.some((k) => k.id === c.id)) known.push({ id: c.id.slice(0, 64), name: c.name.trim().slice(0, 40) || _t('Sammlung') });
      });
    saveCollections(known);
  }
  if (Array.isArray(data?.history) && !getHistory().length) {
    save(CONFIG.storage.history, data.history
      .filter((/** @type {any} */ h) => h && typeof h.date === 'string' && !Number.isNaN(Date.parse(h.date)))
      .slice(0, CONFIG.maxHistory));
    renderHistory();
  }
}

// Gleiche ID → überschreiben, neue ID → hinzufügen (mehrfacher Import erzeugt keine Duplikate)
/** @template {{ id: string }} T @param {T[]} current @param {T[]} incoming */
export function upsertById(current, incoming) {
  const byId = new Map(current.map((x) => [x.id, x]));
  let added = 0;
  incoming.forEach((x) => {
    if (!byId.has(x.id)) added++;
    byId.set(x.id, x);
  });
  return { list: [...byId.values()], added, replaced: incoming.length - added };
}

// Backup-Inhalt übernehmen (aus Datei, Android-Sicherung oder Google Drive); wirft bei ungültigen Daten
/** @param {any} data */
export function importBackupData(data) {
  const incoming = Array.isArray(data) ? data : data?.collection;
  const incomingDecks = Array.isArray(data?.decks) ? data.decks.map(sanitizeDeck).filter(present) : [];
  if (!Array.isArray(incoming) && !incomingDecks.length) throw new Error(_t('Keine gültige Backup-Datei.'));
  const entries = (incoming ?? []).map(sanitizeEntry).filter(present);
  if (!entries.length && !incomingDecks.length) throw new Error(_t('Backup enthält keine Karten und keine Decks.'));
  takeSnapshot('vor Import'); // falls der Import etwas durcheinanderbringt

  const cards = upsertById(getCollection(), entries);
  importBackupExtras(data, entries);
  const decks = upsertById(getDecks(), incomingDecks);
  if (incomingDecks.length) saveDecks(decks.list);
  saveCollection(cards.list);

  const message = _t('Backup geladen: {0} neu, {1} aktualisiert', pl(cards.added, 'Karte', 'Karten'), cards.replaced)
    + (incomingDecks.length ? `, ${pl(incomingDecks.length, 'Deck', 'Decks')} (${decks.added} neu)` : '') + '.';
  els.collectionStatus.textContent = message;
  showToast(message);
  return message;
}
