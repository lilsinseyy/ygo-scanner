// Zentrierung messen: Karte im Foto finden, geradeziehen und den Bildrahmen vermessen.
// Reine Bildgeometrie, die Bedienung liegt in grading.js.

import { clamp, ctx2d, pixelSize } from './core.js';

/* Bildanalyse: Graustufen, Kanten entlang vieler Abtastlinien, Geraden-Fit */

/** @typedef {{ g: Float32Array, w: number, h: number }} Gray */

/** @param {Picture} source @param {number} maxSide @returns {Gray} */
export function grayOf(source, maxSide) {
  const { w: sw, h: sh } = pixelSize(source);
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(40, Math.round(sw * scale));
  const h = Math.max(40, Math.round(sh * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = ctx2d(c, { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return { g, w, h };
}

// Erste deutliche Helligkeitsstufe von außen nach innen (mit Subpixel-Genauigkeit).
// horizontal: läuft in x entlang Zeile `fixed`, sonst in y entlang Spalte `fixed`.
/** @param {Gray} G @param {number} fixed @param {boolean} horizontal @param {number} from @param {number} to */
function scanEdge(G, fixed, horizontal, from, to) {
  const len = horizontal ? G.w : G.h;
  const across = horizontal ? G.h : G.w;
  if (fixed < 1 || fixed > across - 2) return null;
  /** @param {number} i */
  const at = (i) => {
    let sum = 0;
    for (let d = -1; d <= 1; d++) sum += horizontal ? G.g[(fixed + d) * G.w + i] : G.g[i * G.w + fixed + d];
    return sum / 3;
  };
  const step = from <= to ? 1 : -1;
  /** @type {number[][]} */
  const grads = [];
  let max = 0;
  for (let i = Math.round(from); step > 0 ? i <= to : i >= to; i += step) {
    if (i < 2 || i > len - 3) continue;
    const v = Math.abs(at(i + 2) - at(i - 2));
    grads.push([i, v]);
    if (v > max) max = v;
  }
  if (max < 14 || grads.length < 3) return null;
  let k = grads.findIndex(([, v]) => v >= max * 0.5);
  while (k + 1 < grads.length && grads[k + 1][1] >= grads[k][1]) k++;
  const [pos, y0] = grads[k];
  const yPrev = grads[k - 1]?.[1];
  const yNext = grads[k + 1]?.[1];
  if (yPrev == null || yNext == null) return pos;
  const denom = yPrev - 2 * y0 + yNext;
  const off = denom ? clamp((yPrev - yNext) / (2 * denom), -0.5, 0.5) : 0;
  return pos + step * off;
}

// Gerade s = a·t + b durch Punkte [t, s], Ausreißer werden verworfen
/** @param {(number | null)[][]} points */
export function fitLine(points) {
  /** @param {number[][]} pts */
  const fit = (pts) => {
    const n = pts.length;
    const mt = pts.reduce((s, p) => s + p[0], 0) / n;
    const ms = pts.reduce((s, p) => s + p[1], 0) / n;
    let num = 0;
    let den = 0;
    pts.forEach(([t, v]) => { num += (t - mt) * (v - ms); den += (t - mt) ** 2; });
    const a = den ? num / den : 0;
    return { a, b: ms - a * mt };
  };
  let pts = /** @type {number[][]} */ (points.filter((p) => p[1] != null));
  if (pts.length < 6) return null;
  let line = fit(pts);
  for (let round = 0; round < 2; round++) {
    const res = pts.map(([t, v]) => Math.abs(v - (line.a * t + line.b)));
    const med = median(res);
    const keep = pts.filter((_, i) => res[i] <= Math.max(2.5 * med, 1.5));
    if (keep.length < 6) break;
    pts = keep;
    line = fit(pts);
  }
  return line;
}

/** @param {number[]} values */
export function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** @param {number[]} values @param {number} p */
export function percentile(values, p) {
  const v = [...values].sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.max(0, Math.round((p / 100) * (v.length - 1))))] : 0;
}

/** @param {number} from @param {number} to @param {number} n */
const range = (from, to, n) => Array.from({ length: n }, (_, i) => Math.round(from + ((to - from) * i) / (n - 1)));

/* 1. Karte finden: vier Kanten als Geraden → vier Ecken (Schrägaufnahmen inklusive) */

/** @param {Picture} img @returns {Point[] | null} */
export function detectQuad(img) {
  const G = grayOf(img, 1000);
  const { w, h } = G;
  const rows = range(h * 0.15, h * 0.85, 28);
  const cols = range(w * 0.15, w * 0.85, 28);
  const L = fitLine(rows.map((y) => [y, scanEdge(G, y, true, 1, w * 0.3)]));
  const R = fitLine(rows.map((y) => [y, scanEdge(G, y, true, w - 2, w * 0.7)]));
  const T = fitLine(cols.map((x) => [x, scanEdge(G, x, false, 1, h * 0.3)]));
  const B = fitLine(cols.map((x) => [x, scanEdge(G, x, false, h - 2, h * 0.7)]));
  if (!L || !R || !T || !B) return null;
  // Schnittpunkt der senkrechten Kante x = a·y + b mit der waagrechten y = c·x + d
  /** @param {{ a: number, b: number }} V @param {{ a: number, b: number }} H */
  const meet = (V, H) => {
    const x = (V.a * H.b + V.b) / (1 - V.a * H.a);
    return [x, H.a * x + H.b];
  };
  const quad = [meet(L, T), meet(R, T), meet(R, B), meet(L, B)];
  /** @param {Point} p @param {Point} q */
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const width = (dist(quad[0], quad[1]) + dist(quad[3], quad[2])) / 2;
  const height = (dist(quad[0], quad[3]) + dist(quad[1], quad[2])) / 2;
  const aspect = width / height;
  const inside = quad.every(([x, y]) => x > -0.02 * w && x < 1.02 * w && y > -0.02 * h && y < 1.02 * h);
  if (!inside || aspect < 0.6 || aspect > 0.78 || width * height < 0.2 * w * h) return null;
  return quad.map(([x, y]) => [x / w, y / h]);
}

/* 2. Geradeziehen: Ecken → exaktes Rechteck im Kartenformat (59 × 86 mm) */

export const WARP = { W: 1000, H: 1458, M: 40 };

/** @param {Point[]} from @param {Point[]} to */
export function solveHomography(from, to) {
  /** @type {number[][]} */
  const A = [];
  from.forEach(([u, v], i) => {
    const [x, y] = to[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c || !A[c][c]) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  const hm = A.map((row, i) => row[8] / row[i]);
  return [...hm, 1];
}

/** @param {Picture} img @param {Point[]} quad */
export function warpCard(img, quad) {
  return warpQuad(img, quad, WARP.W, WARP.H, WARP.M);
}

// Viereck (normierte Ecken: oben links, oben rechts, unten rechts, unten links) → Rechteck W×H mit Rand M
/** @param {Picture} img @param {Point[]} quad @param {number} W @param {number} H */
export function warpQuad(img, quad, W, H, M = 0) {
  const { w: sw, h: sh } = pixelSize(img);
  const src = document.createElement('canvas');
  src.width = sw;
  src.height = sh;
  const sctx = ctx2d(src, { willReadFrequently: true });
  sctx.drawImage(img, 0, 0);
  const sdata = sctx.getImageData(0, 0, sw, sh).data;

  const CW = W + 2 * M;
  const CH = H + 2 * M;
  const hm = solveHomography([[0, 0], [W, 0], [W, H], [0, H]], quad.map(([x, y]) => [x * sw, y * sh]));
  const out = document.createElement('canvas');
  out.width = CW;
  out.height = CH;
  const octx = ctx2d(out, { willReadFrequently: true });
  const odata = octx.createImageData(CW, CH);
  const o = odata.data;
  for (let y = 0; y < CH; y++) {
    const v = y - M;
    for (let x = 0; x < CW; x++) {
      const u = x - M;
      const z = hm[6] * u + hm[7] * v + 1;
      const fx = (hm[0] * u + hm[1] * v + hm[2]) / z;
      const fy = (hm[3] * u + hm[4] * v + hm[5]) / z;
      const i = (y * CW + x) * 4;
      if (fx < 0 || fy < 0 || fx >= sw - 1 || fy >= sh - 1) {
        o[i] = o[i + 1] = o[i + 2] = 12;
        o[i + 3] = 255;
        continue;
      }
      const x0 = fx | 0;
      const y0 = fy | 0;
      const dx = fx - x0;
      const dy = fy - y0;
      const p = (y0 * sw + x0) * 4;
      const q = p + sw * 4;
      for (let k = 0; k < 3; k++) {
        const top = sdata[p + k] * (1 - dx) + sdata[p + 4 + k] * dx;
        const bottom = sdata[q + k] * (1 - dx) + sdata[q + 4 + k] * dx;
        o[i + k] = top * (1 - dy) + bottom * dy;
      }
      o[i + 3] = 255;
    }
  }
  octx.putImageData(odata, 0, 0);
  return out;
}

/* 3. Bildrahmen an vielen Stellen messen (auf dem geradegezogenen Bild) */

/** @param {HTMLCanvasElement} canvas */
export function measureFrame(canvas) {
  const G = grayOf(canvas, Math.max(canvas.width, canvas.height));
  const { W, H, M } = WARP;
  const CW = canvas.width;
  const CH = canvas.height;
  const oL = M;
  const oR = M + W;
  const oT = M;
  const oB = M + H;
  const rows = range(oT + H * 0.12, oB - H * 0.12, 30);
  const cols = range(oL + W * 0.12, oR - W * 0.12, 30);
  const near = 0.006;
  const far = 0.14; // auch stark verschobene Drucke (bis 14 % Rand) werden erfasst
  // Messpunkt nur, wenn beide Kanten gefunden wurden: [Position, erste Kante, zweite Kante]
  /** @param {number} pos @param {number | null} a @param {number | null} b */
  const pair = (pos, a, b) => (a != null && b != null ? [[pos, a, b]] : []);
  const lr = rows.flatMap((y) => pair(y, scanEdge(G, y, true, oL + W * near, oL + W * far), scanEdge(G, y, true, oR - W * near, oR - W * far)));
  const tb = cols.flatMap((x) => pair(x, scanEdge(G, x, false, oT + H * near, oT + H * far), scanEdge(G, x, false, oB - H * near, oB - H * far)));
  if (lr.length < 8 || tb.length < 8) return null;

  const iL = median(lr.map((p) => p[1]));
  const iR = median(lr.map((p) => p[2]));
  const iT = median(tb.map((p) => p[1]));
  const iB = median(tb.map((p) => p[2]));
  // Abweichung jedes Messpunkts vom Mittelwert – bleibt erhalten, wenn du eine Linie verschiebst
  const offsets = {
    lr: lr.map(([, l, r]) => [(l - iL) / CW, (r - iR) / CW]),
    tb: tb.map(([, t, b]) => [(t - iT) / CH, (b - iB) / CH]),
  };
  // Verdrehter Druck: Bildrahmen steht schief zur Kartenkante
  const slopeV = ((fitLine(lr.map((p) => [p[0], p[1]]))?.a ?? 0) + (fitLine(lr.map((p) => [p[0], p[2]]))?.a ?? 0)) / 2;
  const slopeH = ((fitLine(tb.map((p) => [p[0], p[1]]))?.a ?? 0) + (fitLine(tb.map((p) => [p[0], p[2]]))?.a ?? 0)) / 2;
  const tilt = (Math.atan((slopeV - slopeH) / 2) * 180) / Math.PI;

  return {
    lines: { oL: oL / CW, oR: oR / CW, oT: oT / CH, oB: oB / CH, iL: iL / CW, iR: iR / CW, iT: iT / CH, iB: iB / CH },
    offsets,
    points: lr.length + tb.length,
    tilt,
  };
}
