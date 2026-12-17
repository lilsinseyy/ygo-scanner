import { _t, _tn } from './i18n.js';
import { EDITIONS, els, errorText, markScanned, session, setStatus } from './core.js';
import { rememberLastScan, setBusy, setCaptureHandler } from './camera.js';
import { identifyCard, isSureSource } from './recognition.js';
import { rememberScanReport } from './scanreport.js';
import { lookupPrice, showArtCandidates } from './price.js';
import { addHistory } from './history.js';
import { resetAuth } from './auth.js';
import { seriesOn } from './ui.js';
import { recognizeArtwork } from './artwork.js';
import { analyzeImage, evaluate, showResult } from './photocheck.js';

// Erkennung: zuerst das Bild (schnell, sprachunabhängig), dann Text (Kartennummer, Set-Code, Name)
/** @param {HTMLCanvasElement} canvas @param {ReturnType<typeof evaluate>} result */
export async function recognizeScan(canvas, result) {
  /** @type {Awaited<ReturnType<typeof recognizeArtwork>>} */
  let art = { status: 'skipped', candidates: [] };
  if (result.isCropped) {
    try {
      art = await recognizeArtwork(canvas);
    } catch (err) {
      console.warn(err);
    }
  }
  /** @type {import('./recognition.js').CardGuess} */
  let card = { name: '', nameSource: '', code: null, passcodes: [], partial: null, extraText: '', raw: {} };
  let ocrNote = '';
  try {
    card = await identifyCard(canvas, result.isCropped, art, (step) => showResult(result, [step]));
    if (!card.name && !card.code && !card.passcodes.length) ocrNote = _t('Kein Text erkannt – gib den Namen manuell ein.');
  } catch (err) {
    console.warn(err);
    ocrNote = _t('Texterkennung nicht verfügbar (offline?). Gib den Namen manuell ein.');
    if (art.status === 'strong' && art.best) card = { ...card, name: art.best.name, nameSource: _t('Bilderkennung') };
  }
  return { art, card, ocrNote };
}

// Ergebniszeilen unter dem Scan: was erkannt wurde, woher, und ein Tipp falls unsicher
/** @param {ReturnType<typeof evaluate>} result @param {Awaited<ReturnType<typeof recognizeScan>>} found */
function scanResultLines(result, { art, card, ocrNote }) {
  const sure = [_t('Kartennummer'), _t('Set-Code'), _t('Bilderkennung'), _t('Kartentext')].includes(card.nameSource);
  /** @type {Record<string, string>} */
  const artLines = {
    strong: _t('Bilderkennung: {0}', art.best?.name),
    candidates: _tn(art.candidates.length, 'Bilderkennung: {0} mögliche Karte', 'Bilderkennung: {0} mögliche Karten'),
    none: _t('Bilderkennung: keine passende Karte gefunden'),
    unavailable: _t('Bilderkennung: Datenbank noch nicht verfügbar'),
  };
  const artLine = artLines[art.status] ?? '';
  let tip = '';
  if (!result.isCropped) {
    tip = _t('Tipp: Schneide das Foto vorher so zu, dass nur die Karte zu sehen ist – oder nutze die Kamera mit dem Rahmen.');
  } else if (!sure) {
    tip = _t('Tipp: Karte formatfüllend in den Rahmen, Licht aus, leicht kippen, bis nichts spiegelt. Wichtig sind vor allem die Kartennummer unten links und der Set-Code rechts unter dem Bild.');
  }
  return [
    card.name && _t('Erkannter Name: {0} (über {1})', card.name, card.nameSource),
    card.code && _t('Set-Code: {0}', card.code.full),
    card.passcodes.length > 0 && _t('Kartennummer: {0}', card.passcodes.join(', ')),
    card.edition && (card.edition === 'unknown' ? EDITIONS.unknown : _t('Auflage: {0}', EDITIONS[card.edition])),
    artLine,
    ocrNote,
    tip,
    session.lastCaptureInfo && _t('Aufnahme: {0}', session.lastCaptureInfo),
  ];
}

/** @param {HTMLCanvasElement} canvas @param {string} source  Kamera oder Foto */
async function processCanvas(canvas, source) {
  setBusy(true);
  markScanned();
  els.scoreCircle.textContent = '…';
  delete els.scoreCircle.dataset.level;
  setStatus(_t('Analysiere…'), _t('Bildqualität wird geprüft.'));

  try {
    const result = evaluate(analyzeImage(canvas));
    session.lastPhoto = result;
    resetAuth(); // neuer Scan = vermutlich neue Karte
    showResult(result, [_t('Bild wird erkannt…')]);

    const found = await recognizeScan(canvas, result);
    const { art, card } = found;
    session.lastSetCode = card.code;
    if (card.name) els.cardName.value = card.name;
    session.scanHints = { partial: card.partial, extraText: card.extraText, imageCandidates: art.candidates, edition: card.edition ?? null };
    showResult(result, scanResultLines(result, found));

    rememberLastScan(canvas, card.name);
    rememberScanReport({ result, found, source });
    if (session.scanHints) session.scanHints.photo = session.lastScanPhoto;
    addHistory({
      date: new Date().toISOString(),
      source,
      name: card.name,
      code: card.code?.full ?? '',
      edition: card.edition ?? '',
      score: result.score,
      status: result.status,
    });

    // Serien-Scan: sicher erkannte Karten sofort, unsichere nach Antippen in der Trefferliste
    session.seriesArmed = seriesOn() && Boolean(card.name || art.candidates.length);
    if (card.name) await lookupPrice(card.name, els.language.value, card.code, { sure: isSureSource(card.nameSource) });
    else if (art.candidates.length) await showArtCandidates(art.candidates, els.language.value, card.code);
    els.resultLinks.hidden = !(card.name || art.candidates.length);
  } catch (err) {
    console.error(err);
    setStatus(_t('Fehler bei der Analyse'), errorText(err));
  } finally {
    setBusy(false);
  }
}

export function initScan() {
  setCaptureHandler(processCanvas);
}
