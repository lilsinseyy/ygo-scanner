import { _t } from './i18n.js';
import { API_LANG, CODE_LANG, CONFIG, els, IS_NATIVE, loadScript, setStatus } from './core.js';
import { clamp } from './camera.js';

/* ---------- Bildanalyse ---------- */

export function analyzeImage(source) {
  // Für die Analyse auf max. 400 px verkleinern (schnell genug fürs Handy)
  const scale = Math.min(1, 400 / Math.max(source.width, source.height));
  const w = Math.max(3, Math.round(source.width * scale));
  const h = Math.max(3, Math.round(source.height * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const gray = new Float32Array(w * h);
  let sumLum = 0;
  let sumSat = 0;
  let clipped = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[p] = lum;
    sumLum += lum;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    sumSat += max === 0 ? 0 : (max - min) / max;
    if (lum < 8 || lum > 247) clipped++;
  }

  // Schärfe = Varianz des Laplace-Filters
  let sum = 0, sumSq = 0, count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const lap = 4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - w] - gray[p + w];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  const mean = sum / count;

  const n = w * h;
  return {
    sharpness: sumSq / count - mean * mean,
    brightness: sumLum / n,
    saturation: sumSat / n,
    clipRatio: clipped / n,
    ratio: Math.min(source.width, source.height) / Math.max(source.width, source.height),
  };
}

export function evaluate(m) {
  const quality = [];
  const suspicious = [];
  const info = [];
  let score = 100;

  if (m.sharpness < 60) {
    score -= 35;
    quality.push(_t('Bild unscharf – Schrift und Kanten sind nicht beurteilbar.'));
  } else if (m.sharpness < 150) {
    score -= 10;
    quality.push(_t('Bild leicht unscharf.'));
  }

  if (m.brightness < 60) {
    score -= 20;
    quality.push(_t('Bild zu dunkel.'));
  } else if (m.brightness > 200) {
    score -= 20;
    quality.push(_t('Bild überbelichtet.'));
  }

  if (m.clipRatio > 0.15) {
    score -= 10;
    quality.push(_t('Starke Spiegelungen oder Schatten.'));
  }

  if (m.saturation > 0.65) {
    score -= 15;
    suspicious.push(_t('Ungewöhnlich kräftige Farben – bei Fälschungen häufig, kann aber auch am Licht liegen.'));
  } else if (m.saturation < 0.12) {
    score -= 15;
    suspicious.push(_t('Sehr blasse Farben – kann auf schwachen Druck oder schlechtes Licht hindeuten.'));
  }

  const isCropped = Math.abs(m.ratio - CONFIG.cardRatio) <= CONFIG.ratioTolerance;
  if (!isCropped) info.push(_t('Bild ist nicht auf die Karte zugeschnitten – Format nicht prüfbar.'));

  score = Math.max(0, Math.min(100, Math.round(score)));

  const badQuality = m.sharpness < 60 || m.brightness < 60 || m.brightness > 200;
  let status, level;
  if (badQuality) {
    status = _t('Bild ungeeignet – bitte neu scannen');
    level = 'bad';
  } else if (suspicious.length) {
    status = _t('Genauer prüfen');
    level = 'warn';
  } else {
    status = _t('Keine Auffälligkeiten');
    level = 'good';
  }

  return { score, status, level, findings: [...quality, ...suspicious, ...info], suspicious, isCropped };
}

export function showResult(result, extraLines = []) {
  els.scoreCircle.textContent = result.score;
  els.scoreCircle.dataset.level = result.level;
  setStatus(
    result.status,
    ...result.findings,
    ...extraLines,
    _t('Hinweis: Eine Fotoanalyse ersetzt keine echte Prüfung (Lupe, Lichttest, Hologramm, Rückseite).'),
  );
}

/* ---------- Texterkennung (OCR) ---------- */

let workerPromise = null;

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      if (!window.Tesseract) await loadScript(CONFIG.tesseractUrl);
      return window.Tesseract.createWorker(CONFIG.ocrLanguages);
    })().catch((err) => {
      workerPromise = null; // beim nächsten Scan erneut versuchen
      throw err;
    });
  }
  return workerPromise;
}

