/* =========================================================
   YGO Scanner – js/collector.js
   Sammler-Level und Sammler-Orden – gedacht auch für riesige Sammlungen:
   - Sammelpunkte aus der Sammlung (Karten, verschiedene Karten, Wert,
     komplette Sets, Erstauflagen, Seltenheiten, Booster, Ziele …)
   - Level ohne Obergrenze; je höher, desto mehr Punkte braucht das nächste
   - Sammler-Ränge alle paar Level, jeder mit eigenem Orden
   - Sammler-Orden in Stufen (z. B. 100 … 100.000 Karten)
   ========================================================= */

import { _t, LOCALE } from './i18n.js';
import { el, els, Events, load, save } from './core.js';
import { normalizeName } from './price.js';
import { entryValue, getCollection, WISHLIST } from './collection.js';
import { showToast } from './ui.js';
import { foilOf } from './cardview.js';
import { splitCode } from './binder.js';
import { euroWhole, getGoals } from './goals.js';
import { medalBadge, medalItem } from './medals.js';
import { cs, longestScanStreak } from './sleeves.js';
import { getOpenings } from './boosters.js';

const COLLECTOR_KEY = 'ygo.collectorLevel'; // zuletzt gefeiertes Level

/* ---------- Kennzahlen ---------- */

let collectorCache = null;
let collectorCacheAt = 0;

// Nach Änderungen an Sammlung oder Zielen neu rechnen
export const invalidateCollectorStats = () => { collectorCache = null; };

export function collectorStats() {
  if (collectorCache && Date.now() - collectorCacheAt < 1500) return collectorCache;
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const singles = owned.filter((e) => e.kind !== 'sealed');
  const qty = (list) => list.reduce((s, e) => s + e.quantity, 0);
  const rarity = (re) => qty(singles.filter((e) => re.test(e.rarity ?? '')));
  collectorCache = {
    cards: qty(singles),
    distinct: new Set(singles.map((e) => (e.cardId != null ? `id:${e.cardId}` : `n:${normalizeName(e.name)}`))).size,
    value: owned.reduce((s, e) => s + entryValue(e), 0),
    setsStarted: new Set(singles.map((e) => splitCode(e.code)?.prefix).filter(Boolean)).size,
    setsComplete: cs().sets,
    firstEd: qty(singles.filter((e) => e.edition === 'first')),
    checked: singles.filter((e) => e.grading).length,
    psa10: singles.filter((e) => e.grading?.ceiling === 10 || (e.gradeCompany && Number(e.grade) >= 10)).length,
    langs: new Set(singles.map((e) => e.language)).size,
    secret: qty(singles.filter((e) => foilOf(e.rarity) === 'secret')),
    prestige: rarity(/ghost|starlight|quarter century|collector'?s rare/i),
    sealed: qty(owned.filter((e) => e.kind === 'sealed')),
    openings: getOpenings().length,
    streak: longestScanStreak(),
    goals: getGoals().filter((g) => g.done).length,
  };
  collectorCacheAt = Date.now();
  return collectorCache;
}

/* ---------- Sammelpunkte und Level ---------- */

// Woher die Punkte kommen: [Kennzahl, Punkte je Einheit, Beschriftung]
const COLLECTOR_XP = [
  ['cards', 1, () => _t('je Karte')],
  ['distinct', 4, () => _t('je verschiedene Karte')],
  ['value', 2, () => _t('je Euro Sammlungswert')],
  ['setsComplete', 300, () => _t('je komplettes Set')],
  ['setsStarted', 20, () => _t('je begonnenes Set')],
  ['firstEd', 3, () => _t('je Erstauflage')],
  ['checked', 10, () => _t('je geprüfte Karte')],
  ['prestige', 50, () => _t('je Ghost-, Starlight- oder Quarter-Century-Karte')],
  ['openings', 15, () => _t('je geöffneter Booster')],
  ['goals', 150, () => _t('je erreichtes Sammelziel')],
  ['streak', 10, () => _t('je Tag der längsten Scan-Serie')],
];

function collectorXp(stats = collectorStats()) {
  const parts = COLLECTOR_XP.map(([key, per, label]) => ({ key, label: label(), count: Math.floor(stats[key]), xp: Math.floor(stats[key]) * per }));
  return { total: parts.reduce((s, p) => s + p.xp, 0), parts };
}

// Level n braucht insgesamt 40·(n−1)² Punkte: Level 10 = 3.240, Level 50 = 96.040, Level 100 = 392.040
const LEVEL_STEP = 40;
export const xpForLevel = (level) => LEVEL_STEP * (level - 1) ** 2;
export const levelForXp = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / LEVEL_STEP)) + 1;

