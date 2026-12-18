import { _t, LOCALE } from './i18n.js';
import { ctx2d, euro, priceText } from './core.js';
import { loadPicture, roundRect } from './ui.js';
import { entryPictureSrc } from './cardimages.js';
import {
  CARD_DEPTH, CASE_MATERIALS, caseDepth, caseInner, darkBackground, drawCaseBack, drawCaseFrame, drawCaseLights,
  drawGlassPane, drawGlassShelf, drawPlaque, drawPodiumStep, drawStand, paintBackground, SC_CASE, SC_H, SC_W,
} from './showcase-case.js';

// Verteilt die Karten in der Vitrine und zeichnet das ganze Bild

const CARD_RATIO = 86 / 59;

/**
 * @typedef {CanvasRenderingContext2D} Ctx
 * @typedef {import('./showcase-case.js').Box} Box
 * @typedef {import('./showcase-case.js').Material} Material
 * @typedef {number[]} Slot  Platz einer Karte: [x, y, Breite]
 * @typedef {ReturnType<typeof import('./showcase.js').showcaseSettings>} Settings
 */

/* ---------- Anordnung ---------- */

// Raster passend zur Kartenzahl: 1–3 in einer Reihe, 4 als 2 × 2, bis 6 als 3 × 2, bis 9 als 3 × 3, sonst 4 Spalten
/** @param {number} count */
function gridShape(count) {
  const cols = count <= 3 ? Math.max(1, count) : count === 4 ? 2 : count <= 9 ? 3 : 4;
  return { cols, rows: Math.ceil(Math.max(1, count) / cols) };
}

/* Weitere Anordnungen, als Form beschrieben:
   – rows: Karten je Reihe auf Glasböden, scale = Größe je Reihe, align: 'left' = links bündig
   – points: frei auf Ständern, je Karte [Mitte x, Mitte y, Breite] in Breiten des Innenraums ab dessen Mitte */
/** @typedef {{ rows: number[], scale?: number[], align?: 'left' }} RowShape */
/** @typedef {{ points: number[][] }} PointShape */
/** @type {Record<string, RowShape | PointShape>} */
export const LAYOUT_SHAPES = {
  single: { rows: [1] },
  duo: { rows: [2] },
  trio: { rows: [3] },
  grid6: { rows: [3, 3] },
  grid8: { rows: [4, 4] },
  grid15: { rows: [5, 5, 5] },
  grid16: { rows: [4, 4, 4, 4] },
  wide5: { rows: [5] },
  wide10: { rows: [5, 5] },
  pyramid: { rows: [1, 2, 3] },
  pyramid10: { rows: [1, 2, 3, 4] },
  invpyramid: { rows: [3, 2, 1] },
  diamond: { rows: [1, 2, 1] },
  diamond9: { rows: [1, 2, 3, 2, 1] },
  hourglass: { rows: [3, 1, 3] },
  startop: { rows: [1, 4], scale: [1.7, 1] },
  starbottom: { rows: [4, 1], scale: [1, 1.7] },
  tower: { rows: [1, 1, 1] },
  columns: { rows: [2, 2, 2] },
  zigzag: { rows: [2, 3, 2] },
  steps: { rows: [1, 2, 3, 4], align: 'left' },
  stage: { rows: [3, 5] },
  duostar: { rows: [2, 3], scale: [1.4, 1] },
  circle: { points: [[0, 0, 0.2], ...[-90, -45, 0, 45, 90, 135, 180, 225].map((a) => [0.36 * Math.cos((a * Math.PI) / 180), 0.46 * Math.sin((a * Math.PI) / 180), 0.13])] },
  arc: { points: [[-0.4, 0.12, 0.15], [-0.2, -0.04, 0.15], [0, -0.1, 0.15], [0.2, -0.04, 0.15], [0.4, 0.12, 0.15]] },
  cross: { points: [[0, -0.33, 0.15], [-0.24, 0, 0.15], [0, 0, 0.15], [0.24, 0, 0.15], [0, 0.33, 0.15]] },
  xshape: { points: [[-0.25, -0.3, 0.15], [0.25, -0.3, 0.15], [0, 0, 0.15], [-0.25, 0.3, 0.15], [0.25, 0.3, 0.15]] },
  diagonal: { points: [[-0.33, -0.3, 0.16], [-0.11, -0.1, 0.16], [0.11, 0.1, 0.16], [0.33, 0.3, 0.16]] },
  hero2: { points: [[0, 0, 0.32], [-0.36, 0.06, 0.17], [0.36, 0.06, 0.17]] },
  hero8: { points: [[0, 0, 0.26], [-0.38, -0.33, 0.13], [-0.38, 0, 0.13], [-0.38, 0.33, 0.13], [0.38, -0.33, 0.13], [0.38, 0, 0.13], [0.38, 0.33, 0.13], [0, -0.5, 0.13], [0, 0.5, 0.13]] },
  scatter: { points: [[-0.32, -0.28, 0.15], [0.02, -0.33, 0.15], [0.34, -0.22, 0.15], [-0.18, 0.02, 0.15], [0.18, 0.06, 0.15], [-0.34, 0.32, 0.15], [0.3, 0.36, 0.15]] },
  vshape: { points: [[-0.4, -0.25, 0.14], [-0.2, 0, 0.14], [0, 0.25, 0.14], [0.2, 0, 0.14], [0.4, -0.25, 0.14]] },
};