// Typische OCR-Verwechslungen im Zahlenteil des Set-Codes korrigieren
const DIGIT_FIX = { O: '0', D: '0', Q: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6' };

const fixDigits = (text) => text.replace(/[ODQILZSBG]/g, (c) => DIGIT_FIX[c]);

// Nummernteil: drei Ziffern (LOB-DE005) oder – bei Speed Duel – Buchstabe + zwei Ziffern
// (SGX1-DEA01 aus Box A, SGX1-DES01 = Skill-Karte, SS01-DEB12 aus Starter-Deck B)
const SET_NUM = '([0-9ODQILZSBG]{3}|[A-Z][0-9ODQILZSBG]{2})';

export function extractSetCode(text) {
  const t = text.toUpperCase().replace(/[–—_~]/g, '-');
  // Normalfall mit Bindestrich: MAMS-EN122, LOB-DE005, LOB-005, SGX1-DEA01
  let match = t.match(new RegExp(`\\b([A-Z0-9]{2,5}) ?- ?([A-Z]{0,2})${SET_NUM}\\b`));
  // OCR hat den Bindestrich verschluckt, aber ein Sprachkürzel ist da: MAMSEN122
  if (!match) match = t.match(new RegExp(`\\b([A-Z0-9]{3,4})(EN|DE|FR|IT|SP|PT)${SET_NUM}\\b`));
  if (!match) return null;
  const [, set, lang, raw] = match;
  const lead = raw[0];
  let num;
  let alt = null;
  if (/[0-9]/.test(lead)) {
    num = fixDigits(raw);
  } else if (DIGIT_FIX[lead] && /^[0-9ODQILZSBG]{3}$/.test(raw)) {
    // „S01“ kann eine Skill-Karte sein oder ein verlesenes „501“ – beides merken, die Datenbank entscheidet.
    // Nummern ab 500 gibt es praktisch nicht: S/B/G vorn ist also eher der Speed-Duel-Buchstabe.
    const digits = fixDigits(raw);
    const letter = lead + fixDigits(raw.slice(1));
    [num, alt] = 'SBG'.includes(lead) ? [letter, digits] : [digits, letter];
  } else {
    num = lead + fixDigits(raw.slice(1)); // Speed-Duel-Nummer mit Buchstabe
  }
  return { full: `${set}-${lang}${num}`, set, lang, num, alt };
}

// Gleiche Karte? (Nummer oder – bei Speed Duel – die Buchstaben-Variante)
export const sameSetNum = (code, parsed) => parsed.set === code.set && (parsed.num === code.num || (code.alt != null && parsed.num === code.alt));

// Kartennummer (Passcode): 8 Ziffern unten links auf der Karte, eindeutig pro Karte
function extractPasscodes(text) {
  const tokens = text.toUpperCase().match(/(?<![0-9A-Z])[0-9ODQILZSBG]{8}(?![0-9A-Z])/g) ?? [];
  const codes = tokens
    .filter((tok) => tok.replace(/\D/g, '').length >= 6)
    .map(fixDigits);
  return [...new Set(codes)];
}

function cleanName(text) {
  return text
    .replace(/[^A-Za-zÀ-ÿß0-9 '\-&.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function guessName(text) {
  return text
    .split('\n')
    .map(cleanName)
    .find((line) => line.replace(/[^A-Za-zÀ-ÿß]/g, '').length >= 4) ?? '';
}

/* Bildvorverarbeitung für OCR: glänzende (Foil-)Schrift lesbarer machen */

function otsuThreshold(values) {
  const hist = new Array(256).fill(0);
  values.forEach((v) => hist[v]++);
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, threshold = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; threshold = t; }
  }
  return threshold;
}

// Lokale (adaptive) Schwelle: vergleicht jeden Pixel mit seiner Umgebung –
// robust gegen Spiegelungen, die nur Teile der Schrift aufhellen
function adaptiveThreshold(values, w, h, radius, offset = 10) {
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += values[y * w + x];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1);
      const sum = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1]
        - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = values[y * w + x] > mean - offset ? 255 : 0;
    }
  }
  return out;
}

