'use strict';

/* =========================================================
   YGO Scanner – js/showcase-draw.js
   Zeichnet das Vitrinen-Bild: Wand (Hintergrund), Messingschild
   mit Titel, Gehäuse mit Rückwand, Licht von oben, Glasböden
   bzw. Podeste, die Karten – und davor eine Glasscheibe mit
   Spiegelungen. Feste Farben sind hier gewollt: es wird ein
   echtes Möbelstück nachgebildet, kein Teil der Oberfläche.
   ========================================================= */

const SC_CASE = { x: 40, y: 200, w: 1000, h: 1010, border: 34 };
const CARD_RATIO = 86 / 59;

/* ---------- Wand ---------- */

function paintBackground(g, id) {
  const fill = (stops, x0 = 0, y0 = 0, x1 = 0, y1 = SC_H) => {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([at, color]) => grad.addColorStop(at, color));
    g.fillStyle = grad;
    g.fillRect(0, 0, SC_W, SC_H);
  };
  const dots = (count, color, maxR) => {
    g.fillStyle = color;
    for (let i = 0; i < count; i++) {
      // fest verteilte Punkte, damit das Bild bei jedem Zeichnen gleich aussieht
      g.beginPath();
      g.arc((i * 7919) % SC_W, (i * 104729) % SC_H, 0.6 + ((i * 31) % 10) / 10 * maxR, 0, Math.PI * 2);
      g.fill();
    }
  };
  switch (id) {
    case 'parchment':
      fill([[0, '#f3e6c4'], [1, '#d9c28f']]);
      break;
    case 'glacier':
      fill([[0, '#eef9ff'], [0.6, '#a9d6ee'], [1, '#78b2d4']]);
      break;
    case 'night':
      fill([[0, '#0b1030'], [1, '#1d0f3a']]);
      dots(220, 'rgba(255,255,255,0.8)', 2.2);
      break;
    case 'holo':
      fill([[0, '#ff7eb3'], [0.25, '#ffd36e'], [0.5, '#7effc1'], [0.75, '#7ec8ff'], [1, '#c39bff']], 0, 0, SC_W, SC_H);
      break;
    case 'dragon':
      fill([[0, '#2a0503'], [0.5, '#a0300a'], [1, '#2a0503']]);
      dots(90, 'rgba(255,190,80,0.55)', 3);
      break;
    case 'shadow':
      fill([[0, '#050507'], [1, '#2b0f3d']]);
      dots(60, 'rgba(180,120,255,0.35)', 4);
      break;
    case 'millennium':
      fill([[0, '#3a2a12'], [0.5, '#8a6420'], [1, '#2a1d0b']]);
      g.strokeStyle = 'rgba(243,210,122,0.25)';
      g.lineWidth = 3;
      for (let r = 120; r < 900; r += 110) {
        g.beginPath();
        g.arc(SC_W / 2, SC_H / 2, r, 0, Math.PI * 2);
        g.stroke();
      }
      break;
    default: // Samt
      fill([[0, '#2a0f14'], [1, '#0d0507']]);
  }
}

const darkBackground = (id) => !['parchment', 'glacier', 'holo'].includes(id);

/* ---------- Gehäuse ---------- */

// Material des Gehäuses: Verlauf quer übers Holz/Metall + Kanten
const CASE_MATERIALS = {
  oak: { stops: ['#4a2c14', '#8a5a2b', '#a8733c', '#6b4220', '#4a2c14'], edge: '#2a170a', shine: 'rgba(255,220,170,0.35)', grain: 'rgba(40,20,5,0.35)' },
  black: { stops: ['#050506', '#26262c', '#3a3a42', '#141418', '#050506'], edge: '#000', shine: 'rgba(255,255,255,0.45)' },
  silver: { stops: ['#6f757d', '#d9dde2', '#f4f6f8', '#9aa0a8', '#6f757d'], edge: '#3c4046', shine: 'rgba(255,255,255,0.8)' },
  gold: { stops: ['#7a5418', '#d9a93f', '#f6dc8a', '#b8862b', '#7a5418'], edge: '#4a320a', shine: 'rgba(255,248,220,0.8)' },
};

const caseInner = (c = SC_CASE) => ({ left: c.x + c.border, top: c.y + c.border, right: c.x + c.w - c.border, bottom: c.y + c.h - c.border });

