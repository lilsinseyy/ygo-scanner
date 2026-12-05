// Texterkennung mit Tesseract: Bildbereiche vorbereiten (glänzende Foil-Schrift lesbarer machen)
// und in mehreren Varianten lesen

import { clamp, CONFIG, ctx2d, loadOnce, loadScript } from './core.js';

export const getWorker = loadOnce(async () => {
  if (!window.Tesseract) await loadScript(CONFIG.tesseractUrl);
  return window.Tesseract.createWorker(CONFIG.ocrLanguages);
});

/** @param {ArrayLike<number> & Iterable<number>} values */
function otsuThreshold(values) {
  const hist = new Array(256).fill(0);
  for (const v of values) hist[v]++;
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
/** @param {ArrayLike<number>} values @param {number} w @param {number} h @param {number} radius */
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

/** @typedef {{ w: number, h: number, lum: Uint8ClampedArray, blue: Uint8ClampedArray, lineHeight: number }} Prepared */

// Schneidet einen Bereich aus, bringt die Schrift auf eine gut lesbare Höhe und erzeugt
// die in zone.variants gewünschten Varianten: gray, adaptive, binary, inverted, blue
/** @param {HTMLCanvasElement} source @param {OcrZone} zone */
function ocrVariants(source, zone) {
  /** @type {Map<number, Prepared>} je Schrifthöhe nur einmal ausschneiden */
  const cache = new Map();
  /** @param {number} lineHeight */
  const prepare = (lineHeight) => {
    const prepared = cache.get(lineHeight) ?? cutOut(source, zone, lineHeight);
    cache.set(lineHeight, prepared);
    return prepared;
  };
  // Varianten erst bei Bedarf erzeugen (spart Zeit, wenn früh ein gutes Ergebnis kommt)
  return zone.variants.map(([kind, lineHeight]) => () => {
    const prepared = prepare(lineHeight);
    return toCanvas(prepared, VARIANTS[kind](prepared));
  });
}

// Bereich ausschneiden und so skalieren, dass die Schrift lineHeight Pixel hoch ist
/** @param {HTMLCanvasElement} source @param {OcrZone} zone @param {number} lineHeight @returns {Prepared} */
function cutOut(source, zone, lineHeight) {
  const sw = Math.max(1, Math.round(source.width * zone.width));
  const sh = Math.max(1, Math.round(source.height * zone.height));
  const linePx = source.height * zone.line; // erwartete Schrifthöhe im Original
  let scale = clamp(lineHeight / linePx, 0.5, 4);
  scale = Math.min(scale, Math.sqrt(2_500_000 / (sw * sh))); // Speicher schonen
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const base = document.createElement('canvas');
  base.width = w;
  base.height = h;
  const ctx = ctx2d(base, { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, Math.round(source.width * zone.left), Math.round(source.height * zone.top), sw, sh, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const lum = new Uint8ClampedArray(w * h);
  const blue = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    lum[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    blue[p] = data[i + 2];
  }
  return { w, h, lum, blue, lineHeight };
}

// Kontrast strecken: 2. bis 98. Perzentil auf 0–255
/** @param {Uint8ClampedArray} values */
function stretch(values) {
  const hist = new Uint32Array(256);
  values.forEach((v) => hist[v]++);
  /** @param {number} q */
  const pick = (q) => {
    let acc = 0;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= values.length * q) return i; }
    return 255;
  };
  const lo = pick(0.02);
  const range = Math.max(1, pick(0.98) - lo);
  return values.map((v) => ((v - lo) * 255) / range);
}

/** @param {Uint8ClampedArray} values */
function binarize(values) {
  const t = otsuThreshold(values);
  return values.map((v) => (v > t ? 255 : 0));
}

/** @type {Record<string, (p: Prepared) => ArrayLike<number>>} */
const VARIANTS = {
  gray: (p) => stretch(p.lum),
  adaptive: (p) => adaptiveThreshold(stretch(p.lum), p.w, p.h, Math.max(8, Math.round(p.lineHeight * 0.75))),
  binary: (p) => binarize(stretch(p.lum)),
  inverted: (p) => binarize(stretch(p.lum)).map((v) => 255 - v),
  blue: (p) => binarize(stretch(p.blue)),
};

/** @param {Prepared} size @param {ArrayLike<number>} values  Graustufen */
function toCanvas({ w, h }, values) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = ctx2d(c);
  const img = ctx.createImageData(w, h);
  for (let p = 0, i = 0; p < values.length; p++, i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = values[p];
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** @typedef {{ text: string, confidence: number }} OcrResult */

// Liest einen Bereich in mehreren Aufbereitungen, bis stopWhen mit dem neuesten Ergebnis zufrieden ist
/**
 * @param {TesseractWorker} worker
 * @param {HTMLCanvasElement} source
 * @param {OcrZone} zone
 * @param {(latest: OcrResult) => boolean} [stopWhen]
 */
export async function recognizeAll(worker, source, zone, stopWhen = () => false) {
  await worker.setParameters({
    tessedit_pageseg_mode: zone.psm,
    tessedit_char_whitelist: zone.whitelist ?? '',
  });
  /** @type {OcrResult[]} */
  const results = [];
  try {
    for (const makeVariant of ocrVariants(source, zone)) {
      const { data } = await worker.recognize(makeVariant());
      const result = { text: data.text.trim(), confidence: data.confidence };
      results.push(result);
      if (stopWhen(result)) break;
    }
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: '3', tessedit_char_whitelist: '' });
  }
  return results;
}

// Bereiche auf einer zugeschnittenen Karte (Anteile von Breite/Höhe).
// line = erwartete Schrifthöhe · psm 6 = Textblock, 11 = verstreuter Text
// variants = [Aufbereitung, Ziel-Schrifthöhe in px] – Reihenfolge nach Erfolgsquote in Tests
/**
 * @typedef {{ left: number, top: number, width: number, height: number, line: number, psm: string,
 *   whitelist?: string, variants: [string, number][] }} OcrZone
 */

/** @type {Record<string, OcrZone>} */
export const OCR_ZONES = {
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
