import { _t, LOCALE } from './i18n.js';
import { $$, ctx2d, el, els, euro, present, targetClosest } from './core.js';
import { setIconText, withIcon } from './icons.js';
import { entryValue, getCollection, WISHLIST } from './collection.js';
import { loadPicture, roundRect, shareCanvas } from './ui.js';
import { entryPictureSrc } from './cardimages.js';
import { VALUE_HISTORY_KEY } from './values.js';
import { rankIndex, RANKS } from './rewards.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { foilOf } from './cardtext.js';
import { getOpenings } from './openings.js';
import { getProfile } from './profile.js';
import { getSales } from './sales.js';
import { splitCode } from './sets.js';
import { longestScanStreak, SCAN_DAYS_KEY } from './stats.js';

const RECAP_SEEN_KEY = 'ygo.recapSeen';
/** @param {number} i @param {'long' | 'narrow'} [style] */
const monthName = (i, style = 'long') => new Date(2024, i, 15).toLocaleDateString(LOCALE, { month: style });

// Dezember und Januar: Rückblick aufs (gerade endende bzw. vergangene) Jahr
export function recapYear(now = new Date()) {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}
export const recapSeason = (now = new Date()) => now.getMonth() === 11 || now.getMonth() === 0;

/** @param {unknown[]} values */
function mostCommon(values) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  values.forEach((v) => { if (typeof v === 'string' && v) counts.set(v, (counts.get(v) ?? 0) + 1); });
  return [...counts].sort((a, b) => b[1] - a[1])[0] ?? null;
}

export function recapStats(year = recapYear()) {
  const y = String(year);
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const singles = owned.filter((e) => e.kind !== 'sealed');
  const added = singles.filter((e) => e.added?.startsWith(y));
  /** @type {number[]} */
  const months = Array(12).fill(0);
  added.forEach((e) => { months[Number(e.added.slice(5, 7)) - 1] += e.quantity; });
  /** @template {{ price?: number | null }} T @param {T[]} list */
  const byPrice = (list) => [...list].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0] ?? null;

  const history = load(VALUE_HISTORY_KEY, []).filter((/** @type {unknown[]} */ p) => Array.isArray(p) && String(p[0]).startsWith(y));
  const valueNow = owned.reduce((s, e) => s + entryValue(e), 0);
  const valueStart = history.length ? Number(history[0][1]) || 0 : null;

  const rare = added.filter((e) => foilOf(e.rarity) !== 'plain').reduce((s, e) => s + e.quantity, 0);
  const secret = added.filter((e) => foilOf(e.rarity) === 'secret').reduce((s, e) => s + e.quantity, 0);
  const archetype = mostCommon(added.flatMap((e) => Array(e.quantity).fill(e.archetype)));
  const set = mostCommon(added.flatMap((e) => Array(e.quantity).fill(splitCode(e.code)?.prefix)));

  const openings = getOpenings().filter((o) => o.start?.startsWith(y));
  const pulls = openings.flatMap((o) => o.pulls);
  const bestPull = byPrice(pulls);
  const packs = openings.reduce((s, o) => s + (o.packs ?? 0), 0);

  const days = (load(SCAN_DAYS_KEY, []) ?? []).filter((/** @type {unknown} */ d) => String(d).startsWith(y));
  const sales = getSales().filter((s) => s.date?.startsWith(y));
  const profile = getProfile();

  return {
    year,
    cards: added.reduce((s, e) => s + e.quantity, 0),
    entries: added.length,
    months,
    bestMonth: months.indexOf(Math.max(...months)),
    topCard: byPrice(singles),
    topNew: byPrice(added),
    valueNow,
    valueStart,
    rare,
    secret,
    archetype,
    set,
    openings: openings.length,
    packs,
    bestPull,
    scanDays: days.length,
    streak: longestScanStreak(),
    sold: sales.reduce((s, x) => s + x.qty, 0),
    soldFor: sales.reduce((s, x) => s + x.price * x.qty, 0),
    games: profile.games,
    wins: profile.wins,
    rank: RANKS[rankIndex(profile.xp)]?.name ?? '',
    totalCards: singles.reduce((s, e) => s + e.quantity, 0),
  };
}

