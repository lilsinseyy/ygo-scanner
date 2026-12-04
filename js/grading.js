/* =========================================================
   YGO Scanner – js/grading.js
   Grading-Check: misst die Zentrierung (Rand links/rechts, oben/unten)
   und vergleicht mit den PSA-Stufen; dazu Ecken-Lupe und Zustandsfragen.
   Ergebnis ist eine Einschätzung, keine offizielle Note.
   ========================================================= */

import { _t, LOCALE } from './i18n.js';
import { el, els, session } from './core.js';
import { withIcon } from './icons.js';
import { clamp, loadImage } from './camera.js';
import { getCollection, sameCard, saveCollection, WISHLIST } from './collection.js';
import { showToast } from './ui.js';

// PSA-Zentrierung: größerer Rand in % (Vorderseite / Rückseite) → höchstmögliche Note
const PSA_FRONT = [[55, 10], [60, 9], [65, 8], [70, 7], [80, 6], [85, 5], [90, 4]];
const PSA_BACK = [[75, 10], [90, 9]];
const CONDITION_CAP = { none: 10, light: 8, clear: 6 }; // grobe Richtwerte je Zustandsfrage
const LINES = ['oL', 'oR', 'oT', 'oB', 'iL', 'iR', 'iT', 'iB'];

export const grading = {
  side: 'front',
  sides: { front: null, back: null }, // { src, lines: { oL: 0.03, … } }
  condition: { corners: 'none', edges: 'none', surface: 'none' },
};

export function sanitizeGrading(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const pct = (v) => (Number.isFinite(v) && v >= 50 && v <= 100 ? Math.round(v) : null);
  const ceiling = Number.isInteger(raw.ceiling) && raw.ceiling >= 1 && raw.ceiling <= 10 ? raw.ceiling : null;
  if (!ceiling) return null;
  return {
    lr: pct(raw.lr), tb: pct(raw.tb), backLr: pct(raw.backLr), backTb: pct(raw.backTb),
    ceiling, date: typeof raw.date === 'string' ? raw.date.slice(0, 30) : null,
  };
}

const gradeFor = (worst, table, fallback) => (table.find(([limit]) => worst <= limit)?.[1] ?? fallback);

/* Bildanalyse: Graustufen, Kanten entlang vieler Abtastlinien, Geraden-Fit */

