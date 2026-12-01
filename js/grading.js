'use strict';

/* =========================================================
   YGO Scanner – js/grading.js
   Grading-Check: misst die Zentrierung (Rand links/rechts, oben/unten)
   und vergleicht mit den PSA-Stufen; dazu Ecken-Lupe und Zustandsfragen.
   Ergebnis ist eine Einschätzung, keine offizielle Note.
   Alle Dateien teilen sich einen gemeinsamen Bereich und werden
   in fester Reihenfolge geladen (siehe index.html).
   ========================================================= */

// PSA-Zentrierung: größerer Rand in % (Vorderseite / Rückseite) → höchstmögliche Note
const PSA_FRONT = [[55, 10], [60, 9], [65, 8], [70, 7], [80, 6], [85, 5], [90, 4]];
const PSA_BACK = [[75, 10], [90, 9]];
const CONDITION_CAP = { none: 10, light: 8, clear: 6 }; // grobe Richtwerte je Zustandsfrage
const LINES = ['oL', 'oR', 'oT', 'oB', 'iL', 'iR', 'iT', 'iB'];

const grading = {
  side: 'front',
  sides: { front: null, back: null }, // { src, lines: { oL: 0.03, … } }
  condition: { corners: 'none', edges: 'none', surface: 'none' },
};

