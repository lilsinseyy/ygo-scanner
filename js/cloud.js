import { _t, LOCALE } from './i18n.js';
import { asArray, els, errorText, IS_NATIVE, nativePlugin, pl } from './core.js';
import { getCollection } from './collection.js';
import { buildBackup, dataHash, hasData, importBackupData, markBackedUp, withPhotos } from './backup.js';
import { INTERNAL_PHOTO_SIDE } from './photos.js';
import { applyRemoteBackup, localSyncHash, remoteHash, saveSyncBase, syncSummary } from './sync.js';
import { writeTextInChunks } from './files.js';
import { load, save } from './store.js';
import { showToast } from './toast.js';

const CLOUD = {
  internalFile: 'backup/ygo-backup.json',
  maxInternalBytes: 20 * 1024 * 1024, // Android sichert höchstens 25 MB pro App
  driveName: 'YGO Scanner Backup.json',
  keys: { internal: 'ygo.internalBackup', drive: 'ygo.drive', restoreAsked: 'ygo.restoreAsked' },
};

/** @param {string} iso */
const formatWhen = (iso) => new Date(iso).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });

/* ---------- A) Android-Sicherung ---------- */

async function writeInternalBackup(force = false) {
  const fs = nativePlugin('Filesystem');
  if (!IS_NATIVE || !fs?.writeFile) return;
  const plain = buildBackup();
  if (!hasData(plain)) return;
  let backup = await withPhotos(plain, INTERNAL_PHOTO_SIDE);
  let text = JSON.stringify(backup);
  if (text.length > CLOUD.maxInternalBytes) {
    backup = { ...plain, photos: {} }; // zu groß → ohne Fotos, damit die Sammlung sicher dabei ist
    text = JSON.stringify(backup);
  }
  const hash = `${dataHash(plain)}:${Object.keys(backup.photos ?? {}).length}`;
  const state = load(CLOUD.keys.internal, {});
  if (!force && state?.hash === hash) return;
  await writeTextInChunks(fs, { path: CLOUD.internalFile, directory: 'DATA', text, recursive: true });
  save(CLOUD.keys.internal, { hash, date: new Date().toISOString(), photos: Object.keys(backup.photos ?? {}).length });
  renderCloudStatus();
}

// Nach Neuinstallation: Sammlung leer, aber Android hat die Backup-Datei zurückgebracht → anbieten
async function offerInternalRestore() {
  const fs = nativePlugin('Filesystem');
  if (!IS_NATIVE || !fs?.readFile || getCollection().length || load(CLOUD.keys.restoreAsked, false)) return;
  try {
    const file = await fs.readFile({ path: CLOUD.internalFile, directory: 'DATA', encoding: 'utf8' });
    const data = JSON.parse(file.data);
    const cards = asArray(data.collection).reduce((s, e) => s + (Number(e.quantity) || 1), 0);
    if (!cards) return;
    save(CLOUD.keys.restoreAsked, true);
    if (window.confirm(_t('Sicherung vom {0} gefunden ({1}). Wiederherstellen?', formatWhen(data.exported), pl(cards, 'Karte', 'Karten')))) {
      importBackupData(data);
    }
  } catch {
    /* keine Sicherung vorhanden */
  }
}

/* ---------- B) Google Drive ---------- */

function driveState() {
  const s = load(CLOUD.keys.drive, null);
  return s && typeof s === 'object' ? s : { connected: false };
}
/** @param {Record<string, unknown>} patch */
const saveDriveState = (patch) => save(CLOUD.keys.drive, { ...driveState(), ...patch });

const SETUP_HINT = _t('Google-Drive ist für diese App noch nicht eingerichtet (Google-Cloud-Projekt fehlt oder ist unvollständig).');

/** @param {boolean} interactive  Anmeldedialog zeigen, wenn nötig @returns {Promise<string>} */
async function driveToken(interactive) {
  const plugin = nativePlugin('DriveAuth');
  if (!plugin?.authorize) throw new Error(_t('Google Drive geht nur in der Android-App.'));
  try {
    const res = await plugin.authorize({ interactive });
    return res.accessToken;
  } catch (/** @type {any} */ err) { // vom Android-Plugin: { code, message }
    const code = err?.code ?? '';
    if (code === 'SETUP') throw new Error(SETUP_HINT);
    if (code === 'CANCELLED') throw new Error(_t('Anmeldung abgebrochen.'));
    if (code === 'NEEDS_CONSENT') throw Object.assign(new Error(_t('Bitte einmal neu mit Google Drive verbinden.')), { consent: true });
    throw new Error(err?.message || _t('Google-Anmeldung fehlgeschlagen.'));
  }
}