/** @param {RowShape | PointShape} shape */
export const shapeCount = (shape) => ('rows' in shape ? shape.rows.reduce((a, b) => a + b, 0) : shape.points.length);

// Freistehend (Ständer statt Glasböden): der Star und alle Punkt-Formen mit voller Kartenzahl
/** @param {string} id @param {number} count */
const onStands = (id, count) => id === 'hero' || (id in LAYOUT_SHAPES && 'points' in LAYOUT_SHAPES[id] && count >= shapeCount(LAYOUT_SHAPES[id]));

/** @param {RowShape} shape @param {number} left @param {number} width @param {number} top @param {number} bottom @param {number} maxWidth */
function rowSlots(shape, left, width, top, bottom, maxWidth) {
  const { rows } = shape;
  const scale = shape.scale ?? rows.map(() => 1);
  const gapX = 36;
  const gapY = rows.length > 3 ? 40 : 54; // unter jeder Reihe liegt ein Glasboden
  const height = bottom - top;
  const base = Math.min(maxWidth / Math.max(...scale), ...rows.map((n, i) => (width - gapX * (n - 1)) / (n * scale[i])),
    (height - gapY * (rows.length - 1)) / (CARD_RATIO * scale.reduce((a, b) => a + b, 0)));
  const heights = scale.map((k) => base * k * CARD_RATIO);
  let y = top + (height - heights.reduce((a, b) => a + b, 0) - gapY * (rows.length - 1)) / 2;
  /** @type {Slot[]} */
  const out = [];
  rows.forEach((n, i) => {
    const w = base * scale[i];
    const rowWidth = n * w + (n - 1) * gapX;
    const x0 = shape.align === 'left' ? left : left + (width - rowWidth) / 2;
    for (let c = 0; c < n; c++) out.push([x0 + c * (w + gapX), y, w]);
    y += heights[i] + gapY;
  });
  return out;
}

// Punkt-Form: auslegen, dann so skalieren und mittig setzen, dass sie den Innenraum füllt
/** @param {PointShape} shape @param {number} left @param {number} width @param {number} top @param {number} bottom @param {number} maxWidth */
function pointSlots(shape, left, width, top, bottom, maxWidth) {
  const raw = shape.points.map(([dx, dy, size]) => [dx * width, dy * width, size * width]);
  const xs = raw.flatMap(([x, , w]) => [x - w / 2, x + w / 2]);
  const ys = raw.flatMap(([, y, w]) => [y - (w * CARD_RATIO) / 2, y + (w * CARD_RATIO) / 2]);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  // 24 px für die Ständer; die größte Karte höchstens maxWidth breit
  const k = Math.min(width / spanX, (bottom - top - 24) / spanY, maxWidth / Math.max(...raw.map(([, , w]) => w)));
  const midX = (Math.max(...xs) + Math.min(...xs)) / 2;
  const midY = (Math.max(...ys) + Math.min(...ys)) / 2;
  const cx = left + width / 2;
  const cy = (top + bottom - 24) / 2;
  return raw.map(([x, y, w]) => [cx + (x - midX) * k - (w * k) / 2, cy + (y - midY) * k - (w * k * CARD_RATIO) / 2, w * k]);
}

