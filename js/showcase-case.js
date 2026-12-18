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
 * @typedef {{ kind: 'grain' | 'veins' | 'dots' | 'weave' | 'brushed' | 'stripes' | 'scales', color: string }} Texture
 * @typedef {{ stops: string[], edge: string, shine: string, texture?: Texture }} Material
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
    /** @param {number} count @param {string} color @param {number} maxR @param {number} [seed]  andere Verteilung (für mehrere Farben) */
    dots(count, color, maxR, seed = 0) {
      g.fillStyle = color;
      for (let i = seed; i < count + seed; i++) {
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
    ...lineBrush(g),
    ...tileBrush(g),
  };
}

/** Linienmuster für die Wand: Streifen, Ringe, Gitter, Wellen
 * @param {Ctx} g */
function lineBrush(g) {
  return {
    /** Streifen schräg über die Wand @param {number} angle  Grad @param {number} width @param {number} gap @param {string} color */
    stripes(angle, width, gap, color) {
      g.save();
      g.translate(SC_W / 2, SC_H / 2);
      g.rotate((angle * Math.PI) / 180);
      g.fillStyle = color;
      for (let x = -SC_H; x < SC_H; x += width + gap) g.fillRect(x, -SC_H, width, SC_H * 2);
      g.restore();
    },
    /** Ringe um einen Punkt @param {number} x @param {number} y @param {number} step @param {string} color @param {number} width */
    rings(x, y, step, color, width) {
      g.strokeStyle = color;
      g.lineWidth = width;
      for (let r = step; r < 1800; r += step) {
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.stroke();
      }
    },
    /** Gitterlinien @param {number} size @param {string} color @param {number} width */
    grid(size, color, width) {
      g.fillStyle = color;
      for (let x = 0; x < SC_W; x += size) g.fillRect(x, 0, width, SC_H);
      for (let y = 0; y < SC_H; y += size) g.fillRect(0, y, SC_W, width);
    },
    /** Wellenlinien @param {number} step  Abstand der Linien @param {number} amp @param {string} color @param {number} width */
    waves(step, amp, color, width) {
      g.strokeStyle = color;
      g.lineWidth = width;
      for (let y = 0; y < SC_H + step; y += step) {
        g.beginPath();
        for (let x = 0; x <= SC_W; x += 20) g.lineTo(x, y + Math.sin(x / 60) * amp);
        g.stroke();
      }
    },
  };
}

/** Flächenmuster für die Wand: Strahlen, Schachbrett, Mauerwerk
 * @param {Ctx} g */
