/* =========================================================
   YGO Scanner – js/scanreport.js
   „Falsch erkannt?“: nach jedem Scan lässt sich ein Bericht teilen –
   Foto, was die Erkennung gelesen hat (Set-Code, Kartennummer, Name,
   Bilderkennung mit Kandidaten), Aufnahme- und Bildqualität und die
   richtige Karte. Damit lässt sich gezielt nachbessern, woran es lag.
   Der Bericht ist eine JSON-Datei; es wird nichts automatisch verschickt.
   ========================================================= */

import { _t } from './i18n.js';
import { APP_VERSION, els, IS_NATIVE, session } from './core.js';
import { downloadFile } from './collection.js';
import { showToast } from './ui.js';

let lastScanReport = null;

// nur einfache Werte übernehmen (keine Bilder/Canvas-Objekte)
function plainValues(obj) {
  return Object.fromEntries(Object.entries(obj ?? {}).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v) || v === null));
}

export function rememberScanReport({ result, found, source }) {
  const { art, card, ocrNote } = found;
  lastScanReport = {
    app: APP_VERSION,
    native: IS_NATIVE,
    at: new Date().toISOString(),
    source,
    capture: session.lastCaptureInfo,
    language: els.language.value,
    quality: plainValues(result),
    recognized: {
      name: card.name,
      via: card.nameSource,
      setCode: card.code ?? null,
      passcodes: card.passcodes,
      partialCode: card.partial,
      edition: card.edition ?? null,
      note: ocrNote,
    },
    art: {
      status: art.status,
      best: art.best ? plainValues(art.best) : null,
      candidates: (art.candidates ?? []).slice(0, 8).map(plainValues),
    },
    ocr: card.raw ?? null,
  };
  els.scanReport.hidden = false;
}

// Foto für den Bericht: höchstens 1200 px hoch, damit die Datei handlich bleibt
function reportPhoto() {
  return new Promise((resolve) => {
    if (!session.lastScanFull) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1200 / img.height);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolve(null);
    img.src = session.lastScanFull;
  });
}

function openScanReport() {
  if (!lastScanReport) return;
  const r = lastScanReport.recognized;
  els.scanReportSummary.textContent = r.name
    ? _t('Erkannt: {0} (über {1})', r.name, r.via)
    : _t('Es wurde keine Karte erkannt.');
  els.scanReportName.value = '';
  els.scanReportNote.value = '';
  els.scanReportPhoto.checked = true;
  els.scanReportPreview.src = session.lastScanFull ?? '';
  els.scanReportPreview.hidden = !session.lastScanFull;
  els.scanReportDialog.showModal();
}

async function sendScanReport() {
  if (!lastScanReport) return;
  const report = {
    ...lastScanReport,
    correct: els.scanReportName.value.trim().slice(0, 120),
    comment: els.scanReportNote.value.trim().slice(0, 1000),
    photo: els.scanReportPhoto.checked ? await reportPhoto() : null,
  };
  const stamp = report.at.slice(0, 16).replace(/[-:T]/g, '');
  downloadFile(`ygo-scanbericht-${stamp}.json`, JSON.stringify(report, null, 1), 'application/json');
  els.scanReportDialog.close();
  showToast(_t('Bericht erstellt – du kannst die Datei jetzt weiterschicken.'));
}

export function initScanReport() {
  if (!els.scanReport) return;
  els.scanReport.addEventListener('click', openScanReport);
  els.scanReportSend.addEventListener('click', sendScanReport);
  els.scanReportCancel.addEventListener('click', () => els.scanReportDialog.close());
}
