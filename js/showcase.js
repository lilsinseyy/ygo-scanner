'use strict';

/* =========================================================
   YGO Scanner – js/showcase.js
   Vitrine: deine schönsten Karten als Bild zum Teilen (1080 × 1350,
   passt für WhatsApp und Instagram). Selbst gestaltbar:
   Auswahl der Karten, Anordnung, Hintergrund, Rahmen, Titel.
   Mehr Hintergründe, Rahmen und Anordnungen schaltest du durch
   Sammeln, Scannen, das Quiz und den Rang im Kartenspiel frei.
   ========================================================= */

const SHOWCASE_KEY = 'ygo.showcase';
const SC_W = 1080;
const SC_H = 1350;

/* ---------- Freischaltbares ---------- */

const quizBest = () => quizStats().best;

const SHOWCASE_LAYOUTS = [
  { id: 'grid9', label: _t('3 × 3'), need: _t('immer verfügbar'), ok: () => true, free: true, count: 9 },
  { id: 'grid4', label: _t('2 × 2'), need: _t('immer verfügbar'), ok: () => true, free: true, count: 4 },
  { id: 'hero', label: _t('Star + 4'), need: _t('50 Karten gesammelt'), ok: cardsAtLeast(50), count: 5 },
  { id: 'podium', label: _t('Siegertreppchen'), need: _t('ein Karten-Quiz gespielt'), ok: () => quizStats().games >= 1, count: 3 },
  { id: 'grid12', label: _t('4 × 3'), need: _t('250 Karten gesammelt'), ok: cardsAtLeast(250), count: 12 },
];