// Schneidet einen Bereich aus, bringt die Schrift auf eine gut lesbare Höhe und erzeugt
// die in zone.variants gewünschten Varianten: gray, adaptive, binary, inverted, blue
function ocrVariants(source, zone) {
  const sx = Math.round(source.width * zone.left);
  const sy = Math.round(source.height * zone.top);
  const sw = Math.max(1, Math.round(source.width * zone.width));
  const sh = Math.max(1, Math.round(source.height * zone.height));
  const linePx = source.height * zone.line; // erwartete Schrifthöhe im Original
  const cache = new Map();

  const prepare = (lineHeight) => {
    if (cache.has(lineHeight)) return cache.get(lineHeight);
    let scale = clamp(lineHeight / linePx, 0.5, 4);
    scale = Math.min(scale, Math.sqrt(2_500_000 / (sw * sh))); // Speicher schonen
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const base = document.createElement('canvas');
    base.width = w;
    base.height = h;
    const ctx = base.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const lum = new Uint8ClampedArray(w * h);
    const blue = new Uint8ClampedArray(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      lum[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      blue[p] = data[i + 2];
    }
    const prepared = { w, h, lum, blue, lineHeight };
    cache.set(lineHeight, prepared);
    return prepared;
  };

  // Kontrast strecken: 2. bis 98. Perzentil auf 0–255
  const stretch = (values) => {
    const hist = new Uint32Array(256);
    values.forEach((v) => hist[v]++);
    const pick = (q) => {
      let acc = 0;
      for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= values.length * q) return i; }
      return 255;
    };
    const lo = pick(0.02);
    const range = Math.max(1, pick(0.98) - lo);
    return values.map((v) => ((v - lo) * 255) / range);
  };
  const binarize = (values) => {
    const t = otsuThreshold(values);
    return values.map((v) => (v > t ? 255 : 0));
  };

  const toCanvas = ({ w, h }, values) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cctx = c.getContext('2d');
    const img = cctx.createImageData(w, h);
    for (let p = 0, i = 0; p < values.length; p++, i += 4) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = values[p];
      img.data[i + 3] = 255;
    }
    cctx.putImageData(img, 0, 0);
    return c;
  };

  const make = {
    gray: (p) => stretch(p.lum),
    adaptive: (p) => adaptiveThreshold(stretch(p.lum), p.w, p.h, Math.max(8, Math.round(p.lineHeight * 0.75))),
    binary: (p) => binarize(stretch(p.lum)),
    inverted: (p) => binarize(stretch(p.lum)).map((v) => 255 - v),
    blue: (p) => binarize(stretch(p.blue)),
  };

  // Varianten erst bei Bedarf erzeugen (spart Zeit, wenn früh ein gutes Ergebnis kommt)
  return zone.variants.map(([kind, lineHeight]) => () => {
    const prepared = prepare(lineHeight);
    return toCanvas(prepared, make[kind](prepared));
  });
}

// Liest einen Bereich in allen Varianten; stopWhen(ergebnisse) kann früh abbrechen
/** @param {(results: { text: string, confidence: number }[]) => boolean} [stopWhen] */
async function recognizeAll(worker, source, zone, stopWhen = () => false) {
  await worker.setParameters({
    tessedit_pageseg_mode: zone.psm,
    tessedit_char_whitelist: zone.whitelist ?? '',
  });
  const results = [];
  try {
    for (const makeVariant of ocrVariants(source, zone)) {
      const { data } = await worker.recognize(makeVariant());
      results.push({ text: data.text.trim(), confidence: data.confidence });
      if (stopWhen(results)) break;
    }
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: '3', tessedit_char_whitelist: '' });
  }
  return results;
}

// Teil-Code ohne Set-Kürzel, z. B. "EN122" – hilft bei der Auswahl ähnlicher Karten
function extractPartialCode(text) {
  const match = text.toUpperCase().match(/(EN|DE|FR|IT|SP|PT)([0-9ODQILZSBG]{3})(?![0-9A-Z])/);
  return match ? { lang: match[1], num: fixDigits(match[2]) } : null;
}

function plausibleName(text) {
  const name = cleanName(text);
  const letters = name.replace(/[^A-Za-zÀ-ÿß]/g, '').length;
  return name.length >= 3 && letters / name.length >= 0.6;
}