function tileBrush(g) {
  return {
    /** Strahlen aus einem Punkt @param {number} x @param {number} y @param {number} count @param {string} color */
    rays(x, y, count, color) {
      g.fillStyle = color;
      for (let i = 0; i < count; i++) {
        const a0 = (i / count) * Math.PI * 2;
        const a1 = a0 + Math.PI / count;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a0) * 2000, y + Math.sin(a0) * 2000);
        g.lineTo(x + Math.cos(a1) * 2000, y + Math.sin(a1) * 2000);
        g.closePath();
        g.fill();
      }
    },
    /** Schachbrett @param {number} size @param {string} color */
    checker(size, color) {
      g.fillStyle = color;
      for (let y = 0, row = 0; y < SC_H; y += size, row++) {
        for (let x = (row % 2) * size; x < SC_W; x += size * 2) g.fillRect(x, y, size, size);
      }
    },
    /** Mauerwerk: Fugen, jede zweite Reihe versetzt @param {number} w @param {number} h @param {string} color */
    bricks(w, h, color) {
      g.fillStyle = color;
      for (let y = 0, row = 0; y < SC_H; y += h, row++) {
        g.fillRect(0, y, SC_W, 4);
        for (let x = (row % 2) * (w / 2); x < SC_W; x += w) g.fillRect(x, y, 4, h);
      }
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
  navy: (b) => {
    b.fill([[0, '#0f1a3a'], [1, '#050a1e']]);
    b.glow(540, 500, 700, 'rgba(80,120,255,0.15)');
  },
  felt: (b) => {
    b.fill([[0, '#1f6a34'], [1, '#0a3018']]);
    b.dots(400, 'rgba(0,0,0,0.12)', 1.5);
  },
  burgundy: (b) => {
    b.fill([[0, '#4a0a1a'], [1, '#1e0308']]);
    b.stripes(90, 2, 38, 'rgba(255,200,150,0.06)');
  },
  pinstripe: (b) => {
    b.fill([[0, '#1a1a22'], [1, '#0a0a10']]);
    b.stripes(90, 2, 22, 'rgba(255,255,255,0.12)');
  },
  sunset: (b) => {
    b.fill([[0, '#2a1a5a'], [0.45, '#b8326a'], [0.75, '#ff7a59'], [1, '#ffd36b']]);
    b.glow(540, 1150, 420, 'rgba(255,240,180,0.6)');
  },
  aurora: (b) => {
    b.fill([[0, '#06142a'], [1, '#0b2a3a']]);
    b.glow(300, 300, 500, 'rgba(60,242,176,0.35)');
    b.glow(800, 500, 500, 'rgba(138,91,255,0.3)');
    b.dots(150, 'rgba(255,255,255,0.7)', 1.6);
  },
  ocean: (b) => {
    b.fill([[0, '#0a4a7a'], [1, '#021a30']]);
    b.waves(36, 10, 'rgba(160,220,255,0.18)', 3);
  },
  desert: (b) => {
    b.fill([[0, '#f6d59a'], [1, '#b8783a']]);
    b.waves(60, 18, 'rgba(120,70,20,0.18)', 8);
  },
  forest: (b) => {
    b.fill([[0, '#123a17'], [1, '#06200c']]);
    b.stripes(90, 18, 90, 'rgba(0,0,0,0.25)');
    b.glow(540, 200, 600, 'rgba(180,255,150,0.15)');
  },
  storm: (b, g) => {
    b.fill([[0, '#1b2236'], [1, '#090c16']]);
    b.glow(250, 200, 400, 'rgba(150,160,190,0.3)');
    b.stripes(100, 1, 14, 'rgba(180,200,230,0.08)');
    fillPolygon(g, [[820, 60], [700, 420], [790, 420], [690, 760], [900, 330], [800, 330], [880, 60]], 'rgba(230,240,255,0.85)');
  },
  volcano: (b) => {
    b.fill([[0, '#1a0604'], [0.7, '#3a0a05'], [1, '#ff6a1a']]);
    b.glow(540, 1350, 700, 'rgba(255,120,40,0.5)');
    b.dots(80, 'rgba(255,180,80,0.6)', 3);
  },
  snowfall: (b) => {
    b.fill([[0, '#2a4a6a'], [1, '#0f2238']]);
    b.dots(300, 'rgba(255,255,255,0.85)', 3.5);
  },
  galaxy: (b) => {
    b.fill([[0, '#070214'], [1, '#120830']]);
    b.glow(540, 600, 380, 'rgba(255,200,255,0.5)');
    b.glow(540, 600, 180, 'rgba(255,255,255,0.5)');
    b.dots(300, 'rgba(255,255,255,0.85)', 2);
  },
  sunburst: (b) => {
    b.fill([[0, '#8a5a14'], [1, '#3a2606']]);
    b.rays(540, 620, 24, 'rgba(255,230,150,0.12)');
  },
  checker: (b) => {
    b.fill([[0, '#2a2620'], [1, '#141210']]);
    b.checker(90, 'rgba(240,230,210,0.12)');
  },
  tartan: (b) => {
    b.fill([[0, '#9c1c22'], [1, '#5a0a10']]);
    b.stripes(0, 60, 120, 'rgba(20,60,30,0.45)');
    b.stripes(90, 60, 120, 'rgba(20,60,30,0.45)');
    b.stripes(0, 6, 174, 'rgba(240,200,80,0.45)');
    b.stripes(90, 6, 174, 'rgba(240,200,80,0.45)');
  },
  brick: (b) => {
    b.fill([[0, '#8a3a22'], [1, '#5a2414']]);
    b.bricks(120, 48, 'rgba(40,20,10,0.6)');
  },
  panel: (b) => {
    b.fill([[0, '#5a3518'], [1, '#2a170a']]);
    b.waves(23, 3, 'rgba(30,15,5,0.25)', 1.5);
    b.stripes(90, 4, 176, 'rgba(0,0,0,0.35)');
  },
  marblewall: (b, g) => {
    b.fill([[0, '#f4f4f6'], [1, '#d8d8dc']]);
    g.strokeStyle = 'rgba(90,90,100,0.3)';
    for (let i = 0; i < 9; i++) {
      // Adern quer durch den Stein
      g.lineWidth = 1 + (i % 3);
      g.beginPath();
      g.moveTo((i * 197) % SC_W, 0);
      g.bezierCurveTo(300 + (i * 131) % 500, 400, (i * 89) % SC_W, 900, 200 + (i * 167) % 700, SC_H);
      g.stroke();
    }
  },
  goldleaf: (b) => {
    b.fill([[0, '#f6dc8a'], [0.5, '#c9952f'], [1, '#8a6420']]);
    b.checker(140, 'rgba(255,255,255,0.08)');
    b.dots(60, 'rgba(255,248,220,0.4)', 4);
  },
  neongrid: (b) => {
    b.fill([[0, '#3a0a5a'], [1, '#12021f']]);
    b.grid(60, 'rgba(255,43,214,0.35)', 2);
    b.glow(540, 300, 500, 'rgba(25,230,255,0.2)');
  },
  circuit: (b) => {
    b.fill([[0, '#0f4a26'], [1, '#062a14']]);
    b.grid(80, 'rgba(232,195,106,0.25)', 3);
    b.dots(120, 'rgba(232,195,106,0.7)', 4);
  },
  matrix: (b) => {
    b.fill([[0, '#021a0b'], [1, '#000a04']]);
    b.stripes(90, 3, 25, 'rgba(93,255,138,0.12)');
    b.dots(400, 'rgba(93,255,138,0.6)', 1.5);
  },
  temple: (b) => {
    b.fill([[0, '#3a2a12'], [1, '#1a1206']]);
    b.stripes(90, 70, 110, 'rgba(243,210,122,0.12)');
    b.glow(540, 0, 700, 'rgba(255,230,160,0.3)');
  },
  library: (b, g) => {
    b.fill([[0, '#2a1a0e'], [1, '#120a04']]);
    const colors = ['#5a1e12', '#1e3450', '#5a4818', '#283e1c', '#34122a', '#4a3a26'];
    for (let y = 40, row = 0; y < SC_H; y += 170, row++) {
      // Bücherreihe auf einem Regalbrett
      for (let x = 0, i = row * 3; x < SC_W; i++) {
        const w = 22 + ((i * 37) % 20);
        const h = 110 + ((i * 53) % 34);
        g.fillStyle = colors[i % colors.length];
        g.fillRect(x, y + 140 - h, w - 3, h);
        x += w;
      }
      g.fillStyle = '#1a1006';
      g.fillRect(0, y + 140, SC_W, 14);
    }
    b.glow(540, 500, 700, 'rgba(255,210,120,0.15)');
  },
  museum: (b) => {
    b.fill([[0, '#3a3a40'], [1, '#22222a']]);
    b.glow(540, 150, 600, 'rgba(255,240,210,0.35)');
  },
  gallery: (b) => {
    b.fill([[0, '#f6f4ee'], [1, '#dedad0']]);
    b.glow(540, 150, 600, 'rgba(255,255,255,0.6)');
  },
  confetti: (b) => {
    b.fill([[0, '#1e1e3a'], [1, '#0e0e1e']]);
    b.dots(90, '#ffd23f', 4);
    b.dots(90, '#3fb8ff', 4, 1000);
    b.dots(90, '#ff5fa2', 4, 2000);
    b.dots(90, '#6aff8a', 4, 3000);
  },
  roses: (b) => {
    b.fill([[0, '#4a0a1e'], [1, '#20030c']]);
    b.dots(160, 'rgba(255,90,130,0.35)', 8);
    b.dots(160, 'rgba(255,180,200,0.25)', 4, 700);
  },
  blackhole: (b) => {
    b.fill([[0, '#05030a'], [1, '#0a0614']]);
    b.dots(220, 'rgba(255,255,255,0.75)', 1.8);
    b.glow(540, 620, 420, 'rgba(255,154,64,0.45)');
    b.rings(540, 620, 40, 'rgba(255,160,80,0.08)', 3);
    b.glow(540, 620, 170, 'rgba(0,0,0,1)');
  },
  rainbow: (b) => b.fill([[0, '#c84a4a'], [0.2, '#c8904a'], [0.4, '#c8c04a'], [0.6, '#4ac86a'], [0.8, '#4aa8c8'], [1, '#8a4ac8']]),
  royal: (b) => {
    b.fill([[0, '#3a0a5a'], [1, '#14021f']]);
    b.stripes(90, 30, 90, 'rgba(243,210,122,0.08)');
    b.glow(540, 200, 600, 'rgba(255,220,140,0.2)');
  },
};