// Sammler-Ränge: ab Level … (jeder mit eigenem Orden)
const COLLECTOR_RANKS = [
  { level: 1, name: _t('Kartenneuling'), icon: '🌱', design: { shape: 'round', metal: 'bronze', enamel: 'green', ribbon: 'forest' } },
  { level: 5, name: _t('Sammler'), icon: '📦', design: { shape: 'round', metal: 'silver', enamel: 'blue', ribbon: 'ocean' } },
  { level: 10, name: _t('Ordnerhüter'), icon: '📒', design: { shape: 'hex', metal: 'silver', enamel: 'red', ribbon: 'crimson' } },
  { level: 15, name: _t('Setjäger'), icon: '🗺️', design: { shape: 'shield', metal: 'silver', enamel: 'teal', ribbon: 'ocean' } },
  { level: 20, name: _t('Archivar'), icon: '🗄️', design: { shape: 'shield', metal: 'gold', enamel: 'black', ribbon: 'night' } },
  { level: 30, name: _t('Kurator'), icon: '🏛️', design: { shape: 'star5', metal: 'gold', enamel: 'purple', ribbon: 'violet' } },
  { level: 40, name: _t('Schatzmeister'), icon: '💰', design: { shape: 'star8', metal: 'gold', enamel: 'green', ribbon: 'forest' } },
  { level: 50, name: _t('Großsammler'), icon: '💎', design: { shape: 'cross', metal: 'platinum', enamel: 'lapis', ribbon: 'royal' } },
  { level: 60, name: _t('Museumsdirektor'), icon: '🖼️', design: { shape: 'laurel', metal: 'platinum', enamel: 'red', ribbon: 'tricolor' } },
  { level: 75, name: _t('Hüter der Millenniumsschätze'), icon: '👁️', design: { shape: 'sun', metal: 'gold', enamel: 'lapis', ribbon: 'pharaoh' } },
  { level: 90, name: _t('Ewiger Sammler'), icon: '♾️', design: { shape: 'sun', metal: 'rose', enamel: 'purple', ribbon: 'violet' } },
  { level: 100, name: _t('Kartengott'), icon: '🌌', design: { shape: 'sun', metal: 'obsidian', enamel: 'lapis', ribbon: 'rainbow' } },
];

function collectorRank(level) {
  return [...COLLECTOR_RANKS].reverse().find((r) => level >= r.level) ?? COLLECTOR_RANKS[0];
}

export function collectorProgress(stats = collectorStats()) {
  const xp = collectorXp(stats);
  const level = levelForXp(xp.total);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  const rank = collectorRank(level);
  const nextRank = COLLECTOR_RANKS.find((r) => r.level > level) ?? null;
  return { ...xp, level, from, to, pct: Math.round(((xp.total - from) / (to - from)) * 100), rank, nextRank };
}

/* ---------- Sammler-Orden (in Stufen) ---------- */

const fmtInt = (n) => n.toLocaleString(LOCALE);
const MEDAL_TIER_METALS = ['bronze', 'silver', 'gold', 'platinum', 'rose', 'obsidian'];

// [Kennzahl, Symbol, Form, Emaille, Band, Stufen, Beschriftung]
const COLLECTOR_MEDALS = [
  ['cards', '🃏', 'round', 'blue', 'royal', [1, 100, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000],
    (n) => (n === 1 ? _t('Erste Karte') : _t('{0} Karten', fmtInt(n)))],
  ['distinct', '🔢', 'hex', 'teal', 'ocean', [100, 500, 1000, 2500, 5000, 10000], (n) => _t('{0} verschiedene Karten', fmtInt(n))],
  ['value', '💰', 'round', 'green', 'forest', [100, 1000, 2500, 5000, 10000, 25000, 50000, 100000],
    (n) => _t('Sammlung über {0}', euroWhole.format(n))],
  ['setsComplete', '🏆', 'star5', 'red', 'crimson', [1, 5, 10, 25, 50, 100], (n) => (n === 1 ? _t('Erstes komplettes Set') : _t('{0} komplette Sets', n))],
  ['setsStarted', '🗺️', 'star8', 'teal', 'ocean', [10, 50, 100, 250, 500], (n) => _t('{0} Sets begonnen', n)],
  ['firstEd', '🥇', 'star5', 'orange', 'sand', [10, 50, 250, 1000], (n) => _t('{0}× 1. Auflage', fmtInt(n))],
  ['checked', '🔍', 'shield', 'blue', 'tricolor', [5, 25, 100, 500], (n) => _t('{0} Karten geprüft', n)],
  ['psa10', '👑', 'cross', 'red', 'crimson', [1, 10, 50], (n) => (n === 1 ? _t('Kandidat für PSA 10') : _t('{0} Kandidaten für PSA 10', n))],
  ['langs', '🌍', 'hex', 'teal', 'rainbow', [3, 5, 6], (n) => _t('{0} Sprachen', n)],
  ['secret', '✨', 'star8', 'purple', 'violet', [10, 100, 500, 2500], (n) => _t('{0} Secret-Raritäten', fmtInt(n))],
  ['prestige', '👻', 'sun', 'white', 'night', [1, 10, 50, 250], (n) => _t('{0} Ghost-/Starlight-Karten', n)],
  ['sealed', '📦', 'shield', 'orange', 'sand', [1, 10, 50, 250], (n) => _t('{0} versiegelte Produkte', n)],
  ['openings', '🎁', 'round', 'purple', 'violet', [10, 50, 250, 1000], (n) => _t('{0} Booster geöffnet', fmtInt(n))],
  ['streak', '🔥', 'sun', 'orange', 'ember', [7, 30, 100, 365], (n) => _t('{0} Tage am Stück gescannt', n)],
  ['goals', '🎯', 'round', 'red', 'crimson', [1, 5, 25, 100], (n) => (n === 1 ? _t('Erstes Sammelziel erreicht') : _t('{0} Sammelziele erreicht', n))],
];