// Bereiche auf einer zugeschnittenen Karte (Anteile von Breite/Höhe).
// line = erwartete Schrifthöhe · psm 6 = Textblock, 11 = verstreuter Text
// variants = [Aufbereitung, Ziel-Schrifthöhe in px] – Reihenfolge nach Erfolgsquote in Tests
const OCR_ZONES = {
  name: {
    left: 0.05, top: 0.025, width: 0.78, height: 0.085, line: 0.045, psm: '6',
    variants: [['gray', 64], ['gray', 40], ['binary', 64], ['inverted', 64]],
  },
  code: {
    left: 0.5, top: 0.69, width: 0.48, height: 0.08, line: 0.02, psm: '11',
    whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-',
    variants: [['gray', 40], ['binary', 40], ['gray', 64]],
  },
  passcode: {
    left: 0.02, top: 0.925, width: 0.5, height: 0.06, line: 0.02, psm: '6',
    variants: [['gray', 40], ['gray', 64], ['binary', 48]],
  },
};

function setLanguageFromCode(code) {
  const lang = CODE_LANG[code?.lang];
  if (lang && [...els.language.options].some((o) => o.value === lang)) els.language.value = lang;
}

/* Google-Texterkennung (ML Kit) – nur in der Android-App, deutlich besser bei kleiner Schrift */

export function nativePlugin(name) {
  const cap = window.Capacitor;
  return cap?.Plugins?.[name] ?? (typeof cap?.registerPlugin === 'function' ? cap.registerPlugin(name) : null);
}

const FIRST_EDITION = /1\.\s*Auflage|1st\s*Edition|1(?:re|ère)\s*[ÉE]dition|1a\s*Edizione|1\.?\s*Edici[oó]n/i;
const LIMITED_EDITION = /Limited\s*Edition|Limitierte\s*Auflage|[ÉE]dition\s*Limit[ée]e|Edizione\s*Limitata|Edici[oó]n\s*Limitada/i;

// Ohne Schriftzug ist die Karte Unlimited
function detectEdition(text) {
  if (FIRST_EDITION.test(text)) return 'first';
  if (LIMITED_EDITION.test(text)) return 'limited';
  return 'unlimited';
}

/* ---------- Karte erkennen ----------
   Reihenfolge nach Tempo und Zuverlässigkeit: Set-Code → Bild → Kartennummer → Name.
   Sobald ein Schritt die Karte sicher kennt, hören wir auf. */

// Set-Codes aus mehreren gelesenen Texten, ohne Doppelte
function uniqueSetCodes(texts) {
  const codes = [];
  texts.forEach((t) => {
    const c = extractSetCode(t);
    if (c && !codes.some((x) => x.full === c.full)) codes.push(c);
  });
  return codes;
}

// Erster von höchstens drei Set-Codes, zu dem die Datenbank einen Namen kennt.
// Der Code legt auch die Sprache fest (DE, EN, FR …).
async function firstKnownSetCode(codes) {
  for (const code of codes.slice(0, 3)) {
    setLanguageFromCode(code);
    const name = await nameFromSetCode(code, els.language.value).catch(() => '');
    if (name) return { name, code };
  }
  return null;
}

const nameFromPasscodes = (passcodes) => (passcodes.length ? nameFromPasscode(passcodes, els.language.value).catch(() => '') : '');

// Sichere Bilderkennung: Name in der eingestellten Sprache, sonst der englische
const nameFromArt = async (art) => (await nameFromPasscode([String(art.best.id)], els.language.value).catch(() => '')) || art.best.name;

/**
 * @typedef {object} CardGuess
 * @property {string} name
 * @property {string} nameSource  wodurch der Name gefunden wurde (Set-Code, Bild …)
 * @property {object | null} code
 * @property {string[]} passcodes
 * @property {object | null} partial
 * @property {string} extraText
 * @property {string} [edition]   nur die Android-Erkennung liest die Auflage
 * @property {object} raw         Rohdaten für den Fehlerbericht
 */

