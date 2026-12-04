import { _t, LOCALE } from './i18n.js';
import { $$, clamp, ctx2d, el, els, session, takeFile, targetClosest } from './core.js';
import { withIcon } from './icons.js';
import { loadImage } from './camera.js';
import { getCollection, sameCard, sanitizeGrading, saveCollection, WISHLIST } from './collection.js';
import { detectQuad, measureFrame, percentile, WARP, warpCard } from './centering.js';
import { showToast } from './toast.js';

// PSA-Zentrierung: größerer Rand in % (Vorderseite / Rückseite) → höchstmögliche Note
const PSA_FRONT = [[55, 10], [60, 9], [65, 8], [70, 7], [80, 6], [85, 5], [90, 4]];
const PSA_BACK = [[75, 10], [90, 9]];
/** @type {Record<string, number>} */
const CONDITION_CAP = { none: 10, light: 8, clear: 6 };
const LINES = ['oL', 'oR', 'oT', 'oB', 'iL', 'iR', 'iT', 'iB'];

/** @typedef {Record<string, any>} GradingSide  Foto, Ecken, Messlinien { oL: 0.03, … } */

export const grading = {
  side: 'front',
  /** @type {Record<string, GradingSide | null>} */
  sides: { front: null, back: null },
  /** @type {Record<string, string>} Ecken, Kanten, Oberfläche: none, light oder clear */
  condition: { corners: 'none', edges: 'none', surface: 'none' },
};

/** @param {number} worst @param {number[][]} table @param {number} fallback */
const gradeFor = (worst, table, fallback) => (table.find(([limit]) => worst <= limit)?.[1] ?? fallback);

/* Messung */

