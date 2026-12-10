// Vitrine für die Social-Media-Grafik: Wand, Gehäuse mit räumlicher Tiefe, Glasböden,
// Siegertreppchen, Glasscheibe, Rahmen und Messingschild. Die Karten zeichnet showcase-draw.js.
import { roundRect } from './ui.js';

// Bildgröße der Vitrine (Hochformat für Social Media)
export const SC_W = 1080;
export const SC_H = 1350;

export const SC_CASE = { x: 40, y: 200, w: 1000, h: 1010, border: 34 };

/**
 * @typedef {CanvasRenderingContext2D} Ctx
 * @typedef {{ left: number, top: number, right: number, bottom: number }} Box
 * @typedef {Box & { w: number, h: number }} Section  Querschnitt des Innenraums in einer Tiefe
 * @typedef {{ stops: string[], edge: string, shine: string, grain?: string }} Material
 */

/* ---------- Wand ---------- */

/** Pinsel für die Wand: Verlauf über die ganze Fläche, fest verteilte Punkte, weiches Leuchten
 * @param {Ctx} g */
function wallBrush(g) {
  return {
    /** @param {[number, string][]} stops */
    fill(stops, x0 = 0, y0 = 0, x1 = 0, y1 = SC_H) {
      const grad = g.createLinearGradient(x0, y0, x1, y1);
      stops.forEach(([at, color]) => grad.addColorStop(at, color));
      g.fillStyle = grad;
      g.fillRect(0, 0, SC_W, SC_H);
    },
    /** @param {number} count @param {string} color @param {number} maxR */
    dots(count, color, maxR) {
      g.fillStyle = color;
      for (let i = 0; i < count; i++) {
        // fest verteilte Punkte, damit das Bild bei jedem Zeichnen gleich aussieht
        g.beginPath();
        g.arc((i * 7919) % SC_W, (i * 104729) % SC_H, 0.6 + ((i * 31) % 10) / 10 * maxR, 0, Math.PI * 2);
        g.fill();
      }
    },
    /** @param {number} x @param {number} y @param {number} r @param {string} color */
    glow(x, y, r, color) {
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, SC_W, SC_H);
    },
  };
}

/** @typedef {ReturnType<typeof wallBrush>} WallBrush */

/** @type {Record<string, (b: WallBrush, g: Ctx) => void>} */
const WALLS = {
  velvet: (b) => b.fill([[0, '#2a0f14'], [1, '#0d0507']]),
  parchment: (b) => b.fill([[0, '#f3e6c4'], [1, '#d9c28f']]),
  glacier: (b) => b.fill([[0, '#eef9ff'], [0.6, '#a9d6ee'], [1, '#78b2d4']]),
  night: (b) => {
    b.fill([[0, '#0b1030'], [1, '#1d0f3a']]);
    b.dots(220, 'rgba(255,255,255,0.8)', 2.2);
  },
  holo: (b) => b.fill([[0, '#ff7eb3'], [0.25, '#ffd36e'], [0.5, '#7effc1'], [0.75, '#7ec8ff'], [1, '#c39bff']], 0, 0, SC_W, SC_H),
  dragon: (b) => {
    b.fill([[0, '#2a0503'], [0.5, '#a0300a'], [1, '#2a0503']]);
    b.dots(90, 'rgba(255,190,80,0.55)', 3);
  },
  shadow: (b) => {
    b.fill([[0, '#050507'], [1, '#2b0f3d']]);
    b.dots(60, 'rgba(180,120,255,0.35)', 4);
  },
  millennium: (b, g) => {
    b.fill([[0, '#3a2a12'], [0.5, '#8a6420'], [1, '#2a1d0b']]);
    g.strokeStyle = 'rgba(243,210,122,0.25)';
    g.lineWidth = 3;
    for (let r = 120; r < 900; r += 110) {
      g.beginPath();
      g.arc(SC_W / 2, SC_H / 2, r, 0, Math.PI * 2);
      g.stroke();
    }
  },
  sakura: (b) => {
    b.fill([[0, '#ffe4ee'], [0.6, '#f7b6cc'], [1, '#e48aac']]);
    b.dots(140, 'rgba(255,255,255,0.85)', 5);
    b.dots(70, 'rgba(214,95,142,0.45)', 4);
  },
  abyss: (b, g) => {
    b.fill([[0, '#0f5f82'], [0.45, '#06263f'], [1, '#020c16']]);
    for (let i = 0; i < 5; i++) {
      // Lichtstrahlen von der Oberfläche
      const x = 120 + i * 210;
      fillPolygon(g, [[x, 0], [x + 70, 0], [x + 260, SC_H], [x + 120, SC_H]], 'rgba(150,230,255,0.08)');
    }
    b.dots(70, 'rgba(200,245,255,0.35)', 3);
  },
  emerald: (b) => {
    b.fill([[0, '#0f3a24'], [0.5, '#1f6b45'], [1, '#08200f']]);
    b.dots(120, 'rgba(120,255,180,0.08)', 6);
  },
  cosmos: (b) => {
    b.fill([[0, '#1a0f3a'], [1, '#070418']]);
    b.glow(780, 380, 520, 'rgba(255,90,200,0.35)');
    b.glow(260, 1000, 560, 'rgba(80,140,255,0.4)');
    b.dots(260, 'rgba(255,255,255,0.85)', 2.4);
  },
};