// Plätze im Innenraum: [x, y, Breite] im Kartenformat 59 × 86.
// Hat die Sammlung weniger Karten als die Anordnung Plätze, rücken sie zusammen und werden größer.
/** @param {string} id @param {Box} inner @param {number} count @returns {Slot[]} */
function layoutSlots(id, inner, count) {
  const pad = 20;
  const left = inner.left + pad;
  const width = inner.right - inner.left - pad * 2;
  const top = inner.top + 34;
  const bottom = inner.bottom - 30;
  const maxWidth = 330; // eine einzelne Karte soll nicht riesig werden
  /** @param {number} n @param {number} gapX @param {number} gapY */
  const grid = (n, gapX, gapY) => {
    const { cols, rows } = gridShape(n);
    const w = Math.min(maxWidth, (width - gapX * (cols - 1)) / cols, (bottom - top - gapY * (rows - 1)) / rows / CARD_RATIO);
    const h = w * CARD_RATIO;
    const y0 = top + (bottom - top - (rows * h + (rows - 1) * gapY)) / 2;
    /** @type {Slot[]} */
    const out = [];
    for (let r = 0; r < rows; r++) {
      const inRow = Math.min(cols, n - r * cols);
      const x0 = left + (width - (inRow * w + (inRow - 1) * gapX)) / 2;
      for (let c = 0; c < inRow; c++) out.push([x0 + c * (w + gapX), y0 + r * (h + gapY), w]);
    }
    return out;
  };
  const shape = LAYOUT_SHAPES[id];
  if (shape && count >= shapeCount(shape)) {
    return 'rows' in shape ? rowSlots(shape, left, width, top, bottom, maxWidth) : pointSlots(shape, left, width, top, bottom, maxWidth);
  }
  const gaps = gridShape(count).cols === 4 ? [30, 52] : [44, 56];
  if (id === 'hero' && count >= 5) {
    const gap = 30;
    const small = Math.min((width - 4 * gap) / 4, (bottom - top - gap) / 2 / CARD_RATIO);
    const big = small * 2;
    const y = top + (bottom - top - (2 * small * CARD_RATIO + gap)) / 2;
    const x0 = left + (width - (big + 2 * small + 2 * gap)) / 2;
    const right = x0 + small + gap + big + gap;
    return [[x0 + small + gap, y + (2 * small * CARD_RATIO + gap - big * CARD_RATIO) / 2, big],
      [x0, y, small], [x0, y + small * CARD_RATIO + gap, small],
      [right, y, small], [right, y + small * CARD_RATIO + gap, small]];
  }
  if (id === 'podium') {
    const w = Math.min(250, (width - 120) / 3);
    const h = w * CARD_RATIO;
    const base = inner.bottom;
    const gap = (width - 3 * w) / 2;
    // Mitte Platz 1 (am höchsten), links 2, rechts 3
    return [[left + w + gap, base - h - 230, w], [left, base - h - 150, w], [left + 2 * (w + gap), base - h - 90, w]].slice(0, count);
  }
  return grid(count, gaps[0], gaps[1]);
}

/** @param {Ctx} g @param {Settings} settings @param {Slot[]} slots @param {Box} inner @param {Material} material */
function drawFixtures(g, settings, slots, inner, material) {
  if (settings.layout === 'podium') {
    // hintere Klötze zuerst (die Seiten der äußeren Klötze liegen hinter dem mittleren)
    slots.map((slot, i) => ({ slot, i })).sort((a, b) => Math.abs(b.slot[0] + b.slot[2] / 2 - SC_W / 2) - Math.abs(a.slot[0] + a.slot[2] / 2 - SC_W / 2))
      .forEach(({ slot: [x, y, w], i }) => drawPodiumStep(g, inner, x, y + w * CARD_RATIO, w, i + 1, material));
    return;
  }
  if (onStands(settings.layout, slots.length)) return; // Ständer kommen nach den Karten (sie stehen davor)
  shelfLevels(slots, inner).forEach((v) => drawGlassShelf(g, inner, v, 'plane'));
}

