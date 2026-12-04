// Fotoprüfung: Schärfe, Helligkeit und Spiegelungen eines Scans

import { _t } from './i18n.js';
import { CONFIG, ctx2d, els, setStatus } from './core.js';

/** @param {HTMLCanvasElement} source */
export function analyzeImage(source) {
  // Für die Analyse auf max. 400 px verkleinern (schnell genug fürs Handy)
  const scale = Math.min(1, 400 / Math.max(source.width, source.height));
  const w = Math.max(3, Math.round(source.width * scale));
  const h = Math.max(3, Math.round(source.height * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = ctx2d(tmp, { willReadFrequently: true });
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

/** @param {ReturnType<typeof analyzeImage>} m */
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

/** @param {ReturnType<typeof evaluate>} result @param {(string | Node | null | undefined | false)[]} [extraLines] */
export function showResult(result, extraLines = []) {
  els.scoreCircle.textContent = String(result.score);
  els.scoreCircle.dataset.level = result.level;
  setStatus(
    result.status,
    ...result.findings,
    ...extraLines,
    _t('Hinweis: Eine Fotoanalyse ersetzt keine echte Prüfung (Lupe, Lichttest, Hologramm, Rückseite).'),
  );
}