export function grayOf(source, maxSide) {
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(40, Math.round(sw * scale));
  const h = Math.max(40, Math.round(sh * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return { g, w, h };
}

// Erste deutliche Helligkeitsstufe von außen nach innen (mit Subpixel-Genauigkeit).
// horizontal: läuft in x entlang Zeile `fixed`, sonst in y entlang Spalte `fixed`.
function scanEdge(G, fixed, horizontal, from, to) {
  const len = horizontal ? G.w : G.h;
  const across = horizontal ? G.h : G.w;
  if (fixed < 1 || fixed > across - 2) return null;
  const at = (i) => {
    let sum = 0;
    for (let d = -1; d <= 1; d++) sum += horizontal ? G.g[(fixed + d) * G.w + i] : G.g[i * G.w + fixed + d];
    return sum / 3;
  };
  const step = from <= to ? 1 : -1;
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
function fitLine(points) {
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
  let pts = points.filter((p) => p[1] != null);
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

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function percentile(values, p) {
  const v = [...values].sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.max(0, Math.round((p / 100) * (v.length - 1))))] : 0;
}

const range = (from, to, n) => Array.from({ length: n }, (_, i) => Math.round(from + ((to - from) * i) / (n - 1)));

/* 1. Karte finden: vier Kanten als Geraden → vier Ecken (Schrägaufnahmen inklusive) */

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
  const meet = (V, H) => {
    const x = (V.a * H.b + V.b) / (1 - V.a * H.a);
    return [x, H.a * x + H.b];
  };
  const quad = [meet(L, T), meet(R, T), meet(R, B), meet(L, B)];
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const width = (dist(quad[0], quad[1]) + dist(quad[3], quad[2])) / 2;
  const height = (dist(quad[0], quad[3]) + dist(quad[1], quad[2])) / 2;
  const aspect = width / height;
  const inside = quad.every(([x, y]) => x > -0.02 * w && x < 1.02 * w && y > -0.02 * h && y < 1.02 * h);
  if (!inside || aspect < 0.6 || aspect > 0.78 || width * height < 0.2 * w * h) return null;
  return quad.map(([x, y]) => [x / w, y / h]);
}

/* 2. Geradeziehen: Ecken → exaktes Rechteck im Kartenformat (59 × 86 mm) */

const WARP = { W: 1000, H: 1458, M: 40 };

function solveHomography(from, to) {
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

function warpCard(img, quad) {
  return warpQuad(img, quad, WARP.W, WARP.H, WARP.M);
}

// Viereck (normierte Ecken: oben links, oben rechts, unten rechts, unten links) → Rechteck W×H mit Rand M
export function warpQuad(img, quad, W, H, M = 0) {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  const src = document.createElement('canvas');
  src.width = sw;
  src.height = sh;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(img, 0, 0);
  const sdata = sctx.getImageData(0, 0, sw, sh).data;

  const CW = W + 2 * M;
  const CH = H + 2 * M;
  const hm = solveHomography([[0, 0], [W, 0], [W, H], [0, H]], quad.map(([x, y]) => [x * sw, y * sh]));
  const out = document.createElement('canvas');
  out.width = CW;
  out.height = CH;
  const octx = out.getContext('2d', { willReadFrequently: true });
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

function measureFrame(canvas) {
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
  const lr = rows.map((y) => [y, scanEdge(G, y, true, oL + W * near, oL + W * far), scanEdge(G, y, true, oR - W * near, oR - W * far)])
    .filter(([, l, r]) => l != null && r != null);
  const tb = cols.map((x) => [x, scanEdge(G, x, false, oT + H * near, oT + H * far), scanEdge(G, x, false, oB - H * near, oB - H * far)])
    .filter(([, t, b]) => t != null && b != null);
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


/* Messung */

function measure(state) {
  const { lines } = state;
  const left = lines.iL - lines.oL;
  const right = lines.oR - lines.iR;
  const top = lines.iT - lines.oT;
  const bottom = lines.oB - lines.iB;
  const ratio = (a, b) => (a + b > 0 ? Math.round((100 * Math.max(a, b)) / (a + b)) : 50);
  const result = { lr: ratio(left, right), tb: ratio(top, bottom), leftBigger: left > right, topBigger: top > bottom };

  // Spanne über alle Messpunkte (10.–90. Perzentil), Anteil der jeweils größeren Seite
  if (state.offsets) {
    const share = (pairs, a0, a1, b0, b1) => pairs.map(([da, db]) => {
      const a = a1 + da - a0;
      const b = b0 - (b1 + db);
      const pct = (100 * a) / (a + b);
      return Math.max(pct, 100 - pct);
    });
    const lrShares = share(state.offsets.lr, lines.oL, lines.iL, lines.oR, lines.iR);
    const tbShares = share(state.offsets.tb, lines.oT, lines.iT, lines.oB, lines.iB);
    result.lrSpread = [Math.round(percentile(lrShares, 10)), Math.round(percentile(lrShares, 90))];
    result.tbSpread = [Math.round(percentile(tbShares, 10)), Math.round(percentile(tbShares, 90))];
  }
  return result;
}

function gradingResult() {
  const fs = grading.sides.front;
  const bs = grading.sides.back;
  const front = fs?.lines && measure(fs);
  const back = bs?.lines && measure(bs);
  const caps = [];
  if (front) caps.push({ label: _t('Zentrierung vorne'), grade: gradeFor(Math.max(front.lr, front.tb), PSA_FRONT, 3) });
  if (back) caps.push({ label: _t('Zentrierung hinten'), grade: gradeFor(Math.max(back.lr, back.tb), PSA_BACK, 7) });
  const names = { corners: _t('Ecken'), edges: _t('Kanten'), surface: _t('Oberfläche') };
  Object.entries(grading.condition).forEach(([key, value]) => {
    if (value !== 'none') caps.push({ label: names[key], grade: CONDITION_CAP[value] });
  });
  const ceiling = caps.length ? Math.min(...caps.map((c) => c.grade)) : null;
  return { front, back, caps, ceiling };
}

/* Anzeige */

const LINE_NAMES = {
  oL: _t('Kartenkante links'), oR: _t('Kartenkante rechts'), oT: _t('Kartenkante oben'), oB: _t('Kartenkante unten'),
  iL: _t('Bildrahmen links'), iR: _t('Bildrahmen rechts'), iT: _t('Bildrahmen oben'), iB: _t('Bildrahmen unten'),
};
const isVertical = (key) => key.endsWith('L') || key.endsWith('R');
let activeLine = null;

const currentState = () => grading.sides[grading.side];

function setStageLines() {
  const state = currentState();
  const cornerMode = state?.mode === 'corners';
  els.gradingStage.classList.toggle('corner-mode', Boolean(cornerMode));
  if (!state) return;
  if (cornerMode) {
    const pts = state.quad.map(([x, y]) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`).join(' ');
    els.gradingQuad.setAttribute('points', pts);
    els.gradingStage.querySelectorAll('[data-corner]').forEach((handle) => {
      const [x, y] = state.quad[Number(handle.dataset.corner)];
      handle.style.left = `${(x * 100).toFixed(2)}%`;
      handle.style.top = `${(y * 100).toFixed(2)}%`;
    });
    return;
  }
  LINES.forEach((key) => {
    const line = els.gradingStage.querySelector(`[data-line="${key}"]`);
    const value = `${(state.lines[key] * 100).toFixed(3)}%`;
    if (isVertical(key)) line.style.left = value;
    else line.style.top = value;
    line.classList.toggle('active', key === activeLine);
  });
}

function renderGrading() {
  const state = currentState();
  els.gradingStage.hidden = !state;
  els.gradingTools.hidden = !state;
  els.gradingHelp.hidden = !state;
  if (state) {
    const src = state.mode === 'corners' ? state.orig : state.warpedSrc;
    if (els.gradingImg.getAttribute('src') !== src) els.gradingImg.src = src;
    setStageLines();
    els.gradingWarp.textContent = state.mode === 'corners' ? _t('✓ Geradeziehen') : _t('Ecken korrigieren');
    els.gradingNudge.hidden = state.mode === 'corners' || !activeLine;
    if (activeLine) els.gradingNudgeLabel.textContent = LINE_NAMES[activeLine];
    els.gradingHelp.textContent = state.mode === 'corners'
      ? _t('Ziehe die vier Punkte genau auf die Kartenecken – beim Ziehen erscheint eine Lupe. Dann „Geradeziehen“.')
      : _t('Karte geradegezogen. Gold = Kartenkante, Türkis = Bildrahmen{0}. Tippe eine Linie an, um sie mit ‹ › pixelgenau zu verschieben.', state.points ? _t(' (an {0} Stellen gemessen)', state.points) : '');
  }
  renderCorners();

  const r = gradingResult();
  els.gradingResult.replaceChildren();
  const row = (label, m, side, limit) => {
    if (!m) return el('p', _t('{0}: noch nicht gemessen', label), { class: 'hint' });
    const p = el('p');
    p.append(el('strong', `${label}: `), _t('Links/Rechts {0}/{1} · Oben/Unten {2}/{3}', m.lr, 100 - m.lr, m.tb, 100 - m.tb),
      el('small', _t(' (PSA 10 braucht ≤ {0}/{1})', limit, 100 - limit)));
    if (m.lrSpread) {
      const fmt = ([a, b]) => (a === b ? `${a}/${100 - a}` : _t('{0}/{1} bis {2}/{3}', a, 100 - a, b, 100 - b));
      p.append(el('br'), el('small', _t('Spanne: L/R {0} · O/U {1}', fmt(m.lrSpread), fmt(m.tbSpread))));
    }
    const tilt = side?.tilt;
    if (tilt != null && Math.abs(tilt) >= 0.25) {
      p.append(el('br'), withIcon(el('small', _t('Bildrahmen um {0}° verdreht gedruckt – der Rand ist an einem Ende breiter als am anderen.', Math.abs(tilt).toLocaleString(LOCALE, { maximumFractionDigits: 1 })), { class: 'warn-text' }), 'warn'));
    }
    return p;
  };
  els.gradingResult.append(
    row(_t('Vorderseite'), r.front, grading.sides.front, 55),
    row(_t('Rückseite'), r.back, grading.sides.back, 75),
  );

  els.gradingEstimate.replaceChildren();
  if (r.ceiling) {
    els.gradingEstimate.dataset.grade = r.ceiling >= 9 ? 'good' : r.ceiling >= 7 ? 'warn' : 'bad';
    els.gradingEstimate.append(
      el('strong', _t('Einschätzung: höchstens PSA {0}', r.ceiling)),
      el('small', r.caps.map((c) => `${c.label}: max. ${c.grade}`).join(' · ')),
      el('small', r.back ? _t('Grobe Einschätzung – PSA bewertet zusätzlich Druck, Glanz und Details unter Vergrößerung.')
        : _t('Tipp: Miss auch die Rückseite – dort erlaubt PSA für eine 10 bis 75/25.')),
    );
  } else {
    els.gradingEstimate.dataset.grade = 'none';
    els.gradingEstimate.append(el('small', _t('Verwende den letzten Scan oder wähle ein Foto, um zu messen.')));
  }
  els.gradingSave.disabled = !r.ceiling;
}

// Vier Ecken vergrößert – zum Prüfen auf weiße Stellen und Knicke
function renderCorners() {
  els.cornerZoom.replaceChildren();
  const state = currentState();
  const source = state?.warped;
  if (!source || state.mode === 'corners') return;
  const { lines } = state;
  const size = Math.round(source.width * 0.14);
  const corners = [
    ['oben links', lines.oL, lines.oT, 0, 0], ['oben rechts', lines.oR, lines.oT, 1, 0],
    ['unten links', lines.oL, lines.oB, 0, 1], ['unten rechts', lines.oR, lines.oB, 1, 1],
  ];
  corners.forEach(([label, fx, fy, ax, ay]) => {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const x = clamp(fx * source.width - size * (ax ? 0.75 : 0.25), 0, source.width - size);
    const y = clamp(fy * source.height - size * (ay ? 0.75 : 0.25), 0, source.height - size);
    c.getContext('2d').drawImage(source, x, y, size, size, 0, 0, 160, 160);
    const fig = el('figure');
    fig.append(c, el('figcaption', label));
    els.cornerZoom.append(fig);
  });
}

/* Lupe: vergrößerter Ausschnitt mit den Linien, über dem Finger */

let loupeTimer = null;
function showLoupe(nx, ny) {
  const state = currentState();
  if (!state) return;
  const cornerMode = state.mode === 'corners';
  const source = cornerMode ? state.origImg : state.warped;
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const size = els.gradingLoupe.width;
  const region = cornerMode ? Math.max(sw, sh) * 0.04 : 44; // 44 px des geradegezogenen Bilds
  const sx = nx * sw - region / 2;
  const sy = ny * sh - region / 2;
  const ctx = els.gradingLoupe.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, sx, sy, region, region, 0, 0, size, size);
  const k = size / region;
  ctx.lineWidth = 1;
  if (cornerMode) {
    ctx.strokeStyle = '#f3d27a';
    ctx.beginPath();
    ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2); ctx.lineTo(size, size / 2);
    ctx.stroke();
  } else {
    LINES.forEach((key) => {
      const vertical = isVertical(key);
      const pos = vertical ? (state.lines[key] * sw - sx) * k : (state.lines[key] * sh - sy) * k;
      if (pos < 0 || pos > size) return;
      ctx.strokeStyle = key.startsWith('o') ? '#f3d27a' : '#4fd1c5';
      ctx.lineWidth = key === activeLine ? 2 : 1;
      ctx.beginPath();
      if (vertical) { ctx.moveTo(pos, 0); ctx.lineTo(pos, size); } else { ctx.moveTo(0, pos); ctx.lineTo(size, pos); }
      ctx.stroke();
    });
  }
  const rect = els.gradingStage.getBoundingClientRect();
  const px = nx * rect.width;
  const py = ny * rect.height;
  els.gradingLoupe.style.left = `${clamp(px - size / 2, 0, rect.width - size)}px`;
  els.gradingLoupe.style.top = `${py - size - 30 >= 0 ? py - size - 30 : py + 30}px`;
  els.gradingLoupe.hidden = false;
  clearTimeout(loupeTimer);
}

function hideLoupe(delay = 0) {
  clearTimeout(loupeTimer);
  loupeTimer = setTimeout(() => { els.gradingLoupe.hidden = true; }, delay);
}

// Mitte einer Linie (für die Lupe nach ‹ ›)
function lineCenter(key) {
  const { lines } = currentState();
  return isVertical(key) ? [lines[key], (lines.iT + lines.iB) / 2] : [(lines.iL + lines.iR) / 2, lines[key]];
}

function nudgeLine(dir) {
  const state = currentState();
  if (!state || !activeLine) return;
  const px = isVertical(activeLine) ? 1 / state.warped.width : 1 / state.warped.height;
  state.lines[activeLine] = clamp(state.lines[activeLine] + dir * px, 0, 1);
  renderGrading();
  showLoupe(...lineCenter(activeLine));
  hideLoupe(1500);
}

/* Bildquelle → Ecken finden → geradeziehen → messen */

function applyWarp(state) {
  state.warped = warpCard(state.origImg, state.quad);
  state.warpedSrc = state.warped.toDataURL('image/jpeg', 0.92);
  const frame = measureFrame(state.warped);
  const { W, H, M } = WARP;
  const CW = W + 2 * M;
  const CH = H + 2 * M;
  if (frame) Object.assign(state, frame);
  else {
    // Rahmen nicht gefunden: Kartenkante ist trotzdem bekannt, Bildrahmen grob schätzen
    state.lines = { oL: M / CW, oR: (M + W) / CW, oT: M / CH, oB: (M + H) / CH,
      iL: (M + W * 0.03) / CW, iR: (M + W * 0.97) / CW, iT: (M + H * 0.03) / CH, iB: (M + H * 0.97) / CH };
    state.offsets = null;
    state.points = 0;
    state.tilt = null;
    showToast(_t('Bildrahmen nicht sicher erkannt – bitte die türkisen Linien nachziehen.'));
  }
  state.mode = 'lines';
}

function loadGradingImage(src) {
  const side = grading.side;
  const img = new Image();
  img.onload = () => {
    const quad = detectQuad(img);
    const state = { orig: src, origImg: img, quad: quad ?? [[0.06, 0.05], [0.94, 0.05], [0.94, 0.95], [0.06, 0.95]] };
    grading.sides[side] = state;
    activeLine = null;
    if (quad) applyWarp(state);
    else {
      state.mode = 'corners';
      state.lines = null;
      showToast(_t('Karte nicht sicher erkannt – ziehe die vier Punkte auf die Kartenecken.'));
    }
    renderGrading();
  };
  img.onerror = () => showToast(_t('Bild konnte nicht geladen werden.'));
  img.src = src;
}

async function gradingFromFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !file.type.startsWith('image/')) return;
  const img = await loadImage(file);
  const scale = Math.min(1, 3840 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  loadGradingImage(c.toDataURL('image/jpeg', 0.93));
}

function toggleCornerMode() {
  const state = currentState();
  if (!state) return;
  if (state.mode === 'corners') {
    applyWarp(state);
  } else {
    state.mode = 'corners';
    activeLine = null;
  }
  renderGrading();
}

/* Linien und Ecken verschieben (Finger oder Maus) */

function initLineDragging() {
  let dragging = null;
  const pos = (event) => {
    const rect = els.gradingStage.getBoundingClientRect();
    return [clamp((event.clientX - rect.left) / rect.width, 0, 1), clamp((event.clientY - rect.top) / rect.height, 0, 1)];
  };
  els.gradingStage.addEventListener('pointerdown', (event) => {
    const target = event.target.closest('[data-line], [data-corner]');
    if (!target) return;
    dragging = target.dataset.line ?? `c${target.dataset.corner}`;
    if (target.dataset.line) activeLine = target.dataset.line;
    target.setPointerCapture(event.pointerId);
    event.preventDefault();
    setStageLines();
  });
  els.gradingStage.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const state = currentState();
    const [x, y] = pos(event);
    if (dragging.startsWith('c')) {
      state.quad[Number(dragging.slice(1))] = [x, y];
      setStageLines();
      showLoupe(x, y);
      return;
    }
    state.lines[dragging] = isVertical(dragging) ? x : y;
    setStageLines();
    showLoupe(x, y);
  });
  const stop = () => {
    if (!dragging) return;
    dragging = null;
    hideLoupe(400);
    renderGrading();
  };
  els.gradingStage.addEventListener('pointerup', stop);
  els.gradingStage.addEventListener('pointercancel', stop);
}

/* Ergebnis speichern */

function saveGrading() {
  const r = gradingResult();
  if (!r.ceiling) return;
  const result = sanitizeGrading({
    lr: r.front?.lr, tb: r.front?.tb, backLr: r.back?.lr, backTb: r.back?.tb,
    ceiling: r.ceiling, date: new Date().toISOString(),
  });
  session.pendingGrading = result;
  if (session.lastLookup) session.lastLookup.grading = result;

  // Gibt es die Karte schon in der Sammlung? Dann beim zuletzt hinzugefügten Eintrag speichern
  const collection = getCollection();
  const target = session.lastLookup && collection
    .filter((e) => e.collectionId !== WISHLIST && sameCard(e, session.lastLookup))
    .sort((a, b) => b.added.localeCompare(a.added))[0];
  if (target) {
    target.grading = result;
    saveCollection(collection);
    showToast(_t('Grading-Einschätzung bei „{0}“ gespeichert (max. PSA {1}).', target.name, result.ceiling));
    session.pendingGrading = null;
  } else {
    showToast(session.lastLookup
      ? _t('Wird gespeichert, sobald du die Karte zur Sammlung hinzufügst.')
      : _t('Gemerkt – scanne oder suche die Karte, um sie mit dem Ergebnis hinzuzufügen.'));
  }
}

/* Umschalten Echtheit / Grading und Vorder-/Rückseite */

function showCheckView(view) {
  const isGrading = view === 'grading';
  els.viewAuth.setAttribute('aria-pressed', String(!isGrading));
  els.viewGrading.setAttribute('aria-pressed', String(isGrading));
  els.authSection.hidden = isGrading;
  els.gradingSection.hidden = !isGrading;
  if (isGrading && !grading.sides.front && session.lastScanFull) loadGradingImage(session.lastScanFull);
  renderGrading();
}

export function initGrading() {
  els.viewAuth.addEventListener('click', () => showCheckView('auth'));
  els.viewGrading.addEventListener('click', () => showCheckView('grading'));
  els.gradingSides.addEventListener('click', (event) => {
    const button = event.target.closest('[data-side]');
    if (!button) return;
    grading.side = button.dataset.side;
    els.gradingSides.querySelectorAll('[data-side]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    els.gradingUseScan.hidden = grading.side === 'back';
    renderGrading();
  });
  els.gradingUseScan.addEventListener('click', () => {
    if (session.lastScanFull) loadGradingImage(session.lastScanFull);
    else showToast(_t('Scanne zuerst eine Karte – oder wähle ein Foto.'));
  });
  els.gradingFile.addEventListener('change', gradingFromFile);
  els.gradingWarp.addEventListener('click', toggleCornerMode);
  els.gradingNudge.addEventListener('click', (event) => {
    const button = event.target.closest('[data-nudge]');
    if (button) nudgeLine(Number(button.dataset.nudge));
  });
  els.gradingConditions.addEventListener('change', (event) => {
    const select = event.target.closest('select[data-cond]');
    if (!select) return;
    grading.condition[select.dataset.cond] = select.value;
    renderGrading();
  });
  els.gradingSave.addEventListener('click', saveGrading);
  initLineDragging();
  renderGrading();
}
