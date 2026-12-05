import { _t } from './i18n.js';

// Ränge (nach Punkten) und Gegnerstufen des Kartenspiels

export const RANKS = [
  { name: _t('Neuling'), xp: 0, icon: '🌱' },
  { name: _t('Lehrling'), xp: 150, icon: '📘' },
  { name: _t('Duellant'), xp: 300, icon: '⚔️' },
  { name: _t('Veteran'), xp: 600, icon: '🗡️' },
  { name: 'Elite-Duellant', xp: 1000, icon: '🛡️' },
  { name: _t('Champion'), xp: 1700, icon: '🏆' },
  { name: 'Duell-Meister', xp: 2500, icon: '🔥' },
  { name: _t('Großmeister'), xp: 3700, icon: '💠' },
  { name: _t('König der Spiele'), xp: 5000, icon: '👑' },
  { name: _t('Legende'), xp: 7500, icon: '🌟' },
  { name: _t('Pharao'), xp: 10000, icon: '☥' },
  { name: 'Himmelsdrache', xp: 15000, icon: '🐲' },
  { name: 'Duellgott', xp: 22000, icon: '⚡' },
  { name: 'Millenniums-Hüter', xp: 32000, icon: '👁️' },
  { name: 'Ewiger Pharao', xp: 50000, icon: '🌌' },
].map((r) => ({ ...r, key: r.name, name: _t(r.name) })); // key = deutscher Name, name = Anzeige
/** @param {string} key  deutscher Rangname */
export const rankAt = (key) => RANKS.findIndex((r) => r.key === key);

// Gegnerstufen: zufällige Wertwahl, „bessere“ Stapel, Punkte-Multiplikator, nötiger Rang
export const DIFFICULTY = [
  { label: _t('Leicht'), randomStat: 0.4, steal: 0, xpMult: 1, minRank: 0 },
  { label: _t('Normal'), randomStat: 0.2, steal: 0, xpMult: 1.2, minRank: rankAt('Duellant') },
  { label: _t('Stark'), randomStat: 0.1, steal: 0.25, xpMult: 1.5, minRank: rankAt('Elite-Duellant') },
  { label: _t('Meister'), randomStat: 0, steal: 0.4, xpMult: 2, minRank: rankAt('Duell-Meister') },
  { label: _t('König'), randomStat: 0, steal: 0.55, xpMult: 2.5, minRank: rankAt('König der Spiele') },
  { label: _t('Pharao'), randomStat: 0, steal: 0.7, xpMult: 3, minRank: rankAt('Pharao') },
];

/** @param {number} xp */
export function rankIndex(xp) {
  let index = 0;
  RANKS.forEach((r, i) => { if (xp >= r.xp) index = i; });
  return index;
}

/** @param {number} xp */
export function rankProgress(xp) {
  const i = rankIndex(xp);
  const next = RANKS[i + 1];
  if (!next) return { rank: RANKS[i], index: i, next: null, pct: 100, text: _t('{0} Punkte – höchster Rang!', xp) };
  const pct = Math.round(((xp - RANKS[i].xp) / (next.xp - RANKS[i].xp)) * 100);
  return { rank: RANKS[i], index: i, next, pct, text: _t('{0} / {1} Punkte bis {2} {3}', xp, next.xp, next.icon, next.name) };
}

/** @param {string} name @returns {(p: Profile) => boolean} */
export const atRank = (name) => (p) => rankIndex(p.xp) >= rankAt(name);