/** @param {string} token @param {string} url @param {RequestInit} [options] */
async function driveFetch(token, url, options = {}) {
  const res = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.headers ?? {}) } });
  if (res.status === 401 || res.status === 403) {
    const text = await res.text().catch(() => '');
    throw Object.assign(new Error(/accessNotConfigured|has not been used|disabled/i.test(text)
      ? _t('Die Google-Drive-API ist im Cloud-Projekt noch nicht aktiviert.')
      : _t('Google Drive verweigert den Zugriff ({0}).', res.status)), { status: res.status });
  }
  return res;
}

/** @param {string} token @returns {Promise<{ id: string, modifiedTime: string } | null>} */
async function findDriveFile(token) {
  const q = encodeURIComponent(`name='${CLOUD.driveName}' and trashed=false`);
  const res = await driveFetch(token, `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&fields=files(id,modifiedTime,size)&pageSize=1`);
  if (!res.ok) throw new Error(_t('Suche in Drive fehlgeschlagen ({0}).', res.status));
  return (await res.json()).files?.[0] ?? null;
}

/** @param {string} token @param {string | null} fileId */
async function writeDriveFile(token, fileId) {
  const body = JSON.stringify(await withPhotos(buildBackup()));
  if (fileId) {
    const res = await driveFetch(token, `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=id,modifiedTime`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body,
    });
    if (res.ok) {
      const info = await res.json().catch(() => ({}));
      return { fileId, modifiedTime: info.modifiedTime ?? null };
    }
    if (res.status !== 404) throw new Error(_t('Hochladen fehlgeschlagen ({0}).', res.status));
    // Datei wurde in Drive gelöscht → neu anlegen
  }
  const boundary = `ygo${Date.now()}`;
  const meta = JSON.stringify({ name: CLOUD.driveName, mimeType: 'application/json', description: _t('Sicherung der YGO-Scanner-App (Sammlung, Decks, Fotos, Spielstand)') });
  const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const res = await driveFetch(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart,
  });
  if (!res.ok) throw new Error(_t('Anlegen in Drive fehlgeschlagen ({0}).', res.status));
  const info = await res.json();
  return { fileId: info.id, modifiedTime: info.modifiedTime ?? null };
}

/* Abgleich: Änderungen aus Drive holen, zusammenführen, Ergebnis wieder hochladen.
   Funktioniert mit mehreren Handys, die mit demselben Google-Konto verbunden sind. */
/** @type {Promise<ReturnType<typeof applyRemoteBackup>> | null} */
let driveSyncRunning = null;

export function syncWithDrive(interactive = false) {
  if (driveSyncRunning) return driveSyncRunning;
  driveSyncRunning = (async () => {
    const token = await driveToken(interactive);
    const state = driveState();
    const file = await findDriveFile(token);
    /** @type {ReturnType<typeof applyRemoteBackup> | null} */
    let report = null;
    let needUpload = !file;
    if (file && (file.modifiedTime !== state.remoteModified || !state.remoteModified)) {
      const res = await driveFetch(token, `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`);
      if (!res.ok) throw new Error(_t('Herunterladen fehlgeschlagen ({0}).', res.status));
      const remote = await res.json();
      report = applyRemoteBackup(remote);
      needUpload = localSyncHash() !== remoteHash(remote);
    } else if (file) {
      needUpload = localSyncHash() !== state.hash;
    }
    let fileId = file?.id ?? state.fileId ?? null;
    let modified = file?.modifiedTime ?? null;
    if (needUpload) ({ fileId, modifiedTime: modified } = await writeDriveFile(token, fileId));
    saveSyncBase();
    saveDriveState({
      connected: true, fileId, remoteModified: modified, last: new Date().toISOString(),
      hash: localSyncHash(), error: null, report: report ? syncSummary(report) : state.report ?? null,
    });
    markBackedUp();
    return report ?? { added: 0, changed: 0, removed: 0, conflicts: 0, changes: [] };
  })().finally(() => { driveSyncRunning = null; });
  return driveSyncRunning;
}

async function connectDrive() {
  els.driveConnect.disabled = true;
  try {
    const report = await syncWithDrive(true);
    showToast(_t('Mit Google Drive verbunden. {0}', syncSummary(report)), { icon: 'cloud' });
  } catch (err) {
    saveDriveState({ error: errorText(err) });
    showToast(errorText(err));
  } finally {
    els.driveConnect.disabled = false;
    renderCloudStatus();
  }
}