/** @param {Ctx} g @param {string} id */
export function paintBackground(g, id) {
  (WALLS[id] ?? WALLS.velvet)(wallBrush(g), g);
}

/** @param {string} id */
export const darkBackground = (id) => !['parchment', 'glacier', 'holo', 'sakura', 'sunset', 'desert', 'marblewall', 'gallery'].includes(id);

/* ---------- Gehäuse ---------- */

// Material des Gehäuses: Verlauf quer übers Holz/Metall + Kanten
/** @type {Record<string, Material>} */
export const CASE_MATERIALS = {
  oak: { stops: ['#4a2c14', '#8a5a2b', '#a8733c', '#6b4220', '#4a2c14'], edge: '#2a170a', shine: 'rgba(255,220,170,0.35)', texture: { kind: 'grain', color: 'rgba(40,20,5,0.35)' } },
  black: { stops: ['#050506', '#26262c', '#3a3a42', '#141418', '#050506'], edge: '#000', shine: 'rgba(255,255,255,0.45)' },
  silver: { stops: ['#6f757d', '#d9dde2', '#f4f6f8', '#9aa0a8', '#6f757d'], edge: '#3c4046', shine: 'rgba(255,255,255,0.8)' },
  gold: { stops: ['#7a5418', '#d9a93f', '#f6dc8a', '#b8862b', '#7a5418'], edge: '#4a320a', shine: 'rgba(255,248,220,0.8)' },
  walnut: { stops: ['#2a170a', '#5a3518', '#7a4a24', '#3e230f', '#2a170a'], edge: '#140a03', shine: 'rgba(255,210,160,0.3)', texture: { kind: 'grain', color: 'rgba(20,10,2,0.45)' } },
  ivory: { stops: ['#c9bfa6', '#efe8d6', '#fffbf0', '#ddd3bb', '#c9bfa6'], edge: '#8a7f66', shine: 'rgba(255,255,255,0.85)' },
  rosegold: { stops: ['#7a3e32', '#d79a85', '#ffe0d2', '#b9705e', '#7a3e32'], edge: '#4a2018', shine: 'rgba(255,236,226,0.85)' },
  platinum: { stops: ['#7c8594', '#dfe5ee', '#ffffff', '#aeb7c4', '#7c8594'], edge: '#4a515c', shine: 'rgba(255,255,255,0.9)' },
  cherry: { stops: ['#4a1a10', '#8a3a22', '#a8523a', '#6b2a18', '#4a1a10'], edge: '#2a0e08', shine: 'rgba(255,200,170,0.35)', texture: { kind: 'grain', color: 'rgba(40,10,5,0.35)' } },
  maple: { stops: ['#a8865a', '#d8b88a', '#ecd2a6', '#c2a06e', '#a8865a'], edge: '#6a5030', shine: 'rgba(255,245,220,0.5)', texture: { kind: 'grain', color: 'rgba(120,80,40,0.25)' } },
  ebony: { stops: ['#0a0806', '#2a2018', '#3a2e22', '#1a140e', '#0a0806'], edge: '#000', shine: 'rgba(255,230,200,0.3)', texture: { kind: 'grain', color: 'rgba(0,0,0,0.45)' } },
  mahogany: { stops: ['#3a0e08', '#6a2414', '#8a3420', '#4a1a0e', '#3a0e08'], edge: '#1e0604', shine: 'rgba(255,190,150,0.35)', texture: { kind: 'grain', color: 'rgba(20,4,2,0.4)' } },
  birch: { stops: ['#cfc2a0', '#ece2c8', '#f8f2e0', '#ddd0b0', '#cfc2a0'], edge: '#8a7a58', shine: 'rgba(255,255,255,0.7)', texture: { kind: 'grain', color: 'rgba(90,70,40,0.25)' } },
  driftwood: { stops: ['#6a6660', '#a8a298', '#c4bdb0', '#8a847a', '#6a6660'], edge: '#3a3632', shine: 'rgba(255,255,255,0.4)', texture: { kind: 'grain', color: 'rgba(40,36,30,0.35)' } },
  bamboo: { stops: ['#8a7a3a', '#c8b46a', '#e0d08a', '#a8964e', '#8a7a3a'], edge: '#5a4e20', shine: 'rgba(255,250,210,0.5)', texture: { kind: 'stripes', color: 'rgba(90,70,20,0.45)' } },
  bronze: { stops: ['#4a2a0e', '#a8682a', '#d89a5a', '#8a521e', '#4a2a0e'], edge: '#2a1606', shine: 'rgba(255,220,180,0.6)' },
  copper: { stops: ['#5a2410', '#c2602e', '#f0a070', '#9a4a20', '#5a2410'], edge: '#2e1006', shine: 'rgba(255,215,190,0.7)', texture: { kind: 'dots', color: 'rgba(255,230,210,0.25)' } },
  brass: { stops: ['#6a5010', '#c9a23a', '#f0d47a', '#a8842a', '#6a5010'], edge: '#3a2c06', shine: 'rgba(255,248,200,0.7)', texture: { kind: 'dots', color: 'rgba(60,40,0,0.3)' } },
  steel: { stops: ['#5a6068', '#a8aeb6', '#c8ced6', '#80868e', '#5a6068'], edge: '#2a2e34', shine: 'rgba(255,255,255,0.6)', texture: { kind: 'brushed', color: 'rgba(255,255,255,0.14)' } },
  titanium: { stops: ['#4a5260', '#8a96a8', '#b8c4d4', '#6a7688', '#4a5260'], edge: '#262c36', shine: 'rgba(220,235,255,0.7)', texture: { kind: 'brushed', color: 'rgba(0,0,0,0.12)' } },
  gunmetal: { stops: ['#1a1c20', '#3a3e46', '#50555e', '#2a2e34', '#1a1c20'], edge: '#08090a', shine: 'rgba(255,255,255,0.35)' },
  chrome: { stops: ['#3a3e44', '#ffffff', '#8a9098', '#f0f4f8', '#3a3e44'], edge: '#1a1c20', shine: 'rgba(255,255,255,0.95)' },
  marble: { stops: ['#d8d8dc', '#f4f4f6', '#ffffff', '#e4e4e8', '#d8d8dc'], edge: '#8a8a90', shine: 'rgba(255,255,255,0.9)', texture: { kind: 'veins', color: 'rgba(90,90,100,0.4)' } },
  nero: { stops: ['#0a0a0c', '#26262c', '#34343a', '#18181c', '#0a0a0c'], edge: '#000', shine: 'rgba(255,255,255,0.4)', texture: { kind: 'veins', color: 'rgba(240,220,170,0.45)' } },
  granite: { stops: ['#4a4a4e', '#7a7a80', '#8e8e94', '#5e5e64', '#4a4a4e'], edge: '#222226', shine: 'rgba(255,255,255,0.35)', texture: { kind: 'dots', color: 'rgba(20,20,24,0.55)' } },
  malachite: { stops: ['#0a3a24', '#1f7a4a', '#3aa86a', '#155a36', '#0a3a24'], edge: '#04200f', shine: 'rgba(200,255,220,0.45)', texture: { kind: 'veins', color: 'rgba(0,30,15,0.5)' } },
  lapis: { stops: ['#0b1f6a', '#1e3aa8', '#2f52c8', '#14308a', '#0b1f6a'], edge: '#060f3a', shine: 'rgba(200,215,255,0.5)', texture: { kind: 'dots', color: 'rgba(243,210,122,0.6)' } },
  jade: { stops: ['#2f8a5a', '#6ac896', '#9fe0bc', '#4aa876', '#2f8a5a'], edge: '#14462c', shine: 'rgba(230,255,240,0.6)', texture: { kind: 'veins', color: 'rgba(20,80,50,0.35)' } },
  obsidian: { stops: ['#050507', '#1e1a2a', '#3a2f55', '#14121c', '#050507'], edge: '#000', shine: 'rgba(190,150,255,0.5)' },
  carbon: { stops: ['#141416', '#2a2a2e', '#3a3a40', '#1e1e22', '#141416'], edge: '#000', shine: 'rgba(255,255,255,0.4)', texture: { kind: 'weave', color: 'rgba(255,255,255,0.07)' } },
  redlacquer: { stops: ['#5a0410', '#a8122a', '#d8304a', '#8a0a20', '#5a0410'], edge: '#2a0208', shine: 'rgba(255,220,225,0.8)' },
  cobalt: { stops: ['#06205a', '#1a4ac8', '#3a7af0', '#1236a0', '#06205a'], edge: '#020f2e', shine: 'rgba(220,235,255,0.8)' },
  emeraldlacquer: { stops: ['#04301a', '#0e7a44', '#22a860', '#0a5a32', '#04301a'], edge: '#021a0e', shine: 'rgba(220,255,235,0.8)' },
  pearl: { stops: ['#e8e0f0', '#fff8ff', '#e0f0ff', '#f8e8f0', '#e8e0f0'], edge: '#a89ab8', shine: 'rgba(255,255,255,0.95)', texture: { kind: 'veins', color: 'rgba(200,170,230,0.3)' } },
  ice: { stops: ['#9fc8e8', '#e8f6ff', '#ffffff', '#c0e0f4', '#9fc8e8'], edge: '#5a8aaa', shine: 'rgba(255,255,255,0.95)', texture: { kind: 'veins', color: 'rgba(255,255,255,0.55)' } },
  dragon: { stops: ['#2a0503', '#7a1a08', '#a8300e', '#5a1205', '#2a0503'], edge: '#140201', shine: 'rgba(255,190,120,0.5)', texture: { kind: 'scales', color: 'rgba(255,150,60,0.35)' } },
  pharaoh: { stops: ['#7a5418', '#d9a93f', '#f6dc8a', '#b8862b', '#7a5418'], edge: '#4a320a', shine: 'rgba(255,248,220,0.8)', texture: { kind: 'stripes', color: 'rgba(27,58,156,0.85)' } },
  neon: { stops: ['#12021f', '#2a0640', '#3a0a5a', '#1a0430', '#12021f'], edge: '#ff2bd6', shine: 'rgba(25,230,255,0.9)' },
  rainbow: { stops: ['#ff5a5a', '#ffd45a', '#5aff8a', '#5ad4ff', '#b45aff'], edge: '#3a2a4a', shine: 'rgba(255,255,255,0.8)' },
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

// Oberfläche des Rahmens; Positionen fest verteilt, damit das Bild bei jedem Zeichnen gleich aussieht
/** @type {Record<Texture['kind'], (g: Ctx, x: number, y: number, w: number, h: number) => void>} */
const TEXTURES = {
  grain(g, x, y, w, h) { // Holzmaserung
    g.lineWidth = 1.5;
    for (let i = 0; i < 46; i++) {
      const gy = y + (i * 23.7) % h;
      g.beginPath();
      g.moveTo(x, gy);
      for (let gx = x; gx <= x + w; gx += 40) g.lineTo(gx, gy + Math.sin((gx + i * 37) / 70) * 3);
      g.stroke();
    }
  },
  veins(g, x, y, w, h) { // Adern im Stein
    for (let i = 0; i < 16; i++) {
      const sx = x + (i * 197) % w;
      g.lineWidth = 1 + (i % 3);
      g.beginPath();
      g.moveTo(sx, y);
      g.bezierCurveTo(sx + 120 - (i * 53) % 240, y + h * 0.3, sx - 140 + (i * 71) % 280, y + h * 0.7, sx + 60 - (i * 29) % 120, y + h);
      g.stroke();
    }
  },
  dots(g, x, y, w, h) { // Hammerschlag, Sprenkel
    for (let i = 0; i < 900; i++) {
      g.beginPath();
      g.arc(x + (i * 7919) % w, y + (i * 104729) % h, 0.8 + ((i * 31) % 10) / 6, 0, Math.PI * 2);
      g.fill();
    }
  },
  weave(g, x, y, w, h) { // Kohlefasergewebe
    for (let gy = y, row = 0; gy < y + h; gy += 8, row++) {
      for (let gx = x + (row % 2) * 8; gx < x + w; gx += 16) g.fillRect(gx, gy, 8, 8);
    }
  },
  brushed(g, x, y, w, h) { // gebürstetes Metall
    g.lineWidth = 1;
    for (let gy = y, i = 0; gy < y + h; gy += 3, i++) {
      if (i % 3 === 1) continue;
      g.beginPath();
      g.moveTo(x, gy);
      g.lineTo(x + w, gy);
      g.stroke();
    }
  },
  stripes(g, x, y, w, h) { // eingelegte Streifen
    for (let gx = x + 10; gx < x + w; gx += 28) g.fillRect(gx, y, 6, h);
  },
  scales(g, x, y, w, h) { // Schuppen
    g.lineWidth = 2;
    for (let gy = y, row = 0; gy < y + h + 14; gy += 14, row++) {
      for (let gx = x + (row % 2) * 12; gx < x + w + 24; gx += 24) {
        g.beginPath();
        g.arc(gx, gy, 12, 0, Math.PI);
        g.stroke();
      }
    }
  },
};

/** @param {Ctx} g @param {Texture} texture */
function drawTexture(g, texture) {
  const { x, y, w, h } = SC_CASE;
  g.strokeStyle = texture.color;
  g.fillStyle = texture.color;
  TEXTURES[texture.kind](g, x, y, w, h);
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
  if (material.texture) drawTexture(g, material.texture);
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