/** @returns {Promise<CardGuess>} */
export async function identifyCard(canvas, isCropped, art, onStep) {
  // In der Android-App zuerst die Google-Texterkennung, bei Problemen Tesseract
  if (IS_NATIVE) {
    try {
      return await identifyCardNative(canvas, isCropped, art, onStep);
    } catch (err) {
      console.warn('Google-Texterkennung nicht verfügbar, nutze Tesseract', err);
    }
  }
  const worker = await getWorker();
  return isCropped ? identifyCroppedCard(worker, canvas, art, onStep) : identifyFullPhoto(worker, canvas, onStep);
}

// Android: Google ML Kit liest das ganze Bild auf einmal, samt Position jeder Zeile
async function identifyCardNative(canvas, isCropped, art, onStep) {
  const plugin = nativePlugin('CardOcr');
  if (!plugin?.recognize) throw new Error('CardOcr nicht verfügbar');
  onStep(_t('Text wird gelesen…'));
  const image = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  const res = await plugin.recognize({ image });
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
  if (art.status === 'strong') return { ...out, name: await nameFromArt(art), nameSource: _t('Bilderkennung') };
  const byPasscode = await nameFromPasscodes(passcodes);
  if (byPasscode) return { ...out, name: byPasscode, nameSource: _t('Kartennummer') };
  const name = nativeNameLine(lines, isCropped, res, canvas) || guessName(allText);
  return { ...out, name, nameSource: name ? _t('Texterkennung, unsicher') : '' };
}

function nativeNameLine(lines, isCropped, res, canvas) {
  if (!isCropped) return '';
  const H = res?.height || canvas.height;
  const W = res?.width || canvas.width;
  const top = lines
    .filter((l) => l.y != null && l.y + l.h / 2 < H * 0.13 && l.x < W * 0.8 && plausibleName(l.text))
    .sort((a, b) => b.text.length - a.text.length)[0];
  const name = top ? cleanName(top.text) : '';
  return name.length >= 3 ? name : '';
}

// Tesseract, zugeschnittene Karte: nur die nötigen Bereiche lesen, Schritt für Schritt
async function identifyCroppedCard(worker, canvas, art, onStep) {
  const out = { name: '', nameSource: '', code: null, passcodes: [], partial: null, extraText: '', raw: { engine: 'tesseract' } };

  // 1. Set-Code: legt Sprache und Ausgabe fest und liefert oft schon den Namen
  onStep(_t('Set-Code wird gelesen…'));
  const codeTexts = (await recognizeAll(worker, canvas, OCR_ZONES.code,
    (r) => Boolean(extractSetCode(r.at(-1).text)))).map((r) => r.text);
  out.raw.code = codeTexts;
  const codes = uniqueSetCodes(codeTexts);
  out.partial = codeTexts.map(extractPartialCode).find(Boolean) ?? null;
  const byCode = await firstKnownSetCode(codes);
  if (byCode) return { ...out, ...byCode, nameSource: _t('Set-Code') };
  out.code = codes[0] ?? null;

  // 2. Bilderkennung sicher → fertig (Kartennummer und Name nicht mehr nötig)
  if (art.status === 'strong') return { ...out, name: await nameFromArt(art), nameSource: _t('Bilderkennung') };

  // 3. Kartennummer
  onStep(_t('Kartennummer wird gelesen…'));
  const passTexts = (await recognizeAll(worker, canvas, OCR_ZONES.passcode,
    (r) => extractPasscodes(r.at(-1).text).length > 0)).map((r) => r.text);
  out.raw.passcode = passTexts;
  out.passcodes = [...new Set(passTexts.flatMap(extractPasscodes))];
  const byPasscode = await nameFromPasscodes(out.passcodes);
  if (byPasscode) return { ...out, name: byPasscode, nameSource: _t('Kartennummer') };

  // 4. Name (am unzuverlässigsten bei glänzender Schrift)
  onStep(_t('Name wird gelesen…'));
  const names = await recognizeAll(worker, canvas, OCR_ZONES.name,
    (r) => r.at(-1).confidence >= 85 && plausibleName(r.at(-1).text));
  out.extraText = names.map((r) => r.text).join(' ');
  out.raw.name = names.map((r) => ({ text: r.text, confidence: Math.round(r.confidence) }));
  const best = names.filter((r) => plausibleName(r.text)).sort((a, b) => b.confidence - a.confidence)[0];
  if (best && best.confidence >= 40) out.name = cleanName(best.text);
  if (out.name) out.nameSource = _t('Texterkennung, unsicher');
  return out;
}