/** @param {GradingSide} state */
function measure(state) {
  const { lines } = state;
  const left = lines.iL - lines.oL;
  const right = lines.oR - lines.iR;
  const top = lines.iT - lines.oT;
  const bottom = lines.oB - lines.iB;
  /** @param {number} a @param {number} b */
  const ratio = (a, b) => (a + b > 0 ? Math.round((100 * Math.max(a, b)) / (a + b)) : 50);
  /** @type {{ lr: number, tb: number, leftBigger: boolean, topBigger: boolean, lrSpread?: number[], tbSpread?: number[] }} */
  const result = { lr: ratio(left, right), tb: ratio(top, bottom), leftBigger: left > right, topBigger: top > bottom };

  // Spanne über alle Messpunkte (10.–90. Perzentil), Anteil der jeweils größeren Seite
  if (state.offsets) {
    /** @param {number[][]} pairs @param {number} a0 @param {number} a1 @param {number} b0 @param {number} b1 */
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
  /** @type {Record<string, string>} */
  const names = { corners: _t('Ecken'), edges: _t('Kanten'), surface: _t('Oberfläche') };
  Object.entries(grading.condition).forEach(([key, value]) => {
    if (value !== 'none') caps.push({ label: names[key], grade: CONDITION_CAP[value] });
  });
  const ceiling = caps.length ? Math.min(...caps.map((c) => c.grade)) : null;
  return { front, back, caps, ceiling };
}

/* Anzeige */

/** @type {Record<string, string>} */
const LINE_NAMES = {
  oL: _t('Kartenkante links'), oR: _t('Kartenkante rechts'), oT: _t('Kartenkante oben'), oB: _t('Kartenkante unten'),
  iL: _t('Bildrahmen links'), iR: _t('Bildrahmen rechts'), iT: _t('Bildrahmen oben'), iB: _t('Bildrahmen unten'),
};
/** @param {string} key */
const isVertical = (key) => key.endsWith('L') || key.endsWith('R');
/** @type {string | null} */
let activeLine = null;

const currentState = () => grading.sides[grading.side];

function setStageLines() {
  const state = currentState();
  const cornerMode = state?.mode === 'corners';
  els.gradingStage.classList.toggle('corner-mode', Boolean(cornerMode));
  if (!state) return;
  if (cornerMode) {
    const pts = state.quad.map((/** @type {Point} */ [x, y]) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`).join(' ');
    els.gradingQuad.setAttribute('points', pts);
    $$('[data-corner]', els.gradingStage).forEach((handle) => {
      const [x, y] = state.quad[Number(handle.dataset.corner)];
      handle.style.left = `${(x * 100).toFixed(2)}%`;
      handle.style.top = `${(y * 100).toFixed(2)}%`;
    });
    return;
  }
  LINES.forEach((key) => {
    const line = /** @type {HTMLElement} */ (els.gradingStage.querySelector(`[data-line="${key}"]`));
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
  /** @param {string} label @param {ReturnType<typeof measure> | null} m @param {GradingSide | null} side @param {number} limit */
  const row = (label, m, side, limit) => {
    if (!m) return el('p', _t('{0}: noch nicht gemessen', label), { class: 'hint' });
    const p = el('p');
    p.append(el('strong', `${label}: `), _t('Links/Rechts {0}/{1} · Oben/Unten {2}/{3}', m.lr, 100 - m.lr, m.tb, 100 - m.tb),
      el('small', _t(' (PSA 10 braucht ≤ {0}/{1})', limit, 100 - limit)));
    if (m.lrSpread && m.tbSpread) {
      /** @param {number[]} spread */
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
    ctx2d(c).drawImage(source, x, y, size, size, 0, 0, 160, 160);
    const fig = el('figure');
    fig.append(c, el('figcaption', label));
    els.cornerZoom.append(fig);
  });
}

/* Lupe: vergrößerter Ausschnitt mit den Linien, über dem Finger */

let loupeTimer = 0;
/** @param {number} nx @param {number} ny  Position als Anteil der Bildgröße */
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
  const ctx = ctx2d(els.gradingLoupe);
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
/** @param {string} key @returns {[number, number]} */
function lineCenter(key) {
  const { lines } = currentState() ?? {};
  return isVertical(key) ? [lines[key], (lines.iT + lines.iB) / 2] : [(lines.iL + lines.iR) / 2, lines[key]];
}

/** @param {number} dir  -1 oder 1 */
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

/** @param {GradingSide} state */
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

/** @param {string} src */
function loadGradingImage(src) {
  const side = grading.side;
  const img = new Image();
  img.onload = () => {
    const quad = detectQuad(img);
    /** @type {GradingSide} */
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

/** @param {Event} event */
async function gradingFromFile(event) {
  const file = takeFile(event);
  if (!file || !file.type.startsWith('image/')) return;
  const img = await loadImage(file);
  const scale = Math.min(1, 3840 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  ctx2d(c).drawImage(img, 0, 0, c.width, c.height);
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
  /** @type {string | null} */
  let dragging = null;
  /** @param {PointerEvent} event */
  const pos = (event) => {
    const rect = els.gradingStage.getBoundingClientRect();
    return [clamp((event.clientX - rect.left) / rect.width, 0, 1), clamp((event.clientY - rect.top) / rect.height, 0, 1)];
  };
  els.gradingStage.addEventListener('pointerdown', (event) => {
    const target = targetClosest(event, '[data-line], [data-corner]');
    if (!target) return;
    dragging = target.dataset.line ?? `c${target.dataset.corner}`;
    if (target.dataset.line) activeLine = target.dataset.line;
    target.setPointerCapture(event.pointerId);
    event.preventDefault();
    setStageLines();
  });
  els.gradingStage.addEventListener('pointermove', (event) => {
    const state = currentState();
    if (!dragging || !state) return;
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
  const lookup = session.lastLookup;
  const target = lookup && collection
    .filter((e) => e.collectionId !== WISHLIST && sameCard(e, lookup))
    .sort((a, b) => b.added.localeCompare(a.added))[0];
  if (target) {
    target.grading = result;
    saveCollection(collection);
    showToast(_t('Grading-Einschätzung bei „{0}“ gespeichert (max. PSA {1}).', target.name, r.ceiling));
    session.pendingGrading = null;
  } else {
    showToast(session.lastLookup
      ? _t('Wird gespeichert, sobald du die Karte zur Sammlung hinzufügst.')
      : _t('Gemerkt – scanne oder suche die Karte, um sie mit dem Ergebnis hinzuzufügen.'));
  }
}

/* Umschalten Echtheit / Grading und Vorder-/Rückseite */

/** @param {string} view  auth oder grading */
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
    const button = targetClosest(event, '[data-side]');
    if (!button) return;
    grading.side = button.dataset.side === 'back' ? 'back' : 'front';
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
    const button = targetClosest(event, '[data-nudge]');
    if (button) nudgeLine(Number(button.dataset.nudge));
  });
  els.gradingConditions.addEventListener('change', (event) => {
    const select = /** @type {HTMLSelectElement | null} */ (targetClosest(event, 'select[data-cond]'));
    if (!select) return;
    grading.condition[select.dataset.cond ?? ''] = select.value;
    renderGrading();
  });
  els.gradingSave.addEventListener('click', saveGrading);
  initLineDragging();
  renderGrading();
}