function materialFill(g, material, x0, y0, x1, y1) {
  const grad = g.createLinearGradient(x0, y0, x1, y1);
  material.stops.forEach((color, i) => grad.addColorStop(i / (material.stops.length - 1), color));
  return grad;
}

// Rückwand: der gewählte Hintergrund, abgedunkelt und mit Schatten an den Rändern (wirkt vertieft)
function drawCaseBack(g, inner, bg) {
  const { left, top, right, bottom } = inner;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 50;
  g.shadowOffsetY = 24;
  g.fillStyle = '#000';
  g.fillRect(SC_CASE.x, SC_CASE.y, SC_CASE.w, SC_CASE.h);
  g.restore();
  g.save();
  g.beginPath();
  g.rect(left, top, right - left, bottom - top);
  g.clip();
  paintBackground(g, bg);
  g.fillStyle = 'rgba(0,0,0,0.38)';
  g.fillRect(left, top, right - left, bottom - top);
  const edge = (x0, y0, x1, y1, alpha) => {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, `rgba(0,0,0,${alpha})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(left, top, right - left, bottom - top);
  };
  edge(left, top, left, top + 90, 0.7); // Deckel wirft Schatten
  edge(left, top, left + 50, top, 0.5);
  edge(right, top, right - 50, top, 0.5);
  edge(left, bottom, left, bottom - 40, 0.45);
  g.restore();
}

// Licht von oben: Leiste unter dem Deckel und warme Lichtkegel
function drawCaseLights(g, inner, columns) {
  const { left, top, right, bottom } = inner;
  g.save();
  g.beginPath();
  g.rect(left, top, right - left, bottom - top);
  g.clip();
  g.globalCompositeOperation = 'screen';
  columns.forEach((x) => {
    const cone = g.createRadialGradient(x, top, 10, x, top + 160, 520);
    cone.addColorStop(0, 'rgba(255,236,190,0.42)');
    cone.addColorStop(0.5, 'rgba(255,230,180,0.12)');
    cone.addColorStop(1, 'rgba(255,230,180,0)');
    g.fillStyle = cone;
    g.fillRect(left, top, right - left, bottom - top);
  });
  g.globalCompositeOperation = 'source-over';
  const strip = g.createLinearGradient(0, top, 0, top + 10);
  strip.addColorStop(0, 'rgba(255,250,235,0.95)');
  strip.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = strip;
  g.fillRect(left + 20, top, right - left - 40, 10);
  g.restore();
}

// Glasboden unter einer Reihe: helle Vorderkante, durchscheinende Fläche, Schatten darunter
function drawGlassShelf(g, inner, y) {
  const { left, right } = inner;
  g.save();
  const shade = g.createLinearGradient(0, y + 12, 0, y + 46);
  shade.addColorStop(0, 'rgba(0,0,0,0.35)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = shade;
  g.fillRect(left, y + 12, right - left, 34);
  g.fillStyle = 'rgba(200,235,255,0.18)';
  g.fillRect(left, y, right - left, 12);
  g.fillStyle = 'rgba(235,250,255,0.75)';
  g.fillRect(left, y + 10, right - left, 3);
  g.restore();
}

// Kleiner Acryl-Ständer unter einer Karte
function drawStand(g, x, y, w) {
  g.save();
  g.fillStyle = 'rgba(210,240,255,0.22)';
  g.beginPath();
  g.moveTo(x + w * 0.12, y);
  g.lineTo(x + w * 0.88, y);
  g.lineTo(x + w * 0.96, y + 16);
  g.lineTo(x + w * 0.04, y + 16);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(240,252,255,0.8)';
  g.fillRect(x + w * 0.04, y + 14, w * 0.92, 3);
  g.restore();
}

// Siegertreppchen: Stufen vom Kartenfuß bis zum Boden, mit Platzziffer
function drawPodiumStep(g, x, y, w, bottom, rank, material) {
  const h = bottom - y;
  g.save();
  g.fillStyle = materialFill(g, material, x, y, x + w, y);
  g.fillRect(x - 10, y, w + 20, h);
  g.fillStyle = material.shine;
  g.fillRect(x - 10, y, w + 20, 4);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(x - 10, y + h - 6, w + 20, 6);
  g.font = `700 ${Math.min(90, h * 0.6)}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillText(String(rank), x + w / 2, y + h / 2 + 3);
  g.fillStyle = material.shine;
  g.fillText(String(rank), x + w / 2, y + h / 2);
  g.restore();
}

// Glasscheibe davor: leichte Tönung, schräge Spiegelstreifen, Glanz oben, Kante
function drawGlassPane(g, inner) {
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

// Rahmen des Gehäuses (vor der Scheibe), mit Maserung beim Holz, Griff und Schlüsselloch
function drawCaseFrame(g, material) {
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

// Messingschild mit Titel an der Wand über der Vitrine
function drawPlaque(g, title) {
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
  g.fillStyle = 'rgba(255,248,220,0.6)'; // eingravierte Schrift: helle Kante darunter
  g.fillText(title, SC_W / 2, y + h / 2 + 3, w - 80);
  g.fillStyle = '#3a2706';
  g.fillText(title, SC_W / 2, y + h / 2, w - 80);
  g.restore();
}

/* ---------- Anordnung ---------- */

// Raster passend zur Kartenzahl: 1–3 in einer Reihe, 4 als 2 × 2, bis 6 als 3 × 2, bis 9 als 3 × 3, sonst 4 Spalten
function gridShape(count) {
  const cols = count <= 3 ? Math.max(1, count) : count === 4 ? 2 : count <= 9 ? 3 : 4;
  return { cols, rows: Math.ceil(Math.max(1, count) / cols) };
}

// Plätze im Innenraum: [x, y, Breite] im Kartenformat 59 × 86.
// Hat die Sammlung weniger Karten als die Anordnung Plätze, rücken sie zusammen und werden größer.
function layoutSlots(id, inner, count = SHOWCASE_LAYOUTS.find((l) => l.id === id)?.count ?? 9) {
  const pad = 36;
  const left = inner.left + pad;
  const width = inner.right - inner.left - pad * 2;
  const top = inner.top + 40;
  const bottom = inner.bottom - 40;
  const maxWidth = 330; // eine einzelne Karte soll nicht riesig werden
  const grid = (n, gapX, gapY) => {
    const { cols, rows } = gridShape(n);
    const w = Math.min(maxWidth, (width - gapX * (cols - 1)) / cols, (bottom - top - gapY * (rows - 1)) / rows / CARD_RATIO);
    const h = w * CARD_RATIO;
    const y0 = top + (bottom - top - (rows * h + (rows - 1) * gapY)) / 2;
    const out = [];
    for (let r = 0; r < rows; r++) {
      const inRow = Math.min(cols, n - r * cols); // letzte Reihe mittig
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
  return grid(count, ...gaps);
}

// Glasböden unter jeder Kartenreihe (Raster) bzw. Ständer/Treppchen
function drawFixtures(g, settings, slots, inner, material) {
  if (settings.layout === 'podium') {
    slots.forEach(([x, y, w], i) => drawPodiumStep(g, x, y + w * CARD_RATIO, w, inner.bottom, i + 1, material));
    return;
  }
  if (settings.layout === 'hero') {
    slots.forEach(([x, y, w]) => drawStand(g, x, y + w * CARD_RATIO - 4, w));
    return;
  }
  const rows = [...new Set(slots.map(([, y, w]) => Math.round(y + w * CARD_RATIO)))];
  rows.forEach((y) => drawGlassShelf(g, inner, y));
}

/* ---------- Karten ---------- */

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
  return null;
}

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
    g.font = '700 64px Georgia, serif';
    g.textAlign = 'center';
    g.fillText(['🥇', '🥈', '🥉'][index] ?? '', x + w / 2, y - 24);
  }
  if (settings.prices && entry.price) {
    const label = euro.format(entry.price);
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

async function renderShowcaseCanvas(settings = showcaseSettings()) {
  const c = document.createElement('canvas');
  c.width = SC_W;
  c.height = SC_H;
  const g = c.getContext('2d');
  const material = CASE_MATERIALS[settings.cabinet] ?? CASE_MATERIALS.oak;
  const inner = caseInner();
  const cards = showcaseCards(settings);
  const slots = layoutSlots(settings.layout, inner, Math.max(1, cards.length));

  paintBackground(g, settings.bg);
  drawCaseBack(g, inner, settings.bg);
  drawCaseLights(g, inner, [...new Set(slots.slice(0, Math.max(1, cards.length)).map(([x, , w]) => Math.round(x + w / 2)))]);
  drawFixtures(g, settings, slots.slice(0, cards.length), inner, material);
  for (let i = 0; i < cards.length; i++) await drawShowcaseCard(g, cards[i], slots[i], settings, i);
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