async function backupToDriveNow() {
  els.driveBackup.disabled = true;
  try {
    const report = await syncWithDrive(true);
    showToast(_t('Abgeglichen. {0}', syncSummary(report)), { icon: 'cloud' });
  } catch (err) {
    saveDriveState({ error: errorText(err) });
    showToast(errorText(err));
  } finally {
    els.driveBackup.disabled = false;
    renderCloudStatus();
  }
}

async function restoreFromDrive() {
  els.driveRestore.disabled = true;
  try {
    const token = await driveToken(true);
    const file = await findDriveFile(token);
    if (!file) throw new Error(_t('In deinem Google Drive liegt noch keine Sicherung dieser App.'));
    if (!window.confirm(_t('Sicherung aus Google Drive vom {0} laden? Karten werden ergänzt bzw. aktualisiert – vorher wird ein Schnappschuss angelegt.', formatWhen(file.modifiedTime)))) return;
    const res = await driveFetch(token, `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`);
    if (!res.ok) throw new Error(_t('Herunterladen fehlgeschlagen ({0}).', res.status));
    importBackupData(await res.json());
    saveDriveState({ connected: true, fileId: file.id });
  } catch (err) {
    showToast(errorText(err));
  } finally {
    els.driveRestore.disabled = false;
    renderCloudStatus();
  }
}

function disconnectDrive() {
  if (!window.confirm(_t('Verbindung zu Google Drive trennen? Die Sicherung in deinem Drive bleibt erhalten.'))) return;
  save(CLOUD.keys.drive, { connected: false });
  renderCloudStatus();
}

// Beim Öffnen und Schließen der App automatisch abgleichen (ohne Dialog)
async function autoDriveBackup() {
  const state = driveState();
  if (!IS_NATIVE || !state.connected || !navigator.onLine) return;
  try {
    const report = await syncWithDrive(false);
    if (report.changes?.length) showToast(syncSummary(report), { icon: 'cloud' });
  } catch (err) {
    saveDriveState({ error: errorText(err) });
  }
  renderCloudStatus();
}

export function renderCloudStatus() {
  if (!els.cloudSection) return;
  els.cloudSection.hidden = !IS_NATIVE;
  if (!IS_NATIVE) return;
  const internal = load(CLOUD.keys.internal, null);
  els.internalStatus.textContent = internal?.date
    ? _t('Android-Sicherung: Stand vom {0}{1}. Android lädt ihn automatisch in dein Google-Konto hoch, sobald die Google-Sicherung auf dem Handy an ist.', formatWhen(internal.date), internal.photos ? _t(' (mit {0})', pl(internal.photos, 'Foto', 'Fotos')) : '')
    : _t('Android-Sicherung: wird beim nächsten Speichern angelegt.');
  const state = driveState();
  els.driveConnect.hidden = state.connected;
  els.driveBackup.hidden = !state.connected;
  els.driveDisconnect.hidden = !state.connected;
  els.driveStatus.textContent = state.connected
    ? _t('Verbunden. Letzter Abgleich: {0} – danach automatisch beim Öffnen und Schließen der App.{1} Auf einem zweiten Handy mit demselben Google-Konto verbinden – dann bleiben beide gleich.', state.last ? formatWhen(state.last) : _t('noch keiner'), state.report ? ` ${state.report}` : '')
    : _t('Nicht verbunden. Nach dem Verbinden liegt deine Sammlung als „YGO Scanner Backup.json“ in deinem Google Drive – und mehrere Handys mit demselben Google-Konto bleiben auf dem gleichen Stand.');
  els.driveError.textContent = state.error ?? '';
  els.driveError.hidden = !state.error;
}

export function initCloud() {
  if (!IS_NATIVE) {
    renderCloudStatus();
    return;
  }
  els.driveConnect.addEventListener('click', connectDrive);
  els.driveBackup.addEventListener('click', backupToDriveNow);
  els.driveRestore.addEventListener('click', restoreFromDrive);
  els.driveDisconnect.addEventListener('click', disconnectDrive);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      writeInternalBackup().catch(() => {});
      autoDriveBackup();
    }
  });
  renderCloudStatus();
  offerInternalRestore().finally(() => {
    writeInternalBackup().catch(() => {});
    setTimeout(autoDriveBackup, 6000);
  });
}
