import { _t } from './i18n.js';
import { CODE_LANG, els, IS_NATIVE, nativePlugin } from './core.js';
import { loadCardIndex } from './artwork.js';
import { nameFromPasscode, nameFromSetCode, nameFromStats } from './cardapi.js';
import {
  cleanName, detectEdition, extractPartialCode, extractPasscodes, extractSetCode, extractStats, guessName,
  plausibleName, uniqueSetCodes,
} from './cardtext.js';
import { getWorker, OCR_ZONES, recognizeAll } from './ocr.js';

/** @typedef {import('./artwork.js').ArtResult} ArtResult */
/** @typedef {{ text: string, x?: number, y?: number, w?: number, h?: number }} OcrLine  Zeile der Android-Texterkennung */

/** @param {SetCode | null} code */
function setLanguageFromCode(code) {
  const lang = code ? CODE_LANG[code.lang] : undefined;
  if (lang && [...els.language.options].some((o) => o.value === lang)) els.language.value = lang;
}

/* Karte erkennen
   Reihenfolge nach Tempo und Zuverlässigkeit: Set-Code → Bild → Kartennummer → Kartentext → Name.
   Sobald ein Schritt die Karte sicher kennt, hören wir auf. */

// Erster von höchstens drei Set-Codes, zu dem die Datenbank einen Namen kennt.
// Der Code legt auch die Sprache fest (DE, EN, FR …).
/** @param {SetCode[]} codes */
async function firstKnownSetCode(codes) {
  for (const code of codes.slice(0, 3)) {
    setLanguageFromCode(code);
    const name = await nameFromSetCode(code, els.language.value).catch(() => '');
    if (name) return { name, code };
  }
  return null;
}

/** @param {string} text  ganzer gelesener Text */
async function nameFromCardText(text) {
  const stats = extractStats(text);
  return stats ? nameFromStats(stats, text, els.language.value).catch(() => '') : '';
}

/** @param {string[]} passcodes */
const nameFromPasscodes = (passcodes) => (passcodes.length ? nameFromPasscode(passcodes, els.language.value).catch(() => '') : '');

// Sichere Bilderkennung: Name in der eingestellten Sprache, sonst der englische
/** @param {{ id: number, name: string }} best */
const nameFromArt = async (best) => (await nameFromPasscode([String(best.id)], els.language.value).catch(() => '')) || best.name;

// Diese Quellen liefern den Namen aus der Kartendatenbank – nur die Texterkennung allein ist unsicher
/** @param {string} nameSource */
export const isSureSource = (nameSource) =>
  [_t('Set-Code'), _t('Kartennummer'), _t('Bilderkennung'), _t('Kartentext')].includes(nameSource);

/**
 * @typedef {object} CardGuess
 * @property {string} name
 * @property {string} nameSource  wodurch der Name gefunden wurde (Set-Code, Bild …)
 * @property {import('./cardtext.js').SetCode | null} code
 * @property {string[]} passcodes
 * @property {ReturnType<typeof extractPartialCode>} partial
 * @property {string} extraText
 * @property {string} [edition]   nur die Android-Erkennung liest die Auflage
 * @property {Record<string, any>} raw  Rohdaten für den Fehlerbericht
 */

/**
 * @param {HTMLCanvasElement} canvas
 * @param {boolean} isCropped  nur die Karte im Bild (Kamera-Rahmen oder zugeschnitten)
 * @param {ArtResult} art
 * @param {(step: string) => void} onStep
 * @returns {Promise<CardGuess>}
 */