export function tierDesign(shape, enamel, ribbon, tier, tiers) {
  const step = Math.min(MEDAL_TIER_METALS.length - 1, Math.floor((tier / Math.max(1, tiers - 1)) * (MEDAL_TIER_METALS.length - 1)));
  const top = tier === tiers - 1 && tiers > 2;
  return { shape: top ? 'laurel' : shape, metal: MEDAL_TIER_METALS[step], enamel, ribbon };
}

// Alle Sammler-Orden; je Kennzahl die erreichten Stufen und die nächste offene
export function collectorMedals(stats = collectorStats(), { all = false } = {}) {
  const out = [];
  COLLECTOR_MEDALS.forEach(([key, icon, shape, enamel, ribbon, tiers, label]) => {
    const have = stats[key];
    tiers.forEach((n, tier) => {
      const done = have >= n;
      const firstOpen = !done && (tier === 0 || have >= tiers[tier - 1]);
      if (!all && !done && !firstOpen) return; // spätere Stufen erst zeigen, wenn die vorige erreicht ist
      out.push({
        key: `col:${key}:${n}`, icon, label: label(n), done,
        need: done ? label(n) : _t('{0} von {1}', fmtInt(Math.floor(have)), fmtInt(n)),
        design: tierDesign(shape, enamel, ribbon, tier, tiers.length),
      });
    });
  });
  return out;
}

/* ---------- Anzeige im Fortschritt ---------- */

export function renderCollector() {
  if (!els.collectorBox) return;
  const p = collectorProgress();
  els.collectorMedal.replaceChildren(medalBadge(p.rank.design, p.rank.icon, 'collector-medal'));
  els.collectorLevel.textContent = _t('Sammler-Level {0}', p.level);
  els.collectorRank.textContent = p.rank.name;
  els.collectorBar.style.setProperty('--pct', `${p.pct}%`);
  els.collectorBar.setAttribute('aria-valuenow', String(p.pct));
  els.collectorXp.textContent = _t('{0} / {1} Sammelpunkte bis Level {2}', fmtInt(p.total), fmtInt(p.to), p.level + 1);
  els.collectorNext.textContent = p.nextRank
    ? _t('Nächster Rang: {0} {1} ab Level {2}', p.nextRank.icon, p.nextRank.name, p.nextRank.level)
    : _t('Höchster Rang erreicht – die Level gehen trotzdem weiter.');
  els.collectorParts.replaceChildren(...p.parts.filter((part) => part.xp > 0).sort((a, b) => b.xp - a.xp).map((part) => {
    const li = el('li');
    li.append(el('span', `${fmtInt(part.count)} × ${part.label}`), el('strong', `+${fmtInt(part.xp)}`));
    return li;
  }));
  const ranks = el('ul', null, { class: 'badges medals' });
  COLLECTOR_RANKS.forEach((r) => ranks.append(medalItem({
    key: `crank:${r.level}`, design: r.design, icon: r.icon, label: r.name, need: _t('ab Level {0}', r.level), done: p.level >= r.level,
  })));
  els.collectorRanks.replaceChildren(ranks);
}

// Neuen Sammler-Rang feiern (still beim ersten Mal). Einzelne Level zeigt der Fortschritt –
// bei kleinen Sammlungen kämen sonst ständig Meldungen.
function checkCollectorLevel() {
  const p = collectorProgress();
  const before = load(COLLECTOR_KEY, null);
  save(COLLECTOR_KEY, p.level);
  if (!els.progressView.hidden) renderCollector();
  if (before == null || p.level <= before || collectorRank(before).level === p.rank.level) return;
  navigator.vibrate?.([30, 50, 30, 50, 90]);
  showToast(_t('Neuer Sammler-Rang: {0} {1} (Level {2})', p.rank.icon, p.rank.name, p.level), { icon: 'medal' });
}

let collectorTimer = null;
export function initCollector() {
  if (!els.collectorBox) return;
  Events.on('collection:changed', () => {
    invalidateCollectorStats();
    clearTimeout(collectorTimer);
    collectorTimer = setTimeout(checkCollectorLevel, 3500); // nach anderen Meldungen (Freischaltungen, Ziele)
  });
  checkCollectorLevel();
}