// Höhen der Glasböden: unter jeder Kartenreihe (nur bei Rastern)
/** @param {Slot[]} slots @param {Box} inner */
function shelfLevels(slots, inner) {
  const mid = caseDepth(inner, CARD_DEPTH);
  return [...new Set(slots.map(([, y, w]) => Math.round(y + w * CARD_RATIO)))].map((y) => (y - mid.top) / mid.h);
}

/* ---------- Karten ---------- */

// Platzierungsmedaille auf dem Siegertreppchen (1–3): Metallscheibe mit Zahl
const PLACE_METALS = [['#fff3c4', '#d9a93a', '#8a6114'], ['#ffffff', '#c3c8d0', '#6f757e'], ['#ffe0c2', '#c07a43', '#6d3c17']];

/** @param {Ctx} g @param {number} index @param {number} cx @param {number} cy */
function drawPlaceMedal(g, index, cx, cy) {
  const metal = PLACE_METALS[index];
  if (!metal) return;
  const r = 30;
  g.save();
  const fill = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  fill.addColorStop(0, metal[0]);
  fill.addColorStop(0.5, metal[1]);
  fill.addColorStop(1, metal[2]);
  g.save();
  g.shadowColor = 'rgb(0 0 0 / 0.45)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 4;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.restore();
  g.beginPath();
  g.arc(cx, cy, r - 5, 0, Math.PI * 2);
  g.strokeStyle = metal[2];
  g.lineWidth = 2;
  g.stroke();
  g.font = '700 30px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = metal[2];
  g.fillText(String(index + 1), cx, cy + 1);
  g.restore();
}
/**
 * @typedef {{ glow?: string, double?: string, corners?: string, dash?: string }} FrameExtras
 *   glow: Leuchten · double: feine zweite Linie innen · corners: Edelsteine in den Ecken · dash: Steppnaht
 * @typedef {{ stroke: string | CanvasGradient, width: number } & FrameExtras} FrameStyle
 */