// Tesseract, unbeschnittenes Foto: ganzes Bild lesen (langsamer, nur hier nötig)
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
  if (out.name) out.nameSource = _t('Texterkennung, unsicher');
  return out;
}

// Lädt Texterkennung und Bild-Datenbank vorab, damit der erste Scan nicht warten muss
export function warmUp() {
  if (!IS_NATIVE) getWorker().catch(() => {}); // die Android-App nutzt die Google-Texterkennung
  loadCardIndex().catch(() => {});
}

/* ---------- Bilderkennung (Artwork-Fingerabdruck) ----------
   WICHTIG: muss exakt tools/fingerprint.py entsprechen (gleiche FP-Version). */

const FP = { version: 2, inset: 0.06, grid: 32, freq: 10, phashBytes: 16, colorGrid: 4, maxSide: 320 };
const FP_BITS = FP.freq * FP.freq - 1; // 99 genutzte Bits (ohne Gleichanteil)
// Lage des Kartenbilds auf einer normalen Karte (Anteile von Breite/Höhe)
const ART_ZONE = { left: 0.119, top: 0.181, width: 0.762, height: 0.523 };
// Abstand = Anteil abweichender Bits (0–1) + kleiner Farbanteil. Kalibriert an der echten
// Datenbank (14.653 Bilder): der ähnlichste FREMDE Nachbar liegt im Median bei 0,30,
// bei 5 % unter 0,26. Darüber wären Vorschläge meist Zufall → strenge Schwellen.
const MATCH = { strong: 0.20, strongGap: 0.05, candidate: 0.25, maxCandidates: 6, colorWeight: 0.006 };
// Versatz-Suche: Karte liegt selten exakt im Rahmen → Bildfeld leicht verschoben mitprüfen
const ART_OFFSETS = [-0.03, 0, 0.03];

const FP_COS = Array.from({ length: FP.freq }, (_, u) =>
  Float64Array.from({ length: FP.grid }, (__, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * FP.grid))));

// Mittelwert über Blöcke mit festen Grenzen – identisch zu _area_resize in Python
function areaResize(values, w, h, channels, size) {
  const out = new Float64Array(size * size * channels);
  for (let i = 0; i < size; i++) {
    const y0 = Math.floor((i * h) / size);
    const y1 = Math.max(y0 + 1, Math.floor(((i + 1) * h) / size));
    for (let j = 0; j < size; j++) {
      const x0 = Math.floor((j * w) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((j + 1) * w) / size));
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) sum += values[(y * w + x) * channels + c];
        }
        out[(i * size + j) * channels + c] = sum / ((y1 - y0) * (x1 - x0));
      }
    }
  }
  return out;
}