const SHOWCASE_BACKGROUNDS = [
  { id: 'velvet', label: _t('Samt'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'parchment', label: _t('Pergament'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'glacier', label: _t('Gletscher'), need: _t('100 Karten gesammelt'), ok: cardsAtLeast(100) },
  { id: 'night', label: _t('Sternennacht'), need: _t('7 Tage am Stück gescannt'), ok: () => cs().streak >= 7 },
  { id: 'holo', label: _t('Holo-Regenbogen'), need: _t('10 Booster geöffnet'), ok: () => cs().openings >= 10 },
  { id: 'dragon', label: _t('Drachenfeuer'), need: _t('Quartett: Rang Veteran'), ok: (p) => atRank('Veteran')(p) },
  { id: 'shadow', label: _t('Schattenreich'), need: _t('300 Punkte im Karten-Quiz'), ok: () => quizBest() >= 300 },
  { id: 'millennium', label: _t('Millennium-Gold'), need: _t('erstes komplettes Set'), ok: () => cs().sets >= 1 },
];

const SHOWCASE_FRAMES = [
  { id: 'plain', label: _t('Schlicht'), need: _t('immer verfügbar'), ok: () => true, free: true },
  { id: 'gold', label: _t('Goldrahmen'), need: _t('25 Karten gesammelt'), ok: cardsAtLeast(25) },
  { id: 'holo', label: _t('Holo'), need: _t('eine Karte über 50 €'), ok: () => cs().maxPrice >= 50 },
  { id: 'crystal', label: _t('Kristall'), need: _t('Sammlungswert über 250 €'), ok: () => cs().value >= 250 },
  { id: 'millennium', label: _t('Millennium'), need: _t('Quartett: Rang Duell-Meister'), ok: (p) => atRank('Duell-Meister')(p) },
];

addCollectionUnlocks(
  { key: 'scLayout', label: _t('Vitrine-Anordnung'), plural: _t('Anordnungen (Vitrine)'), list: SHOWCASE_LAYOUTS, where: _t('Unter Sammlung → Wert → „Vitrine“.') },
  { key: 'scBg', label: _t('Vitrine-Hintergrund'), plural: _t('Hintergründe (Vitrine)'), list: SHOWCASE_BACKGROUNDS, where: _t('Unter Sammlung → Wert → „Vitrine“.') },
  { key: 'scFrame', label: _t('Vitrine-Rahmen'), plural: _t('Rahmen (Vitrine)'), list: SHOWCASE_FRAMES, where: _t('Unter Sammlung → Wert → „Vitrine“.') },
);

const SHOWCASE_PICKS = [
  ['value', _t('Wertvollste')],
  ['rare', _t('Seltenste')],
  ['newest', _t('Neueste')],
  ['custom', _t('Eigene Wahl')],
];

/* ---------- Einstellungen ---------- */

function showcaseSettings() {
  const raw = load(SHOWCASE_KEY, {}) ?? {};
  const profile = getProfile();
  const pick = (list, id) => (list.find((x) => x.id === id && available(x, profile)) ?? list[0]).id;
  return {
    pick: SHOWCASE_PICKS.some(([id]) => id === raw.pick) ? raw.pick : 'value',
    layout: pick(SHOWCASE_LAYOUTS, raw.layout),
    bg: pick(SHOWCASE_BACKGROUNDS, raw.bg),
    frame: pick(SHOWCASE_FRAMES, raw.frame),
    title: typeof raw.title === 'string' ? raw.title.slice(0, 30) : '',
    prices: raw.prices !== false,
    custom: Array.isArray(raw.custom) ? raw.custom.filter((id) => typeof id === 'string').slice(0, 12) : [],
  };
}

const saveShowcase = (patch) => save(SHOWCASE_KEY, { ...showcaseSettings(), ...patch });

/* ---------- Karten auswählen ---------- */

const FOIL_RANK = { secret: 2, holo: 1, plain: 0 };

function showcaseCandidates() {
  return getCollection().filter((e) => e.collectionId !== WISHLIST && e.kind !== 'sealed');
}

function showcaseCards(settings) {
  const count = SHOWCASE_LAYOUTS.find((l) => l.id === settings.layout).count;
  const all = showcaseCandidates();
  if (settings.pick === 'custom') {
    const byId = new Map(all.map((e) => [e.id, e]));
    return settings.custom.map((id) => byId.get(id)).filter(Boolean).slice(0, count);
  }
  const price = (e) => Number(e.price) || 0;
  const sorters = {
    value: (a, b) => price(b) - price(a),
    rare: (a, b) => FOIL_RANK[foilOf(b.rarity)] - FOIL_RANK[foilOf(a.rarity)] || price(b) - price(a),
    newest: (a, b) => (b.added ?? '').localeCompare(a.added ?? ''),
  };
  // jede Karte nur einmal (gleiche Karte in anderer Auflage zählt als dieselbe)
  const seen = new Set();
  return [...all].sort(sorters[settings.pick]).filter((e) => {
    const key = e.cardId ?? normalizeName(e.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, count);
}

/* ---------- Zeichnen ---------- */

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
      const x = (i * 7919) % SC_W;
      const y = (i * 104729) % SC_H;
      g.beginPath();
      g.arc(x, y, 0.6 + ((i * 31) % 10) / 10 * maxR, 0, Math.PI * 2);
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

// Slots je Anordnung: [x, y, Breite] im Kartenformat 59 × 86
function layoutSlots(id, top, bottom) {
  const ratio = 86 / 59;
  const grid = (cols, rows, gap) => {
    const areaH = bottom - top;
    const w = Math.min((SC_W - 120 - gap * (cols - 1)) / cols, (areaH - gap * (rows - 1)) / rows / ratio);
    const h = w * ratio;
    const x0 = (SC_W - (cols * w + (cols - 1) * gap)) / 2;
    const y0 = top + (areaH - (rows * h + (rows - 1) * gap)) / 2;
    const out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([x0 + c * (w + gap), y0 + r * (h + gap), w]);
    return out;
  };
  if (id === 'grid4') return grid(2, 2, 40);
  if (id === 'grid12') return grid(4, 3, 26);
  if (id === 'hero') {
    const big = 460;
    const small = 230;
    const gap = 30;
    const y = top + (bottom - top - (2 * small * ratio + gap)) / 2;
    const left = (SC_W - big - 2 * small - 2 * gap) / 2;
    const right = SC_W - left - small;
    return [[left + small + gap, y + (2 * small * ratio + gap - big * ratio) / 2, big],
      [left, y, small], [left, y + small * ratio + gap, small],
      [right, y, small], [right, y + small * ratio + gap, small]];
  }
  if (id === 'podium') {
    const w = 300;
    const base = bottom - 40;
    return [[SC_W / 2 - w / 2, base - w * ratio - 120, w], [70, base - w * ratio, w], [SC_W - 70 - w, base - w * ratio + 60, w]];
  }
  return grid(3, 3, 30);
}

async function drawShowcaseCard(g, entry, [x, y, w], settings, index) {
  const h = w * 86 / 59;
  const img = await loadPicture(await entryPictureSrc(entry));
  const dark = darkBackground(settings.bg);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = 28;
  g.shadowOffsetY = 12;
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
    g.fillStyle = dark ? '#f3d27a' : '#5a3d0c';
    g.font = '700 64px Georgia, serif';
    g.textAlign = 'center';
    g.fillText(['🥇', '🥈', '🥉'][index] ?? '', x + w / 2, y - 24);
  }
  if (settings.prices && entry.price) {
    const label = euro.format(entry.price);
    g.font = `700 ${Math.round(Math.max(26, w / 9))}px system-ui, sans-serif`;
    const tw = g.measureText(label).width + 28;
    const th = Math.max(40, w / 6.5);
    const ty = y + h - th - 10; // unten auf der Karte, damit nichts in die nächste Reihe ragt
    g.fillStyle = 'rgba(0,0,0,0.72)';
    roundRect(g, x + w / 2 - tw / 2, ty, tw, th, th / 2);
    g.fill();
    g.fillStyle = '#fff7e6';
    g.textAlign = 'center';
    g.fillText(label, x + w / 2, ty + th * 0.72);
  }
}

async function renderShowcaseCanvas(settings = showcaseSettings()) {
  const c = document.createElement('canvas');
  c.width = SC_W;
  c.height = SC_H;
  const g = c.getContext('2d');
  paintBackground(g, settings.bg);
  const dark = darkBackground(settings.bg);
  g.textAlign = 'center';
  g.fillStyle = dark ? '#f3d27a' : '#4a320a';
  g.font = '700 76px Georgia, serif';
  g.fillText(settings.title || _t('Meine Vitrine'), SC_W / 2, 130);
  const cards = showcaseCards(settings);
  const slots = layoutSlots(settings.layout, 190, SC_H - 150);
  for (let i = 0; i < cards.length; i++) await drawShowcaseCard(g, cards[i], slots[i], settings, i);
  if (!cards.length) {
    g.fillStyle = dark ? '#cdbf9f' : '#5a4a2a';
    g.font = '500 40px system-ui, sans-serif';
    g.fillText(_t('Noch keine Karten ausgewählt'), SC_W / 2, SC_H / 2);
  }
  const total = cards.reduce((s, e) => s + (Number(e.price) || 0), 0);
  g.fillStyle = dark ? '#cdbf9f' : '#5a4a2a';
  g.font = '500 34px system-ui, sans-serif';
  if (settings.prices && total) g.fillText(_t('Zusammen {0}', euro.format(total)), SC_W / 2, SC_H - 80);
  g.font = '500 28px system-ui, sans-serif';
  g.fillText(`YGO Scanner · ${new Date().toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' })}`, SC_W / 2, SC_H - 34);
  return c;
}

/* ---------- Dialog ---------- */

let showcaseDraw = 0;
async function refreshShowcase() {
  const run = ++showcaseDraw;
  const settings = showcaseSettings();
  const canvas = await renderShowcaseCanvas(settings);
  if (run !== showcaseDraw) return; // inzwischen neu gestaltet
  const g = els.showcasePreview.getContext('2d');
  els.showcasePreview.width = SC_W;
  els.showcasePreview.height = SC_H;
  g.drawImage(canvas, 0, 0);
  renderShowcasePicker(settings);
}

function renderShowcaseControls() {
  const settings = showcaseSettings();
  const profile = getProfile();
  fillCosmeticSelect(els.showcaseLayout, SHOWCASE_LAYOUTS, settings.layout, profile);
  fillCosmeticSelect(els.showcaseBg, SHOWCASE_BACKGROUNDS, settings.bg, profile);
  fillCosmeticSelect(els.showcaseFrame, SHOWCASE_FRAMES, settings.frame, profile);
  els.showcasePick.replaceChildren(...SHOWCASE_PICKS.map(([id, label]) => new Option(label, id)));
  els.showcasePick.value = settings.pick;
  els.showcaseTitle.value = settings.title;
  els.showcasePrices.checked = settings.prices;
  const groups = [SHOWCASE_LAYOUTS, SHOWCASE_BACKGROUNDS, SHOWCASE_FRAMES];
  const have = groups.flat().filter((x) => available(x, profile)).length;
  els.showcaseUnlocks.textContent = _t('{0} von {1} Gestaltungen freigeschaltet – mehr gibt es durchs Sammeln, Scannen, das Quiz und den Rang im Kartenspiel.', have, groups.flat().length);
}

// Eigene Auswahl: Karten antippen (Reihenfolge = Reihenfolge in der Vitrine)
function renderShowcasePicker(settings) {
  els.showcaseChoose.hidden = settings.pick !== 'custom';
  if (settings.pick !== 'custom') return;
  const count = SHOWCASE_LAYOUTS.find((l) => l.id === settings.layout).count;
  els.showcaseChooseInfo.textContent = _t('{0} von {1} gewählt – tippe Karten an.', settings.custom.length, count);
  const list = [...showcaseCandidates()].sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
  els.showcaseChooseList.replaceChildren(...list.slice(0, 200).map((e) => {
    const pos = settings.custom.indexOf(e.id);
    const button = el('button', null, { type: 'button', 'data-showcase-card': e.id, 'aria-pressed': String(pos >= 0) });
    button.append(el('span', pos >= 0 ? String(pos + 1) : '+', { class: 'showcase-pos' }), el('span', e.name), el('small', e.price ? euro.format(e.price) : ''));
    return button;
  }));
}

function toggleShowcaseCard(id) {
  const settings = showcaseSettings();
  const count = SHOWCASE_LAYOUTS.find((l) => l.id === settings.layout).count;
  const custom = settings.custom.includes(id) ? settings.custom.filter((x) => x !== id) : [...settings.custom, id];
  if (custom.length > count) {
    showToast(_t('Diese Anordnung hat Platz für {0} Karten.', count));
    return;
  }
  saveShowcase({ custom });
  refreshShowcase();
}

function openShowcase() {
  renderShowcaseControls();
  els.showcaseDialog.showModal();
  refreshShowcase();
}

async function shareShowcase() {
  els.showcaseShare.disabled = true;
  try {
    const canvas = await renderShowcaseCanvas();
    await shareCanvas(canvas, 'ygo-vitrine.png', showcaseSettings().title || _t('Meine Vitrine'), _t('Vitrine teilen'));
  } finally {
    els.showcaseShare.disabled = false;
  }
}

function initShowcase() {
  if (!els.showcaseOpen) return;
  els.showcaseOpen.addEventListener('click', openShowcase);
  els.showcaseClose.addEventListener('click', () => els.showcaseDialog.close());
  els.showcaseShare.addEventListener('click', shareShowcase);
  const bind = (input, key, value = () => input.value) => input.addEventListener(input.tagName === 'INPUT' && input.type === 'text' ? 'input' : 'change', () => {
    saveShowcase({ [key]: value() });
    refreshShowcase();
  });
  bind(els.showcasePick, 'pick');
  bind(els.showcaseLayout, 'layout');
  bind(els.showcaseBg, 'bg');
  bind(els.showcaseFrame, 'frame');
  bind(els.showcaseTitle, 'title');
  bind(els.showcasePrices, 'prices', () => els.showcasePrices.checked);
  els.showcaseChooseList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-showcase-card]');
    if (button) toggleShowcaseCard(button.dataset.showcaseCard);
  });
}
