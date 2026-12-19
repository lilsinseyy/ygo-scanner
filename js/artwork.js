/* Bilderkennung über einen Fingerabdruck des Kartenbilds.
   WICHTIG: muss exakt tools/fingerprint.py entsprechen (gleiche FP-Version). */

import { clamp, CONFIG, ctx2d, loadOnce } from './core.js';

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
/** @param {ArrayLike<number>} values @param {number} w @param {number} h @param {number} channels @param {number} size */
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

/** @typedef {NonNullable<ReturnType<typeof artFingerprint>>} Fingerprint */

// Muss genau wie tools/build_index.py rechnen, sonst passen Scan und Datenbank nicht zusammen
/** @param {HTMLCanvasElement} source */
function artFingerprint(source, zone = { left: 0, top: 0, width: 1, height: 1 }) {
  const pixels = artPixels(source, zone);
  if (!pixels) return null;
  const { data, cw, ch } = pixels;
  const rgb = new Float64Array(cw * ch * 3);
  const gray = new Float64Array(cw * ch);
  for (let i = 0, p = 0; p < cw * ch; i += 4, p++) {
    rgb[p * 3] = data[i];
    rgb[p * 3 + 1] = data[i + 1];
    rgb[p * 3 + 2] = data[i + 2];
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return { phash: perceptualHash(gray, cw, ch), color: colorGrid(rgb, cw, ch) };
}

// Ausschnitt ohne Rand; große Ausschnitte vorher verkleinert (spart ~90 % Rechenzeit, Ergebnis praktisch gleich)
/** @param {HTMLCanvasElement} source @param {{ left: number, top: number, width: number, height: number }} zone */
function artPixels(source, zone) {
  const zw = Math.round(source.width * zone.width);
  const zh = Math.round(source.height * zone.height);
  const dx = Math.floor(zw * FP.inset);
  const dy = Math.floor(zh * FP.inset);
  const w = zw - 2 * dx;
  const h = zh - 2 * dy;
  if (w < FP.grid || h < FP.grid) return null;
  const s = Math.min(1, FP.maxSide / Math.max(w, h));
  const cw = Math.max(FP.grid, Math.round(w * s));
  const ch = Math.max(FP.grid, Math.round(h * s));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = ctx2d(c, { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, Math.round(source.width * zone.left) + dx, Math.round(source.height * zone.top) + dy, w, h, 0, 0, cw, ch);
  return { data: ctx.getImageData(0, 0, cw, ch).data, cw, ch };
}

// pHash: DCT-II der 32×32-Verkleinerung, 10×10 niedrigste Frequenzen gegen Median
/** @param {Float64Array} gray @param {number} cw @param {number} ch */
function perceptualHash(gray, cw, ch) {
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
  return phash;
}

// Farbraster 4×4, je Kanal normalisiert (unabhängig von Helligkeit/Kontrast)
/** @param {Float64Array} rgb @param {number} cw @param {number} ch */
function colorGrid(rgb, cw, ch) {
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
  return color;
}

/** @param {number} n */
const popcount = (n) => {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

/** @param {string} text */
function base64Bytes(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Lädt die Bild-Datenbank einmal (danach vom Service Worker gecacht)
const fetchCardIndex = loadOnce(async () => {
  const res = await fetch(CONFIG.cardIndexUrl, { credentials: 'omit' });
  if (!res.ok) return null;
  const json = await res.json();
  if (json.fpVersion !== FP.version) return null;
  const phashBytes = base64Bytes(json.phash);
  return {
    count: json.count,
    imgs: json.imgs, // Bild-ID je Artwork (alternative Artworks haben eigene)
    ids: json.ids, // Karten-ID je Artwork
    names: json.names,
    frames: json.frames, // Kartenarten (normal, xyz, spell …) – für das Sortieren der Sammlung (card-meta.js)
    meta: json.meta, // je Karten-ID [Nummer der Kartenart, Stufe/Rang/Link-Wert]
    generated: json.generated,
    phash: new Uint32Array(phashBytes.buffer, phashBytes.byteOffset, phashBytes.length / 4),
    color: base64Bytes(json.color),
  };
});

export const loadCardIndex = () => fetchCardIndex().catch((err) => {
  console.warn('Bild-Datenbank nicht verfügbar', err);
  return null;
});

// Sucht die ähnlichsten Kartenbilder für mehrere (versetzte) Fingerabdrücke.
// Ergebnis: [{ id, imageId, name, distance }] – id = Karte, imageId = getroffenes Artwork, kleiner = ähnlicher
/** @param {Fingerprint[]} fps @param {NonNullable<Awaited<ReturnType<typeof fetchCardIndex>>>} index */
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
    return { id: index.ids[i], imageId: index.imgs[i], distance: d / FP_BITS + (colorDiff / 192) * MATCH.colorWeight };
  }).sort((x, y) => x.distance - y.distance);

  // Pro Karte nur das beste Artwork
  const seen = new Set();
  return results.filter((r) => !seen.has(r.id) && seen.add(r.id))
    .slice(0, MATCH.maxCandidates)
    .map((r) => ({ ...r, name: index.names[String(r.id)] ?? '' }));
}

/** @typedef {Awaited<ReturnType<typeof recognizeArtwork>>} ArtResult */

// Bilderkennung für einen Scan: { status, best?, candidates }
/** @param {HTMLCanvasElement} canvas */
export async function recognizeArtwork(canvas) {
  const index = await loadCardIndex();
  if (!index) return { status: 'unavailable', candidates: [] };
  /** @type {Fingerprint[]} */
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