/* ---------- Folien ---------- */

/** @param {HTMLElement} node @param {number} to @param {(n: number) => string} [format] */
function countUp(node, to, format = (n) => Math.round(n).toLocaleString(LOCALE)) {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (calm) { node.textContent = format(to); return; }
  const start = performance.now();
  /** @param {number} now */
  const step = (now) => {
    const p = Math.min(1, (now - start) / 900);
    node.textContent = format(to * (1 - (1 - p) ** 3));
    if (p < 1 && node.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Format je großer Zahl, damit sie beim Einblenden richtig hochzählt
/** @type {WeakMap<Element, (n: number) => string>} */
const numberFormats = new WeakMap();

/** @param {number} value @param {(n: number) => string} [format] */
function bigNumber(value, format) {
  const n = el('div', '0', { class: 'rc-big' });
  n.dataset.to = String(value);
  if (format) numberFormats.set(n, format);
  return n;
}

// Die Seiten des Rückblicks: [Farbe, gibt es die Seite für dieses Jahr?, Inhalt]
/** @typedef {ReturnType<typeof recapStats>} RecapStats */
/** @type {[string, (st: RecapStats) => unknown, (box: HTMLElement, st: RecapStats) => void][]} */
const RECAP_SLIDES = [
  ['gold', () => true, recapSlideIntro],
  ['blue', (st) => st.cards, recapSlideNewCards],
  ['purple', (st) => recapStar(st)?.price, recapSlideTopCard],
  ['green', (st) => st.valueNow, recapSlideValue],
  ['red', (st) => st.archetype || st.set || st.rare, recapSlideStyle],
  ['orange', (st) => st.openings, recapSlideBoosters],
  ['ice', (st) => st.scanDays || st.games, recapSlideMore],
  ['gold', () => true, recapSlideSummary],
];

/** @param {RecapStats} st */
function recapSlides(st) {
  return RECAP_SLIDES
    .filter(([, shown]) => shown(st))
    .map(([theme, , build]) => ({ theme, build: (/** @type {HTMLElement} */ box) => build(box, st) }));
}

// Die Top-Karte: lieber der wertvollste Neuzugang des Jahres, sonst die wertvollste Karte
/** @param {RecapStats} st */
const recapStar = (st) => (st.topNew?.price ? st.topNew : st.topCard);

/** @param {HTMLElement} box @param {RecapStats} st */
function recapSlideIntro(box, st) {
  box.append(
    el('p', _t('Dein Sammeljahr'), { class: 'rc-kicker' }),
    el('div', String(st.year), { class: 'rc-year' }),
    el('p', _t('Tippe rechts für weiter, links für zurück.'), { class: 'rc-small' }),
  );
}

/** @param {RecapStats} st */
function recapMonthBars(st) {
  const bars = el('div', null, { class: 'rc-bars' });
  const max = Math.max(1, ...st.months);
  st.months.forEach((m, i) => {
    const col = el('div', null, { class: `rc-bar${i === st.bestMonth && m ? ' best' : ''}` });
    const fill = el('span');
    fill.style.transform = `scaleY(${(m / max).toFixed(3)})`;
    fill.style.animationDelay = `${i * 50}ms`;
    col.append(fill, el('small', monthName(i, 'narrow')));
    bars.append(col);
  });
  return bars;
}

/** @param {HTMLElement} box @param {RecapStats} st */
function recapSlideNewCards(box, st) {
  box.append(
    el('p', _t('{0} sind dazugekommen', st.year), { class: 'rc-kicker' }),
    bigNumber(st.cards),
    el('p', st.cards === 1 ? _t('Karte') : _t('Karten'), { class: 'rc-unit' }),
    recapMonthBars(st),
    el('p', st.months[st.bestMonth] ? _t('Am fleißigsten warst du im {0}.', monthName(st.bestMonth)) : '', { class: 'rc-small' }),
  );
}

/** @param {HTMLElement} box @param {RecapStats} st */
function recapSlideTopCard(box, st) {
  const star = recapStar(st);
  const card = el('div', null, { class: 'rc-card' });
  const img = el('img', null, { alt: '' });
  card.append(img);
  entryPictureSrc(star).then((src) => { if (src) img.src = src; else card.classList.add('empty'); });
  box.append(
    el('p', star === st.topNew ? _t('Dein wertvollster Neuzugang') : _t('Deine wertvollste Karte'), { class: 'rc-kicker' }),
    card,
    el('h3', star.name, { class: 'rc-name' }),
    bigNumber(star.price ?? 0, (n) => euro.format(n)),
    el('p', [star.rarity, star.code].filter(Boolean).join(' · '), { class: 'rc-small' }),
  );
}

/** @param {HTMLElement} box @param {RecapStats} st */
function recapSlideValue(box, st) {
  const diff = st.valueStart != null ? st.valueNow - st.valueStart : null;
  const change = diff == null
    ? _t('{0} Karten insgesamt', st.totalCards.toLocaleString(LOCALE))
    : _t('{0}{1} seit dem ersten Eintrag {2}', diff >= 0 ? '▲ +' : '▼ −', euro.format(Math.abs(diff)), st.year);
  const trend = diff == null ? '' : diff >= 0 ? 'up' : 'down';
  box.append(
    el('p', _t('Deine Sammlung ist jetzt wert'), { class: 'rc-kicker' }),
    bigNumber(st.valueNow, (n) => euro.format(n)),
    el('p', change, { class: `rc-unit ${trend}` }),
  );
}

/** @param {HTMLElement} box @param {RecapStats} st */
function recapSlideStyle(box, st) {
  box.append(el('p', _t('Dein Stil'), { class: 'rc-kicker' }));
  const favourite = st.archetype
    ? [_t('Lieblings-Archetyp'), st.archetype[0], _t('{0}× gesammelt', st.archetype[1])]
    : st.set ? [_t('Meistgesammeltes Set'), st.set[0], _t('{0} Karten', st.set[1])] : null;
  if (favourite) {
    const [label, word, count] = favourite;
    box.append(el('p', label, { class: 'rc-small' }), el('div', word, { class: 'rc-word' }), el('p', count, { class: 'rc-small' }));
  }
  if (st.rare) {
    const secret = st.secret ? _t(', davon {0} Secret Rare & Co.', st.secret) : '';
    box.append(withIcon(el('p', _t('{0} glänzende Karten{1}', st.rare, secret), { class: 'rc-unit' }), 'sparkle'));
  }
}

/** @param {HTMLElement} box @param {RecapStats} st */
function recapSlideBoosters(box, st) {
  const best = st.bestPull
    ? _t('Bester Zug: {0}{1}', st.bestPull.name, st.bestPull.price ? ` (${euro.format(st.bestPull.price)})` : '')
    : '';
  box.append(
    el('p', _t('Booster geöffnet'), { class: 'rc-kicker' }),
    bigNumber(st.packs || st.openings),
    el('p', st.packs === 1 ? _t('Packung') : _t('Packungen'), { class: 'rc-unit' }),
    el('p', best, { class: 'rc-small' }),
  );
}

/** @param {HTMLElement} box @param {RecapStats} st */
function recapSlideMore(box, st) {
  box.append(el('p', _t('Und sonst so'), { class: 'rc-kicker' }));
  if (st.scanDays) {
    const streak = _t('Tage gescannt · längste Serie {0} {1}', st.streak, st.streak === 1 ? _t('Tag') : _t('Tage'));
    box.append(bigNumber(st.scanDays), el('p', streak, { class: 'rc-unit' }));
  }
  if (st.games) box.append(withIcon(el('p', _t('Quartett: {0} Siege in {1} Partien · Rang {2}', st.wins, st.games, st.rank), { class: 'rc-small' }), 'dice'));
  if (st.sold) box.append(withIcon(el('p', _t('{0} Karten für {1} verkauft', st.sold, euro.format(st.soldFor)), { class: 'rc-small' }), 'euro'));
}

/** @param {HTMLElement} box @param {RecapStats} st */
function recapSlideSummary(box, st) {
  const star = recapStar(st);
  const lines = [
    st.cards ? [`${st.cards.toLocaleString(LOCALE)}`, _t('neue Karten')] : null,
    st.valueNow ? [euro.format(st.valueNow), _t('Sammlungswert')] : null,
    star?.price ? [star.name, _t('Top-Karte · {0}', euro.format(star.price))] : null,
    st.openings ? [String(st.packs || st.openings), _t('Booster')] : null,
  ].filter(present);
  const list = el('div', null, { class: 'rc-summary' });
  lines.forEach(([a, b]) => {
    const row = el('div');
    row.append(el('strong', a), el('span', b));
    list.append(row);
  });
  const share = withIcon(el('button', _t('Als Bild teilen'), { type: 'button', class: 'primary rc-share' }), 'share');
  share.addEventListener('click', (event) => { event.stopPropagation(); shareRecapImage(st, star); });
  box.append(el('p', _t('Das war {0}', st.year), { class: 'rc-kicker' }), list, share,
    el('p', _t('Auf ein starkes nächstes Sammeljahr!'), { class: 'rc-small' }));
}

/* ---------- Story-Ansicht ---------- */

export const Recap = (() => {
  /** @type {ReturnType<typeof recapSlides>} */
  let slides = [];
  let index = 0;
  let timer = 0;
  /** @type {ReturnType<typeof recapStats> | null} */
  let stats = null;
  const DURATION = 6000;

  /** @param {number} i */
  function show(i) {
    index = Math.max(0, Math.min(slides.length - 1, i));
    const slide = slides[index];
    els.recap.dataset.theme = slide.theme;
    const box = el('div', null, { class: 'rc-slide' });
    slide.build(box);
    els.recapBody.replaceChildren(box);
    $$('.rc-big', box).forEach((n) => countUp(n, Number(n.dataset.to), numberFormats.get(n)));
    els.recapProgress.replaceChildren(...slides.map((_, k) => {
      const seg = el('span', null, { class: k < index ? 'done' : k === index ? 'now' : '' });
      seg.append(el('i'));
      return seg;
    }));
    clearTimeout(timer);
    if (index < slides.length - 1) timer = setTimeout(() => show(index + 1), DURATION);
  }

  function open(year = recapYear()) {
    stats = recapStats(year);
    slides = recapSlides(stats);
    save(RECAP_SEEN_KEY, year);
    renderRecapBanner();
    if (typeof els.recap.showModal === 'function') els.recap.showModal();
    else els.recap.setAttribute('open', '');
    show(0);
  }

  function close() {
    clearTimeout(timer);
    if (els.recap.open) els.recap.close();
  }

  function init() {
    els.recapClose.addEventListener('click', (event) => { event.stopPropagation(); close(); });
    els.recap.addEventListener('close', () => clearTimeout(timer));
    els.recapBody.addEventListener('click', (event) => {
      if (targetClosest(event, 'button')) return;
      const left = event.clientX < window.innerWidth * 0.33;
      if (left) show(index - 1);
      else if (index < slides.length - 1) show(index + 1);
    });
    // Gedrückt halten pausiert (wie bei Stories)
    els.recapBody.addEventListener('pointerdown', () => { clearTimeout(timer); els.recap.classList.add('paused'); });
    const resume = () => {
      els.recap.classList.remove('paused');
      clearTimeout(timer);
      if (els.recap.open && index < slides.length - 1) timer = setTimeout(() => show(index + 1), DURATION / 2);
    };
    els.recapBody.addEventListener('pointerup', resume);
    els.recapBody.addEventListener('pointercancel', resume);
    els.recapOpen.addEventListener('click', () => open());
    els.recapBannerOpen.addEventListener('click', () => open());
    els.recapBannerClose.addEventListener('click', () => {
      save(RECAP_SEEN_KEY, recapYear());
      renderRecapBanner();
    });
    Events.on('collection:changed', renderRecapBanner);
    renderRecapBanner();
  }

  return { open, close, init, get stats() { return stats; }, get index() { return index; }, get count() { return slides.length; } };
})();

// Hinweis oben in der Sammlung: im Dezember/Januar, bis man ihn angesehen hat
export function renderRecapBanner() {
  const year = recapYear();
  const show = recapSeason() && load(RECAP_SEEN_KEY, null) !== year && getCollection().length > 0;
  els.recapBanner.hidden = !show;
  setIconText(els.recapBannerTitle, 'sparkle', _t('Dein Sammeljahr {0} ist da', year));
  els.recapOpenYear.textContent = String(year);
}

/* ---------- Teilen als Bild ---------- */

/** @param {RecapStats} st @param {ReturnType<typeof recapStar>} star */
export async function recapImage(st, star) {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1920;
  const g = ctx2d(c);
  drawRecapHeader(g, st.year);
  let y = 520;
  if (star?.price) y = await drawStarCard(g, star, y);
  const rows = [
    st.cards ? [st.cards.toLocaleString(LOCALE), _t('neue Karten')] : null,
    st.valueNow ? [euro.format(st.valueNow), _t('Sammlungswert')] : null,
    star?.price ? [euro.format(star.price), star.name] : null,
    st.openings ? [String(st.packs || st.openings), _t('Booster geöffnet')] : null,
    st.games ? [String(st.wins), _t('Quartett-Siege')] : null,
  ].filter(present).slice(0, star?.price ? 3 : 5);
  rows.forEach(([big, label]) => {
    g.fillStyle = '#f3ead7';
    g.font = '700 84px Georgia, serif';
    g.fillText(big, 540, y);
    g.fillStyle = '#b6a789';
    g.font = '500 40px system-ui, sans-serif';
    g.fillText(label.length > 34 ? `${label.slice(0, 33)}…` : label, 540, y + 56);
    y += 170;
  });
  g.fillStyle = '#8a7a5c';
  g.font = '500 34px system-ui, sans-serif';
  g.fillText('YGO Scanner', 540, 1860);
  return c;
}

// dunkler Hintergrund, „MEIN SAMMELJAHR“ und die Jahreszahl in Gold
/** @param {CanvasRenderingContext2D} g @param {number} year */
function drawRecapHeader(g, year) {
  const bg = g.createRadialGradient(540, 700, 100, 540, 900, 1200);
  bg.addColorStop(0, '#3a2a12');
  bg.addColorStop(0.6, '#140d06');
  bg.addColorStop(1, '#050302');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1080, 1920);
  const gold = g.createLinearGradient(200, 0, 880, 0);
  gold.addColorStop(0, '#8a6420');
  gold.addColorStop(0.4, '#f3d27a');
  gold.addColorStop(0.7, '#c9952f');
  gold.addColorStop(1, '#fff1b8');
  g.textAlign = 'center';
  g.fillStyle = '#cdbf9f';
  g.font = '600 44px Georgia, serif';
  g.fillText(_t('MEIN SAMMELJAHR'), 540, 190);
  g.fillStyle = gold;
  g.font = '700 220px Georgia, serif';
  g.fillText(String(year), 540, 400);
}

// Bild der wertvollsten neuen Karte mit Schatten; liefert, wo es darunter weitergeht
/** @param {CanvasRenderingContext2D} g @param {NonNullable<ReturnType<typeof recapStar>>} star @param {number} y */
async function drawStarCard(g, star, y) {
  const src = await entryPictureSrc(star);
  const img = src ? await loadPicture(src) : null;
  if (!img) return y;
  const w = 420;
  const h = Math.round(w * 86 / 59);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 50;
  g.shadowOffsetY = 20;
  roundRect(g, 540 - w / 2, y, w, h, 18);
  g.clip();
  g.drawImage(img, 540 - w / 2, y, w, h);
  g.restore();
  return y + h + 130;
}

/** @param {RecapStats} st @param {ReturnType<typeof recapStar>} star */
async function shareRecapImage(st, star) {
  const canvas = await recapImage(st, star);
  await shareCanvas(canvas, `sammeljahr-${st.year}.png`, _t('Mein Sammeljahr {0}', st.year), _t('Jahresrückblick teilen'));
}
