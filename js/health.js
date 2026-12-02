'use strict';

/* =========================================================
   YGO Scanner – js/health.js
   Speicher-Warnung, Speicheranzeige und Fehlerprotokoll
   (Mehr → Daten)
   ========================================================= */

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
  const parts = [`Sammlung, Decks & Verlauf: ${formatBytes(data)}`];
  if (usage != null) parts.push(`mit Fotos: ${formatBytes(usage)}`);
  if (quota) parts.push(`frei: ca. ${formatBytes(Math.max(0, quota - (usage ?? 0)))}`);
  const where = Store.mode === 'idb'
    ? 'Gespeichert in der App-Datenbank – Platz für sehr große Sammlungen.'
    : '⚠️ Einfacher Speicher (ca. 5 MB) – bei sehr großen Sammlungen bitte regelmäßig sichern.';
  els.storageInfo.textContent = `${parts.join(' · ')}. ${where}`;
}

/* ---------- Fehlerprotokoll ---------- */

function errorLogText() {
  const list = getErrorLog();
  const head = [
    `YGO Scanner ${APP_VERSION}${IS_NATIVE ? ' (Android-App)' : ' (Browser)'}`,
    navigator.userAgent,
    `Speicher: ${Store.mode}, ${formatBytes(Store.size())}`,
    `Erstellt: ${new Date().toISOString()}`,
    '',
  ];
  const lines = list.map((e) => `[${e.t}] v${e.v || '?'} ${e.where}: ${e.msg}${e.n > 1 ? ` (×${e.n})` : ''}${e.stack ? `\n    ${e.stack}` : ''}`);
  return [...head, ...(lines.length ? lines : ['Keine Fehler protokolliert.'])].join('\n');
}

function renderErrorLog() {
  if (!els.errorLogList) return;
  const list = getErrorLog();
  els.errorLogInfo.textContent = list.length
    ? `${pl(list.length, 'Eintrag', 'Einträge')}. Wenn etwas nicht klappt: „Teilen“ antippen und das Protokoll weitergeben – es enthält keine Kartendaten.`
    : 'Keine Fehler – alles läuft rund. ✓';
  els.errorLogList.replaceChildren(...list.slice(0, 8).map((e) => {
    const when = new Date(e.t).toLocaleString('de-LU', { dateStyle: 'short', timeStyle: 'short' });
    const li = el('li');
    li.append(el('small', `${when}${e.n > 1 ? ` · ${e.n}×` : ''}`), el('span', `${e.where}: ${e.msg}`));
    return li;
  }));
  if (list.length > 8) els.errorLogList.append(el('li', `… und ${list.length - 8} weitere (im geteilten Protokoll enthalten)`, { class: 'more' }));
  els.errorLogCopy.disabled = !list.length;
  els.errorLogClear.disabled = !list.length;
}

function initHealth() {
  Events.on('view:shown', ({ view }) => {
    if (view !== 'data') return;
    renderStorageInfo();
    renderErrorLog();
  });
  window.addEventListener('ygo-save-failed', showSaveWarning);
  els.saveWarningClose.addEventListener('click', () => { els.saveWarning.hidden = true; });
  els.saveWarningBackup.addEventListener('click', () => {
    els.saveWarning.hidden = true;
    backupNow();
  });
  els.errorLogCopy.textContent = 'Teilen';
  els.errorLogCopy.addEventListener('click', () => shareText('YGO Scanner – Fehlerprotokoll', errorLogText()));
  els.errorLogClear.addEventListener('click', () => {
    localStorage.removeItem(ERROR_LOG_KEY);
    renderErrorLog();
    showToast('Fehlerprotokoll geleert.');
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