function sanitizeGrading(raw) {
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

/* Automatische Rand-Erkennung: stärkste Helligkeitssprünge von außen nach innen */

function detectLines(img) {
  const maxSide = 900;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(40, Math.round(img.naturalWidth * scale));
  const h = Math.max(40, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = (x, y) => {
    const i = (y * w + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };

  // Helligkeitsprofil entlang einer Achse (Mittelwert über die mittleren 60 %)
  const profile = (horizontal) => {
    const len = horizontal ? w : h;
    const across = horizontal ? h : w;
    const out = new Float64Array(len);
    for (let i = 0; i < len; i++) {
      let sum = 0;
      let n = 0;
      for (let j = Math.floor(across * 0.2); j < across * 0.8; j += 2) {
        sum += horizontal ? gray(i, j) : gray(j, i);
        n++;
      }
      out[i] = sum / n;
    }
    return out;
  };

  const edgeAt = (p, from, to) => {
    let best = from;
    let bestValue = -1;
    const step = from <= to ? 1 : -1;
    for (let i = from; step > 0 ? i <= to : i >= to; i += step) {
      if (i < 2 || i > p.length - 3) continue;
      const g = Math.abs(p[i + 2] - p[i - 2]);
      if (g > bestValue) { bestValue = g; best = i; }
    }
    return best;
  };

  const find = (p) => {
    const n = p.length;
    const oStart = edgeAt(p, 2, Math.round(n * 0.15));
    const iStart = edgeAt(p, oStart + Math.round(n * 0.01), oStart + Math.round(n * 0.09));
    const oEnd = edgeAt(p, n - 3, Math.round(n * 0.85));
    const iEnd = edgeAt(p, oEnd - Math.round(n * 0.01), oEnd - Math.round(n * 0.09));
    return [oStart / n, iStart / n, oEnd / n, iEnd / n];
  };

  const [oL, iL, oR, iR] = find(profile(true));
  const [oT, iT, oB, iB] = find(profile(false));
  const sane = oL < iL && iL < iR && iR < oR && oT < iT && iT < iB && iB < oB;
  return sane ? { oL, oR, oT, oB, iL, iR, iT, iB }
    : { oL: 0.04, oR: 0.96, oT: 0.03, oB: 0.97, iL: 0.08, iR: 0.92, iT: 0.06, iB: 0.94 };
}

/* Messung */

function measure(lines) {
  const left = lines.iL - lines.oL;
  const right = lines.oR - lines.iR;
  const top = lines.iT - lines.oT;
  const bottom = lines.oB - lines.iB;
  const ratio = (a, b) => (a + b > 0 ? Math.round((100 * Math.max(a, b)) / (a + b)) : 50);
  return { lr: ratio(left, right), tb: ratio(top, bottom), leftBigger: left > right, topBigger: top > bottom };
}

function gradingResult() {
  const front = grading.sides.front && measure(grading.sides.front.lines);
  const back = grading.sides.back && measure(grading.sides.back.lines);
  const caps = [];
  if (front) caps.push({ label: 'Zentrierung vorne', grade: gradeFor(Math.max(front.lr, front.tb), PSA_FRONT, 3) });
  if (back) caps.push({ label: 'Zentrierung hinten', grade: gradeFor(Math.max(back.lr, back.tb), PSA_BACK, 7) });
  const names = { corners: 'Ecken', edges: 'Kanten', surface: 'Oberfläche' };
  Object.entries(grading.condition).forEach(([key, value]) => {
    if (value !== 'none') caps.push({ label: names[key], grade: CONDITION_CAP[value] });
  });
  const ceiling = caps.length ? Math.min(...caps.map((c) => c.grade)) : null;
  return { front, back, caps, ceiling };
}

/* Anzeige */

function setStageLines() {
  const state = grading.sides[grading.side];
  if (!state) return;
  LINES.forEach((key) => {
    const line = els.gradingStage.querySelector(`[data-line="${key}"]`);
    const value = `${(state.lines[key] * 100).toFixed(2)}%`;
    if (key.endsWith('L') || key.endsWith('R')) line.style.left = value;
    else line.style.top = value;
  });
}

function renderGrading() {
  const state = grading.sides[grading.side];
  els.gradingStage.hidden = !state;
  els.gradingHelp.hidden = !state;
  if (state) {
    if (els.gradingImg.src !== state.src) els.gradingImg.src = state.src;
    setStageLines();
  }
  renderCorners();

  const r = gradingResult();
  els.gradingResult.replaceChildren();
  const row = (label, m, limit) => {
    if (!m) return el('p', `${label}: noch nicht gemessen`, { class: 'hint' });
    const p = el('p');
    p.append(el('strong', `${label}: `), `Links/Rechts ${m.lr}/${100 - m.lr} · Oben/Unten ${m.tb}/${100 - m.tb}`,
      el('small', ` (PSA 10 braucht ≤ ${limit}/${100 - limit})`));
    return p;
  };
  els.gradingResult.append(row('Vorderseite', r.front, 55), row('Rückseite', r.back, 75));

  els.gradingEstimate.replaceChildren();
  if (r.ceiling) {
    els.gradingEstimate.dataset.grade = r.ceiling >= 9 ? 'good' : r.ceiling >= 7 ? 'warn' : 'bad';
    els.gradingEstimate.append(
      el('strong', `Einschätzung: höchstens PSA ${r.ceiling}`),
      el('small', r.caps.map((c) => `${c.label}: max. ${c.grade}`).join(' · ')),
      el('small', r.back ? 'Grobe Einschätzung – PSA bewertet zusätzlich Druck, Glanz und Details unter Vergrößerung.'
        : 'Tipp: Miss auch die Rückseite – dort erlaubt PSA für eine 10 bis 75/25.'),
    );
  } else {
    els.gradingEstimate.dataset.grade = 'none';
    els.gradingEstimate.append(el('small', 'Verwende den letzten Scan oder wähle ein Foto, um zu messen.'));
  }
  els.gradingSave.disabled = !r.ceiling;
}

// Vier Ecken vergrößert – zum Prüfen auf weiße Stellen und Knicke
function renderCorners() {
  els.cornerZoom.replaceChildren();
  const state = grading.sides[grading.side];
  if (!state || !els.gradingImg.complete || !els.gradingImg.naturalWidth) return;
  const img = els.gradingImg;
  const { lines } = state;
  const size = Math.round(Math.min(img.naturalWidth, img.naturalHeight) * 0.14);
  const corners = [
    ['oben links', lines.oL, lines.oT, 0, 0], ['oben rechts', lines.oR, lines.oT, 1, 0],
    ['unten links', lines.oL, lines.oB, 0, 1], ['unten rechts', lines.oR, lines.oB, 1, 1],
  ];
  corners.forEach(([label, fx, fy, ax, ay]) => {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const x = clamp(fx * img.naturalWidth - size * (ax ? 0.75 : 0.25), 0, img.naturalWidth - size);
    const y = clamp(fy * img.naturalHeight - size * (ay ? 0.75 : 0.25), 0, img.naturalHeight - size);
    c.getContext('2d').drawImage(img, x, y, size, size, 0, 0, 160, 160);
    const fig = el('figure');
    fig.append(c, el('figcaption', label));
    els.cornerZoom.append(fig);
  });
}

/* Bildquelle */

function loadGradingImage(src) {
  const side = grading.side;
  const img = new Image();
  img.onload = () => {
    grading.sides[side] = { src, lines: detectLines(img) };
    renderGrading();
  };
  img.onerror = () => showToast('Bild konnte nicht geladen werden.');
  img.src = src;
}

async function gradingFromFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !file.type.startsWith('image/')) return;
  const img = await loadImage(file);
  const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  loadGradingImage(c.toDataURL('image/jpeg', 0.92));
}

/* Linien verschieben (Finger oder Maus) */

function initLineDragging() {
  let dragging = null;
  els.gradingStage.addEventListener('pointerdown', (event) => {
    const line = event.target.closest('[data-line]');
    if (!line) return;
    dragging = line.dataset.line;
    line.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  els.gradingStage.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const state = grading.sides[grading.side];
    const rect = els.gradingStage.getBoundingClientRect();
    const horizontal = dragging.endsWith('L') || dragging.endsWith('R');
    const value = horizontal ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height;
    state.lines[dragging] = clamp(value, 0, 1);
    setStageLines();
  });
  const stop = () => {
    if (!dragging) return;
    dragging = null;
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
  pendingGrading = result;
  if (lastLookup) lastLookup.grading = result;

  // Gibt es die Karte schon in der Sammlung? Dann beim zuletzt hinzugefügten Eintrag speichern
  const collection = getCollection();
  const target = lastLookup && collection
    .filter((e) => e.collectionId !== WISHLIST && sameCard(e, lastLookup))
    .sort((a, b) => b.added.localeCompare(a.added))[0];
  if (target) {
    target.grading = result;
    saveCollection(collection);
    showToast(`Grading-Einschätzung bei „${target.name}“ gespeichert (max. PSA ${result.ceiling}).`);
    pendingGrading = null;
  } else {
    showToast(lastLookup
      ? 'Wird gespeichert, sobald du die Karte zur Sammlung hinzufügst.'
      : 'Gemerkt – scanne oder suche die Karte, um sie mit dem Ergebnis hinzuzufügen.');
  }
}

/* Umschalten Echtheit / Grading und Vorder-/Rückseite */

function showCheckView(view) {
  const isGrading = view === 'grading';
  els.viewAuth.setAttribute('aria-pressed', String(!isGrading));
  els.viewGrading.setAttribute('aria-pressed', String(isGrading));
  els.authSection.hidden = isGrading;
  els.gradingSection.hidden = !isGrading;
  if (isGrading && !grading.sides.front && lastScanFull) loadGradingImage(lastScanFull);
  renderGrading();
}

function initGrading() {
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
    if (lastScanFull) loadGradingImage(lastScanFull);
    else showToast('Scanne zuerst eine Karte – oder wähle ein Foto.');
  });
  els.gradingFile.addEventListener('change', gradingFromFile);
  els.gradingImg.addEventListener('load', renderCorners);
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