export async function identifyCard(canvas, isCropped, art, onStep) {
  // In der Android-App zuerst die Google-Texterkennung; liest sie nichts oder scheitert sie, Tesseract
  /** @type {CardGuess | null} */
  let empty = null;
  if (IS_NATIVE) {
    try {
      const guess = await identifyCardNative(canvas, isCropped, art, onStep);
      if (guess.name || guess.code || guess.extraText.trim()) return guess;
      empty = guess;
    } catch (err) {
      console.warn('Google-Texterkennung nicht verfügbar, nutze Tesseract', err);
    }
  }
  try {
    const worker = await getWorker();
    return await (isCropped ? identifyCroppedCard(worker, canvas, art, onStep) : identifyFullPhoto(worker, canvas, onStep));
  } catch (err) {
    // Tesseract nicht erreichbar (offline): das leere Ergebnis zählt dann als „nichts erkannt“ statt als Fehler
    if (!empty) throw err;
    console.warn('Tesseract nicht verfügbar', err);
    return empty;
  }
}

// Android: Google ML Kit liest das ganze Bild auf einmal, samt Position jeder Zeile
/** @param {HTMLCanvasElement} canvas @param {boolean} isCropped @param {ArtResult} art @param {(step: string) => void} onStep */
async function identifyCardNative(canvas, isCropped, art, onStep) {
  const plugin = nativePlugin('CardOcr');
  if (!plugin?.recognize) throw new Error('CardOcr nicht verfügbar');
  onStep(_t('Text wird gelesen…'));
  const image = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  const res = await plugin.recognize({ image });
  /** @type {OcrLine[]} */
  const lines = Array.isArray(res?.lines) ? res.lines : [];
  const allText = res?.text ?? lines.map((l) => l.text).join('\n');

  // Set-Codes (je Zeile, dann Gesamttext), Kartennummern (untere Zeilen zuerst)
  const codes = uniqueSetCodes([...lines.map((l) => l.text), allText]);
  const byBottom = [...lines].sort((a, b) => (b.y ?? 0) - (a.y ?? 0));
  const passcodes = [...new Set([...byBottom.flatMap((l) => extractPasscodes(l.text)), ...extractPasscodes(allText)])];

  const out = {
    name: '', nameSource: '', code: codes[0] ?? null, passcodes,
    partial: lines.map((l) => extractPartialCode(l.text)).find(Boolean) ?? null,
    extraText: allText.replace(/\n/g, ' '), edition: detectEdition(allText),
    raw: { engine: 'mlkit', lines: lines.slice(0, 60).map((l) => ({ text: l.text, x: l.x, y: l.y, w: l.w, h: l.h })) }, // für den Fehlerbericht
  };

  const byCode = await firstKnownSetCode(codes);
  if (byCode) return { ...out, ...byCode, nameSource: _t('Set-Code') };
  if (art.status === 'strong' && art.best) return { ...out, name: await nameFromArt(art.best), nameSource: _t('Bilderkennung') };
  const byPasscode = await nameFromPasscodes(passcodes);
  if (byPasscode) return { ...out, name: byPasscode, nameSource: _t('Kartennummer') };
  const byText = await nameFromCardText(allText);
  if (byText) return { ...out, name: byText, nameSource: _t('Kartentext') };
  const name = nativeNameLine(lines, isCropped, res, canvas) || guessName(allText);
  return { ...out, name, nameSource: name ? _t('Texterkennung, unsicher') : '' };
}

/** @param {OcrLine[]} lines @param {boolean} isCropped @param {{ width?: number, height?: number } | null} res @param {HTMLCanvasElement} canvas */
function nativeNameLine(lines, isCropped, res, canvas) {
  if (!isCropped) return '';
  const H = res?.height || canvas.height;
  const W = res?.width || canvas.width;
  const top = lines
    .filter((l) => l.y != null && l.y + (l.h ?? 0) / 2 < H * 0.13 && (l.x ?? 0) < W * 0.8 && plausibleName(l.text))
    .sort((a, b) => b.text.length - a.text.length)[0];
  const name = top ? cleanName(top.text) : '';
  return name.length >= 3 ? name : '';
}

