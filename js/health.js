/* =========================================================
   YGO Scanner – js/health.js
   Speicher-Warnung, Speicheranzeige und Fehlerprotokoll
   (Einstellungen & Daten)
   ========================================================= */

import { _t, LOCALE } from './i18n.js';
import { APP_VERSION, el, els, ERROR_LOG_KEY, Events, getErrorLog, IS_NATIVE, pl, Store } from './core.js';
import { shareText } from './collection.js';
import { showToast } from './ui.js';
import { backupNow } from './backup.js';

const MB = 1024 * 1024;

function formatBytes(bytes) {
  if (bytes == null) return '?';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0)} MB`;
}

/* ---------- Warnung, wenn Speichern fehlschlägt ---------- */

function showSaveWarning() {
  if (!els.saveWarning) return;
  els.saveWarning.hidden = false;
  window.scrollTo(0, 0);
}

/* ---------- Speicheranzeige ---------- */

async function renderStorageInfo() {
  if (!els.storageInfo) return;
  const data = Store.size();
  let quota = null;
  let usage = null;
  try {
    ({ quota, usage } = await navigator.storage.estimate());
  } catch {
    /* nicht überall verfügbar */
  }
  const parts = [_t('Sammlung, Decks & Verlauf: {0}', formatBytes(data))];
  if (usage != null) parts.push(_t('mit Fotos: {0}', formatBytes(usage)));
  if (quota) parts.push(`frei: ca. ${formatBytes(Math.max(0, quota - (usage ?? 0)))}`);
  const where = Store.mode === 'idb'
    ? _t('Gespeichert in der App-Datenbank – Platz für sehr große Sammlungen.')
    : _t('Einfacher Speicher (ca. 5 MB) – bei sehr großen Sammlungen bitte regelmäßig sichern.');
  els.storageInfo.textContent = `${parts.join(' · ')}. ${where}`;
}

/* ---------- Fehlerprotokoll ---------- */

export function errorLogText() {
  const list = getErrorLog();
  const head = [
    _t('YGO Scanner {0}{1}', APP_VERSION, IS_NATIVE ? _t(' (Android-App)') : _t(' (Browser)')),
    navigator.userAgent,
    _t('Speicher: {0}, {1}', Store.mode, formatBytes(Store.size())),
    _t('Erstellt: {0}', new Date().toISOString()),
    '',
  ];
  const lines = list.map((e) => `[${e.t}] v${e.v || '?'} ${e.where}: ${e.msg}${e.n > 1 ? ` (×${e.n})` : ''}${e.stack ? `\n    ${e.stack}` : ''}`);
  return [...head, ...(lines.length ? lines : [_t('Keine Fehler protokolliert.')])].join('\n');
}

function renderErrorLog() {
  if (!els.errorLogList) return;
  const list = getErrorLog();
  els.errorLogInfo.textContent = list.length
    ? _t('{0}. Wenn etwas nicht klappt: „Teilen“ antippen und das Protokoll weitergeben – es enthält keine Kartendaten.', pl(list.length, 'Eintrag', 'Einträge'))
    : _t('Keine Fehler – alles läuft rund. ✓');
  els.errorLogList.replaceChildren(...list.slice(0, 8).map((e) => {
    const when = new Date(e.t).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' });
    const li = el('li');
    li.append(el('small', `${when}${e.n > 1 ? ` · ${e.n}×` : ''}`), el('span', `${e.where}: ${e.msg}`));
    return li;
  }));
  if (list.length > 8) els.errorLogList.append(el('li', _t('… und {0} weitere (im geteilten Protokoll enthalten)', list.length - 8), { class: 'more' }));
  els.errorLogCopy.disabled = !list.length;
  els.errorLogClear.disabled = !list.length;
}

export function initHealth() {
  Events.on('view:shown', ({ view }) => {
    if (view !== 'einstellungen') return;
    renderStorageInfo();
    renderErrorLog();
  });
  window.addEventListener('ygo-save-failed', showSaveWarning);
  els.saveWarningClose.addEventListener('click', () => { els.saveWarning.hidden = true; });
  els.saveWarningBackup.addEventListener('click', () => {
    els.saveWarning.hidden = true;
    backupNow();
  });
  els.errorLogCopy.textContent = _t('Teilen');
  els.errorLogCopy.addEventListener('click', () => shareText(_t('YGO Scanner – Fehlerprotokoll'), errorLogText()));
  els.errorLogClear.addEventListener('click', () => {
    localStorage.removeItem(ERROR_LOG_KEY);
    renderErrorLog();
    showToast(_t('Fehlerprotokoll geleert.'));
  });
  let pendingRender = null;
  window.addEventListener('ygo-error-logged', () => {
    clearTimeout(pendingRender);
    pendingRender = setTimeout(renderErrorLog, 300);
  });
  // vor dem Wegwischen der App alles Ausstehende sofort schreiben
  document.addEventListener('visibilitychange', () => { if (document.hidden) Store.flush(); });
  window.addEventListener('pagehide', () => Store.flush());
  renderErrorLog();
  renderStorageInfo();
}