/** @param {Ctx} g @param {string} id */
export function paintBackground(g, id) {
  (WALLS[id] ?? WALLS.velvet)(wallBrush(g), g);
}

/** @param {string} id */
export const darkBackground = (id) => !['parchment', 'glacier', 'holo', 'sakura'].includes(id);

/* ---------- Gehäuse ---------- */

// Material des Gehäuses: Verlauf quer übers Holz/Metall + Kanten
/** @type {Record<string, Material>} */
export const CASE_MATERIALS = {
  oak: { stops: ['#4a2c14', '#8a5a2b', '#a8733c', '#6b4220', '#4a2c14'], edge: '#2a170a', shine: 'rgba(255,220,170,0.35)', grain: 'rgba(40,20,5,0.35)' },
  black: { stops: ['#050506', '#26262c', '#3a3a42', '#141418', '#050506'], edge: '#000', shine: 'rgba(255,255,255,0.45)' },
  silver: { stops: ['#6f757d', '#d9dde2', '#f4f6f8', '#9aa0a8', '#6f757d'], edge: '#3c4046', shine: 'rgba(255,255,255,0.8)' },
  gold: { stops: ['#7a5418', '#d9a93f', '#f6dc8a', '#b8862b', '#7a5418'], edge: '#4a320a', shine: 'rgba(255,248,220,0.8)' },
  walnut: { stops: ['#2a170a', '#5a3518', '#7a4a24', '#3e230f', '#2a170a'], edge: '#140a03', shine: 'rgba(255,210,160,0.3)', grain: 'rgba(20,10,2,0.45)' },
  ivory: { stops: ['#c9bfa6', '#efe8d6', '#fffbf0', '#ddd3bb', '#c9bfa6'], edge: '#8a7f66', shine: 'rgba(255,255,255,0.85)' },
  rosegold: { stops: ['#7a3e32', '#d79a85', '#ffe0d2', '#b9705e', '#7a3e32'], edge: '#4a2018', shine: 'rgba(255,236,226,0.85)' },
  platinum: { stops: ['#7c8594', '#dfe5ee', '#ffffff', '#aeb7c4', '#7c8594'], edge: '#4a515c', shine: 'rgba(255,255,255,0.9)' },
};

export const caseInner = (c = SC_CASE) => ({ left: c.x + c.border, top: c.y + c.border, right: c.x + c.w - c.border, bottom: c.y + c.h - c.border });

/** @param {Ctx} g @param {Material} material @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
function materialFill(g, material, x0, y0, x1, y1) {
  const grad = g.createLinearGradient(x0, y0, x1, y1);
  material.stops.forEach((color, i) => grad.addColorStop(i / (material.stops.length - 1), color));
  return grad;
}

/* Räumliche Tiefe: der Innenraum als Kasten mit Fluchtpunkt etwas über der Mitte.
   caseDepth(inner, t) = Querschnitt in der Tiefe t (0 = Glasscheibe vorn, 1 = Rückwand). */
const CASE_DEPTH = 0.74; // Rückwand im Verhältnis zur Öffnung vorn
export const CARD_DEPTH = 0.45;

/** @param {Box} inner @param {number} t @returns {Section} */
export function caseDepth(inner, t) {
  const vx = (inner.left + inner.right) / 2;
  const vy = inner.top + (inner.bottom - inner.top) * 0.42;
  const k = 1 - (1 - CASE_DEPTH) * t;
  const left = vx + (inner.left - vx) * k;
  const top = vy + (inner.top - vy) * k;
  const right = vx + (inner.right - vx) * k;
  const bottom = vy + (inner.bottom - vy) * k;
  return { left, top, right, bottom, w: right - left, h: bottom - top };
}