// Weitere Rahmen: Verlauf schräg über die Karte, Breite und Extras
/** @type {Record<string, { colors: string[], width: number } & FrameExtras>} */
const FRAME_LOOKS = {
  bronze: { colors: ['#4a2a0e', '#d89a5a', '#a8682a', '#ffe0b8'], width: 9 },
  silver: { colors: ['#6f757d', '#f4f6f8', '#9aa0a8', '#ffffff'], width: 9 },
  rosegold: { colors: ['#7a3e32', '#ffe0d2', '#b9705e', '#ffd0c0'], width: 9 },
  platinum: { colors: ['#7c8594', '#ffffff', '#aeb7c4', '#eef4ff'], width: 11, glow: 'rgba(230,240,255,0.6)' },
  copper: { colors: ['#5a2410', '#f0a070', '#9a4a20', '#ffc8a0'], width: 9, double: '#ffe0c8' },
  emerald: { colors: ['#04301a', '#2fae6a', '#a0f0c8', '#0a5a32'], width: 10 },
  amethyst: { colors: ['#2a0a4a', '#b07aff', '#e0c8ff', '#4a1a7a'], width: 10 },
  topaz: { colors: ['#6a3a05', '#ffc45a', '#ffe6a8', '#8c4f0a'], width: 10 },
  diamond: { colors: ['#c6d8e6', '#ffffff', '#e6f2ff', '#ffffff'], width: 8, glow: 'rgba(255,255,255,0.9)', corners: '#ffffff' },
  onyx: { colors: ['#000000', '#3a3a3a', '#888888', '#111111'], width: 12, double: '#d4af37' },
  jade: { colors: ['#14462c', '#6ac896', '#c8ffe0', '#2f8a5a'], width: 10 },
  amber: { colors: ['#5a3004', '#f0a030', '#ffd890', '#8a4a0a'], width: 10, glow: 'rgba(255,170,50,0.6)' },
  coral: { colors: ['#7a1f30', '#ff7a8a', '#ffd0d6', '#c84a5a'], width: 9 },
  ice: { colors: ['#5a8aaa', '#e8f6ff', '#ffffff', '#a8d4f0'], width: 8, glow: 'rgba(180,230,255,0.8)' },
  fire: { colors: ['#5a0a02', '#ff5a1f', '#ffd36b', '#c2410c'], width: 10, glow: 'rgba(255,110,40,0.75)' },
  thunder: { colors: ['#1b2236', '#ffe14a', '#ffffff', '#3a4a6a'], width: 8, glow: 'rgba(255,240,120,0.7)' },
  neon: { colors: ['#ff2bd6', '#19e6ff', '#ff2bd6', '#19e6ff'], width: 7, glow: 'rgba(255,43,214,0.8)' },
  toxic: { colors: ['#1a3a04', '#9aff3a', '#e8ffb0', '#4a8a10'], width: 8, glow: 'rgba(150,255,60,0.6)' },
  shadow: { colors: ['#000000', '#2a1a3a', '#5a3a7a', '#0a0410'], width: 12, glow: 'rgba(120,60,200,0.7)' },
  royalblue: { colors: ['#0b1f6a', '#3a6cf0', '#9fc0ff', '#0e2b8f'], width: 10, double: '#f3d27a' },
  crimson: { colors: ['#3a0408', '#c81e3a', '#ff8a9a', '#6a0a14'], width: 10, double: '#f3d27a' },
  wood: { colors: ['#3e230f', '#8a5a2b', '#a8733c', '#5a3518'], width: 14 },
  ebony: { colors: ['#0a0806', '#3a2e22', '#5a4a38', '#1a140e'], width: 14, double: '#c9a45c' },
  stitched: { colors: ['#5a3418', '#8a5a2b', '#a8733c', '#5a3418'], width: 12, dash: '#f3e6c8' },
  film: { colors: ['#0a0a0a', '#1a1a1a', '#0a0a0a', '#1a1a1a'], width: 14, dash: '#f6f6f6' },
  pearl: { colors: ['#e8e0f0', '#ffffff', '#e0f0ff', '#f8e8f0'], width: 9, corners: '#f8f0ff' },
  rubygems: { colors: ['#8a6420', '#f3d27a', '#c9952f', '#fff1b8'], width: 10, corners: '#e0244a' },
  sapphiregems: { colors: ['#6f757d', '#f4f6f8', '#9aa0a8', '#ffffff'], width: 10, corners: '#3a6cf0' },
  emeraldgems: { colors: ['#8a6420', '#f3d27a', '#c9952f', '#fff1b8'], width: 10, corners: '#2fae6a' },
  rainbow: { colors: ['#ff5a5a', '#ffd45a', '#5aff8a', '#5ad4ff', '#b45aff'], width: 10, glow: 'rgba(255,255,255,0.5)' },
  eternal: { colors: ['#ff5fd2', '#8a5bff', '#2fb8ff', '#3cf2b0', '#ff5fd2'], width: 12, glow: 'rgba(180,130,255,0.8)', double: '#ffffff', corners: '#ffffff' },
};

/**
 * @param {Ctx} g @param {string} id @param {number} x @param {number} y @param {number} w @param {number} h
 * @returns {FrameStyle | null}
 */