function artFingerprint(source, zone = { left: 0, top: 0, width: 1, height: 1 }) {
  const zx = Math.round(source.width * zone.left);
  const zy = Math.round(source.height * zone.top);
  const zw = Math.round(source.width * zone.width);
  const zh = Math.round(source.height * zone.height);
  const dx = Math.floor(zw * FP.inset);
  const dy = Math.floor(zh * FP.inset);
  const w = zw - 2 * dx;
  const h = zh - 2 * dy;
  if (w < FP.grid || h < FP.grid) return null;

  // Große Ausschnitte vorher verkleinern: spart ~90 % Rechenzeit, Ergebnis praktisch gleich
  const s = Math.min(1, FP.maxSide / Math.max(w, h));
  const cw = Math.max(FP.grid, Math.round(w * s));
  const ch = Math.max(FP.grid, Math.round(h * s));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, zx + dx, zy + dy, w, h, 0, 0, cw, ch);
  const { data } = ctx.getImageData(0, 0, cw, ch);

  const rgb = new Float64Array(cw * ch * 3);
  const gray = new Float64Array(cw * ch);
  for (let i = 0, p = 0; p < cw * ch; i += 4, p++) {
    rgb[p * 3] = data[i];
    rgb[p * 3 + 1] = data[i + 1];
    rgb[p * 3 + 2] = data[i + 2];
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }

  // pHash: DCT-II der 32×32-Verkleinerung, 10×10 niedrigste Frequenzen gegen Median
  const small = areaResize(gray, cw, ch, 1, FP.grid);
  const n = FP.freq * FP.freq;
  const coeffs = new Float64Array(n);
  for (let v = 0; v < FP.freq; v++) {
    for (let u = 0; u < FP.freq; u++) {
      let sum = 0;
      for (let y = 0; y < FP.grid; y++) {
        let row = 0;
        for (let x = 0; x < FP.grid; x++) row += small[y * FP.grid + x] * FP_COS[u][x];
        sum += row * FP_COS[v][y];
      }
      coeffs[v * FP.freq + u] = sum;
    }
  }
  const sorted = Array.from(coeffs.slice(1)).sort((a, b) => a - b);
  const med = sorted[(sorted.length - 1) / 2]; // Median von 99 Werten (wie numpy.median)
  const phash = new Uint8Array(FP.phashBytes);
  for (let k = 1; k < n; k++) {
    if (coeffs[k] > med) phash[k >> 3] |= 1 << (k & 7);
  }

  // Farbraster 4×4, je Kanal normalisiert (unabhängig von Helligkeit/Kontrast)
  const cells = FP.colorGrid * FP.colorGrid;
  const grid = areaResize(rgb, cw, ch, 3, FP.colorGrid);
  const color = new Uint8Array(cells * 3);
  for (let k = 0; k < 3; k++) {
    let mean = 0;
    for (let i = 0; i < cells; i++) mean += grid[i * 3 + k];
    mean /= cells;
    let variance = 0;
    for (let i = 0; i < cells; i++) variance += (grid[i * 3 + k] - mean) ** 2;
    const std = Math.sqrt(variance / cells);
    for (let i = 0; i < cells; i++) {
      const z = std < 1e-6 ? 0 : (grid[i * 3 + k] - mean) / std;
      color[i * 3 + k] = clamp(Math.floor(z * 40 + 0.5), -127, 127) + 128;
    }
  }
  return { phash, color };
}

