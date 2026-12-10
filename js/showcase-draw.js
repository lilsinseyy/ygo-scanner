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
  if (settings.layout === 'hero') return; // Ständer kommen nach den Karten (sie stehen davor)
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
 * @param {Ctx} g @param {string} id @param {number} x @param {number} y @param {number} w @param {number} h
 * @returns {{ stroke: string | CanvasGradient, width: number, glow?: string } | null}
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
  return null;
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
  }
  if (settings.layout === 'podium') {
    drawPlaceMedal(g, index, x + w / 2, y - 46);
  }
  if (settings.prices && entry.price) {
    const label = priceText(entry.price, entry.priceKind);
    g.font = `700 ${Math.round(Math.max(24, w / 9))}px system-ui, sans-serif`;
    const tw = g.measureText(label).width + 28;
    const th = Math.max(38, w / 6.5);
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
  if (settings.layout === 'hero') slots.slice(0, cards.length).forEach(([x, y, w]) => drawStand(g, x, y + w * CARD_RATIO, w));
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