/** @param {Ctx} g @param {number[][]} points @param {string | CanvasGradient} style */
function fillPolygon(g, points, style) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = style;
  g.fill();
}

// Innenraum: Rückwand (Hintergrund), Seitenwände und Decke dunkler, Boden im Holz/Metall des Gehäuses
/** @param {Ctx} g @param {Box} inner @param {string} bg @param {Material} material */
export function drawCaseBack(g, inner, bg, material) {
  const front = caseDepth(inner, 0);
  const back = caseDepth(inner, 1);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 50;
  g.shadowOffsetY = 24;
  g.fillStyle = '#000';
  g.fillRect(SC_CASE.x, SC_CASE.y, SC_CASE.w, SC_CASE.h);
  g.restore();
  g.save();
  g.beginPath();
  g.rect(front.left, front.top, front.w, front.h);
  g.clip();
  paintBackground(g, bg);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(back.left, back.top, back.w, back.h);
  /**
   * @param {number[][]} points @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
   * @param {number} near @param {number} far  Abdunklung vorn und hinten
   */
  const wall = (points, x0, y0, x1, y1, near, far) => {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, `rgba(0,0,0,${near})`);
    grad.addColorStop(1, `rgba(0,0,0,${far})`);
    fillPolygon(g, points, grad);
  };
  /** @param {Box} r */
  const tl = (r) => [r.left, r.top];
  /** @param {Box} r */
  const tr = (r) => [r.right, r.top];
  /** @param {Box} r */
  const bl = (r) => [r.left, r.bottom];
  /** @param {Box} r */
  const br = (r) => [r.right, r.bottom];
  wall([tl(front), tl(back), bl(back), bl(front)], front.left, 0, back.left, 0, 0.72, 0.5);
  wall([tr(front), tr(back), br(back), br(front)], front.right, 0, back.right, 0, 0.72, 0.5);
  wall([tl(front), tr(front), tr(back), tl(back)], 0, front.top, 0, back.top, 0.85, 0.6);
  // Boden aus dem Material des Gehäuses
  fillPolygon(g, [bl(front), br(front), br(back), bl(back)], materialFill(g, material, front.left, back.bottom, front.right, front.bottom));
  wall([bl(front), br(front), br(back), bl(back)], 0, back.bottom, 0, front.bottom, 0.55, 0.2);
  // Kanten, an denen die Wände zusammenstoßen
  g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.lineWidth = 2;
  [tl, tr, bl, br].forEach((corner) => {
    const [fx, fy] = corner(front);
    const [bx, by] = corner(back);
    g.beginPath();
    g.moveTo(fx, fy);
    g.lineTo(bx, by);
    g.stroke();
  });
  g.strokeRect(back.left, back.top, back.w, back.h);
  g.restore();
}

/** @param {Ctx} g @param {Box} inner @param {number[]} columns  x-Positionen der Lichtkegel */
export function drawCaseLights(g, inner, columns) {
  const front = caseDepth(inner, 0);
  const back = caseDepth(inner, 1);
  g.save();
  g.beginPath();
  g.rect(front.left, front.top, front.w, front.h);
  g.clip();
  g.globalCompositeOperation = 'screen';
  columns.forEach((x) => {
    const cone = g.createRadialGradient(x, back.top, 10, x, back.top + 160, 520);
    cone.addColorStop(0, 'rgba(255,236,190,0.42)');
    cone.addColorStop(0.5, 'rgba(255,230,180,0.12)');
    cone.addColorStop(1, 'rgba(255,230,180,0)');
    g.fillStyle = cone;
    g.fillRect(front.left, front.top, front.w, front.h);
  });
  g.globalCompositeOperation = 'source-over';
  const led = caseDepth(inner, 0.08);
  const strip = g.createLinearGradient(0, led.top, 0, led.top + 12);
  strip.addColorStop(0, 'rgba(255,250,235,0.95)');
  strip.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = strip;
  g.fillRect(led.left + 20, led.top, led.w - 40, 12);
  g.restore();
}