const popcount = (n) => {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

let cardIndexPromise = null;

function base64Bytes(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Lädt die Bild-Datenbank einmal (danach vom Service Worker gecacht)
function loadCardIndex() {
  if (!cardIndexPromise) {
    cardIndexPromise = (async () => {
      const res = await fetch(CONFIG.cardIndexUrl, { credentials: 'omit' });
      if (!res.ok) return null;
      const json = await res.json();
      if (json.fpVersion !== FP.version) return null;
      const phashBytes = base64Bytes(json.phash);
      return {
        count: json.count,
        ids: json.ids,
        names: json.names,
        generated: json.generated,
        phash: new Uint32Array(phashBytes.buffer, phashBytes.byteOffset, phashBytes.length / 4),
        color: base64Bytes(json.color),
      };
    })().catch((err) => {
      console.warn('Bild-Datenbank nicht verfügbar', err);
      cardIndexPromise = null;
      return null;
    });
  }
  return cardIndexPromise;
}

// Sucht die ähnlichsten Kartenbilder für mehrere (versetzte) Fingerabdrücke.
// Ergebnis: [{ id, name, distance }] – kleiner = ähnlicher
function matchArtwork(fps, index) {
  const words = FP.phashBytes / 4;
  const queries = fps.map((fp) => new Uint32Array(fp.phash.buffer));
  const limit = Math.ceil((MATCH.candidate + 0.06) * FP_BITS);
  const top = [];
  for (let i = 0; i < index.count; i++) {
    let best = Infinity;
    let bestQ = 0;
    for (let q = 0; q < queries.length; q++) {
      let d = 0;
      for (let w = 0; w < words; w++) d += popcount(queries[q][w] ^ index.phash[i * words + w]);
      if (d < best) { best = d; bestQ = q; }
    }
    if (best <= limit) top.push({ i, d: best, q: bestQ });
  }
  top.sort((x, y) => x.d - y.d);

  // Farben als Feinabstimmung
  const results = top.slice(0, 80).map(({ i, d, q }) => {
    let colorDiff = 0;
    const color = fps[q].color;
    for (let k = 0; k < 48; k++) colorDiff += Math.abs(color[k] - index.color[i * 48 + k]);
    return { id: index.ids[i], distance: d / FP_BITS + (colorDiff / 192) * MATCH.colorWeight };
  }).sort((x, y) => x.distance - y.distance);

  // Pro Karte nur das beste Artwork
  const seen = new Set();
  return results.filter((r) => !seen.has(r.id) && seen.add(r.id))
    .slice(0, MATCH.maxCandidates)
    .map((r) => ({ ...r, name: index.names[String(r.id)] ?? '' }));
}

// Bilderkennung für einen Scan: { status, best?, candidates }
export async function recognizeArtwork(canvas) {
  const index = await loadCardIndex();
  if (!index) return { status: 'unavailable', candidates: [] };
  const fps = [];
  ART_OFFSETS.forEach((oy) => ART_OFFSETS.forEach((ox) => {
    const fp = artFingerprint(canvas, {
      ...ART_ZONE,
      left: ART_ZONE.left + ox * ART_ZONE.width,
      top: ART_ZONE.top + oy * ART_ZONE.height,
    });
    if (fp) fps.push(fp);
  }));
  if (!fps.length) return { status: 'too-small', candidates: [] };
  const matches = matchArtwork(fps, index).filter((m) => m.distance <= MATCH.candidate);
  if (!matches.length) return { status: 'none', candidates: [] };
  const [first, second] = matches;
  const strong = first.distance <= MATCH.strong
    && (!second || second.distance - first.distance >= MATCH.strongGap);
  return { status: strong ? 'strong' : 'candidates', best: strong ? first : null, candidates: matches };
}

// Karten per ID laden (in der gewählten Sprache, sonst Englisch)
export async function cardsByIds(ids, lang) {
  const cards = await Promise.all(ids.map(async (id) => {
    let json = API_LANG[lang] ? await apiGet('cardinfo.php', { id, language: API_LANG[lang] }).catch(() => null) : null;
    if (!json?.data?.length) json = await apiGet('cardinfo.php', { id }).catch(() => null);
    return json?.data?.[0] ?? null;
  }));
  return cards.filter(Boolean); // Reihenfolge bleibt erhalten (wahrscheinlichste zuerst)
}

/* Set-Code → Kartenname: funktioniert auch, wenn der Name glänzt */

export async function apiGet(endpoint, params) {
  let res;
  try {
    res = await fetch(`${CONFIG.api}/${endpoint}?${new URLSearchParams(params)}`, {
      credentials: 'omit',          // keine Cookies mitsenden
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout?.(CONFIG.fetchTimeout),
    });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new Error(_t('Zeitüberschreitung – Server antwortet nicht.'));
    }
    throw err;
  }
  if (res.status === 400) return null; // API meldet "nicht gefunden" mit 400
  if (!res.ok) throw new Error(_t('Server antwortet mit Fehler {0}.', res.status));
  return res.json();
}

export async function nameFromSetCode(code, lang) {
  // Datenbank führt Codes auf Englisch: LOB-DE005 → LOB-EN005 (alte Karten: LOB-005)
  const nums = [code.num, code.alt].filter(Boolean);
  const candidates = [...new Set(nums.flatMap((num) => [`${code.set}-EN${num}`, `${code.set}-${num}`, `${code.set}-E${num}`]))];
  for (const setcode of candidates) {
    const info = await apiGet('cardsetsinfo.php', { setcode });
    if (!info?.id) continue;
    if (!API_LANG[lang]) return info.name;
    const localized = await apiGet('cardinfo.php', { id: info.id, language: API_LANG[lang] });
    return localized?.data?.[0]?.name ?? info.name;
  }
  return '';
}

// Kartennummer → Kartenname (die Datenbank nutzt die Kartennummer als ID)
async function nameFromPasscode(passcodes, lang) {
  for (const id of passcodes.slice(0, 3)) {
    if (API_LANG[lang]) {
      const localized = await apiGet('cardinfo.php', { id, language: API_LANG[lang] });
      if (localized?.data?.[0]?.name) return localized.data[0].name;
    }
    const english = await apiGet('cardinfo.php', { id });
    if (english?.data?.[0]?.name) return english.data[0].name;
  }
  return '';
}
