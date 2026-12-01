'use strict';

/* =========================================================
   YGO Scanner – js/scan.js
   Ablauf eines Scans: Analyse → Erkennung → Preis
   Alle Dateien teilen sich einen gemeinsamen Bereich und werden
   in fester Reihenfolge geladen (siehe index.html).
   ========================================================= */

/* ---------- Ablauf eines Scans ---------- */

async function processCanvas(canvas, source) {
  setBusy(true);
  els.scoreCircle.textContent = '…';
  delete els.scoreCircle.dataset.level;
  setStatus('Analysiere…', 'Bildqualität wird geprüft.');

  try {
    const result = evaluate(analyzeImage(canvas));
    lastPhoto = result;
    resetAuth(); // neuer Scan = vermutlich neue Karte
    showResult(result, ['Bild wird erkannt…']);

    // Bilderkennung zuerst: schnell, sprachunabhängig, unabhängig von glänzender Schrift
    let art = { status: 'skipped', candidates: [] };
    if (result.isCropped) {
      try {
        art = await recognizeArtwork(canvas);
      } catch (err) {
        console.warn(err);
      }
    }
    let card = { name: '', nameSource: '', code: null, passcodes: [], partial: null, extraText: '' };
    let ocrNote = '';
    try {
      card = await identifyCard(canvas, result.isCropped, art, (step) => showResult(result, [step]));
      if (!card.name && !card.code && !card.passcodes.length) ocrNote = 'Kein Text erkannt – gib den Namen manuell ein.';
    } catch (err) {
      console.warn(err);
      ocrNote = 'Texterkennung nicht verfügbar (offline?). Gib den Namen manuell ein.';
      if (art.status === 'strong') card = { ...card, name: art.best.name, nameSource: 'Bilderkennung' };
    }
    lastSetCode = card.code;
    const nameSource = card.nameSource;
    if (card.name) els.cardName.value = card.name;
    scanHints = { partial: card.partial, extraText: card.extraText, imageCandidates: art.candidates, edition: card.edition ?? null };

    const sure = ['Kartennummer', 'Set-Code', 'Bilderkennung'].includes(nameSource);
    const artLine = {
      strong: `Bilderkennung: ${art.best?.name}`,
      candidates: `Bilderkennung: ${art.candidates.length} mögliche Karte${art.candidates.length === 1 ? '' : 'n'}`,
      none: 'Bilderkennung: keine passende Karte gefunden',
      unavailable: 'Bilderkennung: Datenbank noch nicht verfügbar',
    }[art.status] ?? '';
    let tip = '';
    if (!result.isCropped) {
      tip = 'Tipp: Schneide das Foto vorher so zu, dass nur die Karte zu sehen ist – oder nutze die Kamera mit dem Rahmen.';
    } else if (!sure) {
      tip = 'Tipp: Karte formatfüllend in den Rahmen, Licht aus, leicht kippen, bis nichts spiegelt. Wichtig sind vor allem die Kartennummer unten links und der Set-Code rechts unter dem Bild.';
    }

    showResult(result, [
      card.name && `Erkannter Name: ${card.name} (über ${nameSource})`,
      card.code && `Set-Code: ${card.code.full}`,
      card.passcodes.length > 0 && `Kartennummer: ${card.passcodes.join(', ')}`,
      card.edition && `Auflage: ${EDITIONS[card.edition]}`,
      artLine,
      ocrNote,
      tip,
      lastCaptureInfo && `Aufnahme: ${lastCaptureInfo}`,
    ]);

    rememberLastScan(canvas, card.name);
    if (scanHints) scanHints.photo = lastScanPhoto; // eigenes Foto für den Sammelordner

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
    seriesArmed = seriesOn() && Boolean(card.name || art.candidates.length);
    if (card.name) await lookupPrice(card.name, els.language.value, card.code);
    else if (art.candidates.length) await showArtCandidates(art.candidates, els.language.value, card.code);
    els.resultLinks.hidden = !(card.name || art.candidates.length);
  } catch (err) {
    console.error(err);
    setStatus('Fehler bei der Analyse', err.message);
  } finally {
    setBusy(false);
  }
}