// Glasboden in Höhe v (0 = oben, 1 = unten). Zwei Schritte: die Fläche vor den Karten zeichnen,
// die vordere Glaskante danach – sie liegt vor den Karten.
/** @param {Ctx} g @param {Box} inner @param {number} v @param {'plane' | 'edge'} pass */
export function drawGlassShelf(g, inner, v, pass) {
  const front = caseDepth(inner, 0.02);
  const back = caseDepth(inner, 0.98);
  const fy = front.top + v * front.h;
  const by = back.top + v * back.h;
  g.save();
  if (pass === 'plane') {
    fillPolygon(g, [[front.left, fy], [front.right, fy], [back.right, by], [back.left, by]], 'rgba(200,235,255,0.16)');
    const shade = g.createLinearGradient(0, Math.max(fy, by) + 4, 0, Math.max(fy, by) + 44);
    shade.addColorStop(0, 'rgba(0,0,0,0.3)');
    shade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = shade;
    g.fillRect(front.left, Math.max(fy, by) + 4, front.w, 40);
  } else {
    g.fillStyle = 'rgba(210,240,255,0.28)';
    g.fillRect(front.left, fy, front.w, 8);
    g.fillStyle = 'rgba(240,252,255,0.8)';
    g.fillRect(front.left, fy, front.w, 2);
  }
  g.restore();
}

/** @param {Ctx} g @param {number} x @param {number} y @param {number} w */
export function drawStand(g, x, y, w) {
  g.save();
  fillPolygon(g, [[x + w * 0.12, y - 10], [x + w * 0.88, y - 10], [x + w * 0.96, y + 8], [x + w * 0.04, y + 8]], 'rgba(210,240,255,0.22)');
  g.fillStyle = 'rgba(240,252,255,0.8)';
  g.fillRect(x + w * 0.04, y + 6, w * 0.92, 3);
  g.restore();
}

// Siegertreppchen als Klötze: Vorderseite, Oberseite nach hinten, sichtbare Seite, Platzziffer
/**
 * @param {Ctx} g @param {Box} inner @param {number} x @param {number} y @param {number} w
 * @param {number} rank @param {Material} material
 */