function frameStyle(g, id, x, y, w, h) {
  if (id === 'holo') {
    const grad = g.createLinearGradient(x, y, x + w, y + h);
    ['#ff7eb3', '#ffd36e', '#7effc1', '#7ec8ff', '#c39bff'].forEach((c, i) => grad.addColorStop(i / 4, c));
    return { stroke: grad, width: 10 };
  }
  if (id === 'gold' || id === 'millennium') {
    const grad = g.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#8a6420');
    grad.addColorStop(0.4, '#f3d27a');
    grad.addColorStop(0.7, '#c9952f');
    grad.addColorStop(1, '#fff1b8');
    return { stroke: grad, width: id === 'millennium' ? 14 : 9 };
  }
  if (id === 'crystal') return { stroke: 'rgba(220,245,255,0.9)', width: 8, glow: 'rgba(160,220,255,0.9)' };
  /** @type {Record<string, string[]>} Edelstein: dunkel → Glanz → dunkel */
  const gems = { ruby: ['#5a0414', '#ff4d6d', '#ffb3c1', '#8c0a24'], sapphire: ['#0b1f6a', '#4f86ff', '#9fc0ff', '#0e2b8f'], obsidian: ['#050507', '#3a2f55', '#b68cff', '#14121c'] };
  if (gems[id]) {
    const grad = g.createLinearGradient(x, y, x + w, y + h);
    gems[id].forEach((c, i) => grad.addColorStop(i / 3, c));
    return id === 'obsidian' ? { stroke: grad, width: 10, glow: 'rgba(170,110,255,0.8)' } : { stroke: grad, width: 10 };
  }
  const look = FRAME_LOOKS[id];
  if (!look) return null;
  const { colors, ...rest } = look;
  const grad = g.createLinearGradient(x, y, x + w, y + h);
  colors.forEach((c, i) => grad.addColorStop(i / (colors.length - 1), c));
  return { ...rest, stroke: grad };
}

// Extras eines Rahmens: Steppnaht, feine Innenlinie, Edelsteine in den Ecken
/** @param {Ctx} g @param {FrameStyle} frame @param {number} x @param {number} y @param {number} w @param {number} h */
function drawFrameExtras(g, frame, x, y, w, h) {
  const fw = frame.width;
  g.save();
  if (frame.dash) {
    g.setLineDash([fw * 0.9, fw * 0.7]);
    g.strokeStyle = frame.dash;
    g.lineWidth = Math.max(2, fw / 5);
    roundRect(g, x - fw / 2, y - fw / 2, w + fw, h + fw, w * 0.05);
    g.stroke();
    g.setLineDash([]);
  }
  if (frame.double) {
    g.strokeStyle = frame.double;
    g.lineWidth = 2;
    roundRect(g, x + 3, y + 3, w - 6, h - 6, w * 0.04);
    g.stroke();
  }
  if (frame.corners) {
    const r = Math.max(9, fw * 1.1);
    [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([cx, cy]) => {
      const gem = g.createRadialGradient(cx - r / 3, cy - r / 3, 1, cx, cy, r);
      gem.addColorStop(0, '#ffffff');
      gem.addColorStop(0.35, /** @type {string} */ (frame.corners));
      gem.addColorStop(1, 'rgba(0,0,0,0.55)');
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fillStyle = gem;
      g.fill();
    });
  }
  g.restore();
}

