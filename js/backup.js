/* =========================================================
   YGO Scanner – js/backup.js
   Datensicherung: vollständiges Backup, Erinnerung, automatische
   Schnappschüsse auf dem Gerät und (in der App) tägliche Sicherung
   im Ordner "Dokumente/YGO Scanner".
   ========================================================= */

import { _t, _tn, LOCALE } from './i18n.js';
import {
  APP_VERSION, CONFIG, el, els, forget, idbKV, IS_NATIVE, load, localDay, logError, pl, save, Store,
} from './core.js';
import { nativePlugin } from './recognition.js';
import { getHistory, renderHistory } from './history.js';
import {
  downloadFile, getCollection, getCollections, importBackup, sanitizeEntry, saveCollection,
  saveCollections,
} from './collection.js';
import { showToast } from './ui.js';
import { getDecks, sanitizeDeck, saveDecks } from './decks.js';
import { BACKUP_PHOTO_SIDE, isPhoto, PhotoDB, shrinkPhoto } from './photos.js';
import { getProfile } from './rewards.js';
import { getSales } from './market.js';
import { getOpenings } from './boosters.js';
import { markNews } from './nav.js';

const BACKUP = {
  remindAfterDays: 14,      // ohne Sicherung nach außen → Erinnerung
  maxSnapshots: 7,          // automatische Stände auf dem Gerät
  docsFolder: 'YGO Scanner',
};

const BACKUP_KEYS = {
  last: 'ygo.lastBackup',         // letzte Sicherung nach außen (Datei/Teilen/Dokumente)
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
    game: getProfile(), // Rang, Punkte, Siege je Karte
    sales: getSales(),
    openings: getOpenings(),
  };
}

// Kurzer Fingerabdruck des Datenstands (um unveränderte Stände nicht doppelt zu sichern)
export function dataHash(backup) {
  const text = JSON.stringify([backup.collection, backup.collections, backup.decks, backup.sales ?? []]);
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}-${h >>> 0}`;
}

export const hasData = (b) => b.collection.length > 0 || b.decks.length > 0;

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
export async function withPhotos(backup, maxSide = BACKUP_PHOTO_SIDE) {
  const ids = new Set(backup.collection.map((e) => e.id));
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
  saveDecks(Array.isArray(data.decks) ? data.decks.map(sanitizeDeck).filter(Boolean) : []);
  if (Array.isArray(data.history)) save(CONFIG.storage.history, data.history.slice(0, CONFIG.maxHistory));
  saveCollection((data.collection ?? []).map(sanitizeEntry).filter(Boolean));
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
      await fs.writeFile({
        path: `${BACKUP.docsFolder}/${name}`, data: text, directory: 'DOCUMENTS', encoding: 'utf8', recursive: true,
      });
    }
    save(BACKUP_KEYS.lastDocsHash, hash);
    markBackedUp();
    els.autoDocsStatus.textContent = _t('Zuletzt automatisch gesichert: {0} (Dokumente/{1}).', new Date().toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }), BACKUP.docsFolder);
  } catch (err) {
    els.autoDocsStatus.textContent = _t('Automatische Sicherung nicht möglich: {0}. Nutze „Jetzt sichern“.', err?.message ?? err);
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
    els.snapshotList.append(el('li', _t('Noch keine Schnappschüsse.'), { class: 'empty' }));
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
    const button = event.target.closest('[data-snapshot]');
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