export function drawPodiumStep(g, inner, x, y, w, rank, material) {
  const mid = caseDepth(inner, CARD_DEPTH);
  const near = caseDepth(inner, 0.28);
  const far = caseDepth(inner, 0.62);
  const u0 = (x - 16 - mid.left) / mid.w;
  const u1 = (x + w + 16 - mid.left) / mid.w;
  const v = (y - mid.top) / mid.h;
  /** @param {Section} r @param {number} u @param {number} vv */
  const at = (r, u, vv) => [r.left + u * r.w, r.top + vv * r.h];
  const [fx0, fy] = at(near, u0, v);
  const [fx1] = at(near, u1, v);
  const fyb = near.bottom;
  const [bx0, by] = at(far, u0, v);
  const [bx1] = at(far, u1, v);
  const [, byb] = at(far, u0, 1);
  g.save();
  // Seitenfläche, die zur Mitte zeigt (links stehende Klötze zeigen ihre rechte Seite), etwas dunkler
  const vx = (inner.left + inner.right) / 2;
  const side = fx1 < vx ? [[fx1, fy], [bx1, by], [bx1, byb], [fx1, fyb]] : fx0 > vx ? [[fx0, fy], [bx0, by], [bx0, byb], [fx0, fyb]] : null;
  if (side) {
    fillPolygon(g, side, materialFill(g, material, side[0][0], fy, side[1][0], fyb));
    fillPolygon(g, side, 'rgba(0,0,0,0.32)');
  }
  // Oberseite heller, Vorderseite im Material
  const top = [[fx0, fy], [fx1, fy], [bx1, by], [bx0, by]];
  fillPolygon(g, top, materialFill(g, material, fx0, by, fx1, fy));
  fillPolygon(g, top, 'rgba(255,255,255,0.18)');
  g.fillStyle = materialFill(g, material, fx0, fy, fx1, fy);
  g.fillRect(fx0, fy, fx1 - fx0, fyb - fy);
  g.fillStyle = material.shine;
  g.fillRect(fx0, fy, fx1 - fx0, 3);
  const h = fyb - fy;
  g.font = `700 ${Math.min(90, h * 0.6)}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillText(String(rank), (fx0 + fx1) / 2, fy + h / 2 + 3);
  g.fillStyle = material.shine;
  g.fillText(String(rank), (fx0 + fx1) / 2, fy + h / 2);
  g.restore();
}

/** @param {Ctx} g @param {Box} inner */
export function drawGlassPane(g, inner) {
  const { left, top, right, bottom } = inner;
  const height = bottom - top;
  g.save();
  g.beginPath();
  g.rect(left, top, right - left, height);
  g.clip();
  g.fillStyle = 'rgba(190,225,255,0.06)';
  g.fillRect(left, top, right - left, height);
  const slant = height * 0.42;
  [[0.08, 0.16, 0.16], [0.27, 0.035, 0.2], [0.62, 0.22, 0.08], [0.88, 0.05, 0.14]].forEach(([at, width, alpha]) => {
    const x0 = left + (right - left) * at;
    const w = (right - left) * width;
    const grad = g.createLinearGradient(x0 - slant, 0, x0 + w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x0 + slant * 0.5, top);
    g.lineTo(x0 + slant * 0.5 + w, top);
    g.lineTo(x0 - slant * 0.5 + w, bottom);
    g.lineTo(x0 - slant * 0.5, bottom);
    g.closePath();
    g.fill();
  });
  const glare = g.createLinearGradient(0, top, 0, top + 160);
  glare.addColorStop(0, 'rgba(255,255,255,0.14)');
  glare.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glare;
  g.fillRect(left, top, right - left, 160);
  // Lichtpunkt oben links, wie eine Lampe im Raum
  const spot = g.createRadialGradient(left + 140, top + 90, 0, left + 140, top + 90, 120);
  spot.addColorStop(0, 'rgba(255,255,255,0.28)');
  spot.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = spot;
  g.fillRect(left, top, 300, 240);
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 2;
  g.strokeRect(left + 1, top + 1, right - left - 2, height - 2);
  g.restore();
}

/** @param {Ctx} g @param {Material} material */
export function drawCaseFrame(g, material) {
  const { x, y, w, h, border } = SC_CASE;
  const inner = caseInner();
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.rect(inner.left, inner.top, inner.right - inner.left, inner.bottom - inner.top);
  g.clip('evenodd');
  g.fillStyle = materialFill(g, material, x, y, x + w * 0.35, y + h);
  g.fillRect(x, y, w, h);
  if (material.grain) {
    g.strokeStyle = material.grain;
    g.lineWidth = 1.5;
    for (let i = 0; i < 46; i++) {
      const gy = y + (i * 23.7) % h;
      g.beginPath();
      g.moveTo(x, gy);
      for (let gx = x; gx <= x + w; gx += 40) g.lineTo(gx, gy + Math.sin((gx + i * 37) / 70) * 3);
      g.stroke();
    }
  }
  g.restore();
  g.save();
  g.lineWidth = 3;
  g.strokeStyle = material.edge;
  g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  g.strokeRect(inner.left - 1.5, inner.top - 1.5, inner.right - inner.left + 3, inner.bottom - inner.top + 3);
  g.strokeStyle = material.shine;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + 4, y + h - 4);
  g.lineTo(x + 4, y + 4);
  g.lineTo(x + w - 4, y + 4);
  g.stroke();
  // Griff und Schlüsselloch rechts
  const hx = x + w - border / 2;
  const hy = y + h / 2;
  const knob = g.createLinearGradient(hx - 7, 0, hx + 7, 0);
  knob.addColorStop(0, '#8a6420');
  knob.addColorStop(0.5, '#fff1b8');
  knob.addColorStop(1, '#8a6420');
  g.fillStyle = knob;
  roundRect(g, hx - 7, hy - 70, 14, 110, 7);
  g.fill();
  g.fillStyle = '#1a1206';
  g.beginPath();
  g.arc(hx, hy + 62, 5, 0, Math.PI * 2);
  g.fill();
  g.fillRect(hx - 2, hy + 62, 4, 12);
  g.restore();
}

/** @param {Ctx} g @param {string} title */
export function drawPlaque(g, title) {
  g.save();
  g.font = '700 64px Georgia, serif';
  const w = Math.min(SC_W - 120, g.measureText(title).width + 110);
  const h = 104;
  const x = (SC_W - w) / 2;
  const y = 58;
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 20;
  g.shadowOffsetY = 8;
  const brass = g.createLinearGradient(x, y, x, y + h);
  brass.addColorStop(0, '#f6dc8a');
  brass.addColorStop(0.45, '#c9952f');
  brass.addColorStop(1, '#8a6420');
  g.fillStyle = brass;
  roundRect(g, x, y, w, h, 14);
  g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = 'rgba(255,248,220,0.7)';
  g.lineWidth = 2;
  roundRect(g, x + 8, y + 8, w - 16, h - 16, 9);
  g.stroke();
  g.fillStyle = '#5a3d0c';
  [[x + 22, y + h / 2], [x + w - 22, y + h / 2]].forEach(([sx, sy]) => {
    g.beginPath();
    g.arc(sx, sy, 6, 0, Math.PI * 2);
    g.fill();
  });
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,248,220,0.6)';
  g.fillText(title, SC_W / 2, y + h / 2 + 3, w - 80);
  g.fillStyle = '#3a2706';
  g.fillText(title, SC_W / 2, y + h / 2, w - 80);
  g.restore();
}