/** @param {Ctx} g @param {CollectionEntry} entry @param {Slot} slot @param {Settings} settings @param {number} index */
async function drawShowcaseCard(g, entry, [x, y, w], settings, index) {
  const h = w * CARD_RATIO;
  const img = await loadPicture(await entryPictureSrc(entry));
  // Schatten auf die Rückwand
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 30;
  g.shadowOffsetX = 8;
  g.shadowOffsetY = 14;
  roundRect(g, x, y, w, h, w * 0.045);
  g.fillStyle = '#1f2335';
  g.fill();
  g.restore();
  g.save();
  roundRect(g, x, y, w, h, w * 0.045);
  g.clip();
  if (img) {
    g.drawImage(img, x, y, w, h);
  } else {
    g.fillStyle = '#f3ead7';
    g.font = `600 ${Math.round(w / 11)}px Georgia, serif`;
    g.textAlign = 'center';
    g.fillText(entry.name.length > 18 ? `${entry.name.slice(0, 17)}…` : entry.name, x + w / 2, y + h / 2);
  }
  g.restore();
  const frame = frameStyle(g, settings.frame, x, y, w, h);
  if (frame) {
    g.save();
    if (frame.glow) {
      g.shadowColor = frame.glow;
      g.shadowBlur = 24;
    }
    g.strokeStyle = frame.stroke;
    g.lineWidth = frame.width;
    roundRect(g, x - frame.width / 2, y - frame.width / 2, w + frame.width, h + frame.width, w * 0.05);
    g.stroke();
    g.restore();
    drawFrameExtras(g, frame, x, y, w, h);
  }
  if (settings.layout === 'podium') {
    drawPlaceMedal(g, index, x + w / 2, y - 46);
  }
  if (settings.prices && entry.price) {
    const label = priceText(entry.price, entry.priceKind);
    // kleine Karten (viele Plätze): Schrift und Polster schrumpfen mit, damit das Schild auf der Karte bleibt
    const size = Math.round(Math.max(Math.min(24, w / 4.5), w / 9));
    g.font = `700 ${size}px system-ui, sans-serif`;
    const tw = g.measureText(label).width + Math.min(28, w / 5);
    const th = Math.max(Math.min(38, size * 1.6), w / 6.5);
    const ty = y + h - th - 10; // unten auf der Karte, damit nichts in die nächste Reihe ragt
    g.fillStyle = 'rgba(0,0,0,0.72)';
    roundRect(g, x + w / 2 - tw / 2, ty, tw, th, th / 2);
    g.fill();
    g.fillStyle = '#fff7e6';
    g.textAlign = 'center';
    g.fillText(label, x + w / 2, ty + th * 0.72);
  }
}

/* ---------- Ganzes Bild ---------- */

/** @param {Settings} settings  Gestaltung der Vitrine @param {CollectionEntry[]} cards  ausgestellte Karten */
export async function renderShowcaseCanvas(settings, cards) {
  const c = document.createElement('canvas');
  c.width = SC_W;
  c.height = SC_H;
  const g = ctx2d(c);
  const material = CASE_MATERIALS[settings.cabinet] ?? CASE_MATERIALS.oak;
  const inner = caseInner();
  // Karten stehen in mittlerer Tiefe: ihre Plätze werden in diesem Querschnitt verteilt
  const slots = layoutSlots(settings.layout, caseDepth(inner, CARD_DEPTH), Math.max(1, cards.length));

  paintBackground(g, settings.bg);
  drawCaseBack(g, inner, settings.bg, material);
  drawCaseLights(g, inner, [...new Set(slots.slice(0, Math.max(1, cards.length)).map(([x, , w]) => Math.round(x + w / 2)))]);
  drawFixtures(g, settings, slots.slice(0, cards.length), inner, material);
  for (let i = 0; i < cards.length; i++) await drawShowcaseCard(g, cards[i], slots[i], settings, i);
  if (onStands(settings.layout, cards.length)) slots.slice(0, cards.length).forEach(([x, y, w]) => drawStand(g, x, y + w * CARD_RATIO, w));
  else if (settings.layout !== 'podium') shelfLevels(slots.slice(0, cards.length), inner).forEach((v) => drawGlassShelf(g, inner, v, 'edge'));
  if (!cards.length) {
    g.fillStyle = 'rgba(255,248,230,0.8)';
    g.font = '500 40px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(_t('Noch keine Karten ausgewählt'), SC_W / 2, (inner.top + inner.bottom) / 2);
  }
  drawGlassPane(g, inner);
  drawCaseFrame(g, material);
  drawPlaque(g, settings.title || _t('Meine Vitrine'));

  const dark = darkBackground(settings.bg);
  const total = cards.reduce((s, e) => s + (Number(e.price) || 0), 0);
  g.textAlign = 'center';
  g.fillStyle = dark ? '#e6d8b8' : '#4a3a1a';
  g.font = '600 34px system-ui, sans-serif';
  if (settings.prices && total) g.fillText(_t('Zusammen {0}', euro.format(total)), SC_W / 2, SC_CASE.y + SC_CASE.h + 62);
  g.font = '500 26px system-ui, sans-serif';
  g.fillText(`YGO Scanner · ${new Date().toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' })}`, SC_W / 2, SC_H - 26);
  return c;
}