// Tesseract, zugeschnittene Karte: nur die nötigen Bereiche lesen, Schritt für Schritt
/** @param {TesseractWorker} worker @param {HTMLCanvasElement} canvas @param {ArtResult} art @param {(step: string) => void} onStep */
async function identifyCroppedCard(worker, canvas, art, onStep) {
  /** @type {CardGuess} */
  const out = { name: '', nameSource: '', code: null, passcodes: [], partial: null, extraText: '', raw: { engine: 'tesseract' } };

  // 1. Set-Code: legt Sprache und Ausgabe fest und liefert oft schon den Namen
  onStep(_t('Set-Code wird gelesen…'));
  const codeTexts = (await recognizeAll(worker, canvas, OCR_ZONES.code,
    (r) => Boolean(extractSetCode(r.text)))).map((r) => r.text);
  out.raw.code = codeTexts;
  const codes = uniqueSetCodes(codeTexts);
  out.partial = codeTexts.map(extractPartialCode).find(Boolean) ?? null;
  const byCode = await firstKnownSetCode(codes);
  if (byCode) return { ...out, ...byCode, nameSource: _t('Set-Code') };
  out.code = codes[0] ?? null;

  // 2. Bilderkennung sicher → fertig (Kartennummer und Name nicht mehr nötig)
  if (art.status === 'strong' && art.best) return { ...out, name: await nameFromArt(art.best), nameSource: _t('Bilderkennung') };

  // 3. Kartennummer
  onStep(_t('Kartennummer wird gelesen…'));
  const passTexts = (await recognizeAll(worker, canvas, OCR_ZONES.passcode,
    (r) => extractPasscodes(r.text).length > 0)).map((r) => r.text);
  out.raw.passcode = passTexts;
  out.passcodes = [...new Set(passTexts.flatMap(extractPasscodes))];
  const byPasscode = await nameFromPasscodes(out.passcodes);
  if (byPasscode) return { ...out, name: byPasscode, nameSource: _t('Kartennummer') };

  // 4. Name (am unzuverlässigsten bei glänzender Schrift)
  onStep(_t('Name wird gelesen…'));
  const names = await recognizeAll(worker, canvas, OCR_ZONES.name,
    (r) => r.confidence >= 85 && plausibleName(r.text));
  out.extraText = names.map((r) => r.text).join(' ');
  out.raw.name = names.map((r) => ({ text: r.text, confidence: Math.round(r.confidence) }));
  const best = names.filter((r) => plausibleName(r.text)).sort((a, b) => b.confidence - a.confidence)[0];
  if (best && best.confidence >= 40) out.name = cleanName(best.text);
  if (out.name) out.nameSource = _t('Texterkennung, unsicher');
  return out;
}

// Tesseract, unbeschnittenes Foto: ganzes Bild lesen (langsamer, nur hier nötig)
/** @param {TesseractWorker} worker @param {HTMLCanvasElement} canvas @param {(step: string) => void} onStep */
async function identifyFullPhoto(worker, canvas, onStep) {
  onStep(_t('Text wird gelesen…'));
  const text = (await worker.recognize(canvas)).data.text;
  const out = {
    name: guessName(text), nameSource: '', code: extractSetCode(text), passcodes: extractPasscodes(text),
    partial: null, extraText: '', raw: { engine: 'tesseract', full: text },
  };
  const byCode = out.code ? await firstKnownSetCode([out.code]) : null;
  if (byCode) return { ...out, name: byCode.name, nameSource: _t('Set-Code') };
  const byPasscode = await nameFromPasscodes(out.passcodes);
  if (byPasscode) return { ...out, name: byPasscode, nameSource: _t('Kartennummer') };
  const byText = await nameFromCardText(text);
  if (byText) return { ...out, name: byText, nameSource: _t('Kartentext') };
  if (out.name) out.nameSource = _t('Texterkennung, unsicher');
  return out;
}

// Lädt Texterkennung und Bild-Datenbank vorab, damit der erste Scan nicht warten muss
export function warmUp() {
  if (!IS_NATIVE) getWorker().catch(() => {}); // die Android-App nutzt die Google-Texterkennung
  loadCardIndex().catch(() => {});
}

/* Set-Code → Kartenname: funktioniert auch, wenn der Name glänzt */

