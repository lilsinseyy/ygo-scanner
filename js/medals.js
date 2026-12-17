import { _t } from './i18n.js';
import { el, targetClosest } from './core.js';
import { withIcon } from './icons.js';

// Metalle: dunkel → mittel → Glanz → mittel (für Verläufe)
/** @type {Record<string, string[]>} */
const MEDAL_METALS = {
  bronze: ['#4a2810', '#a5622c', '#f2b77c', '#7a4520'],
  silver: ['#4d5157', '#b5bac1', '#f7f9fb', '#7c8188'],
  gold: ['#6a470e', '#d3a034', '#fff1b5', '#9c7020'],
  platinum: ['#56606e', '#cdd6e2', '#ffffff', '#8a97a8'],
  rose: ['#5e2a26', '#c27a6a', '#ffd9cc', '#8e4f45'],
  obsidian: ['#020203', '#25252e', '#7a7a92', '#111117'],
};

/** @type {Record<string, string[]>} */
const MEDAL_ENAMEL = {
  red: ['#ff6b6b', '#b3202b', '#5c0c12'],
  blue: ['#6fa0ff', '#1f4fa8', '#0b2350'],
  green: ['#6fe3a0', '#1f7a4a', '#0a3a21'],
  purple: ['#c08cff', '#5b2a8c', '#2a0f45'],
  teal: ['#7ff0e8', '#178a85', '#06403d'],
  orange: ['#ffc277', '#d66a12', '#6a2e05'],
  black: ['#6a6a78', '#1c1c24', '#050507'],
  white: ['#ffffff', '#e8e1d0', '#a89f8a'],
  lapis: ['#7fa8ff', '#1b3a9c', '#081a4f'],
};

// Ordensbänder: Streifen von links nach rechts
/** @type {Record<string, string[]>} */
const RIBBONS = {
  royal: ['#1f4fa8', '#f3d27a', '#1f4fa8'],
  crimson: ['#9c1c28', '#f5f1e6', '#9c1c28'],
  forest: ['#1f6a3f', '#f3d27a', '#1f6a3f'],
  violet: ['#4a1f78', '#f3d27a', '#4a1f78'],
  ocean: ['#14707a', '#f5f1e6', '#14707a'],
  ember: ['#7a1f0a', '#f08a1c', '#7a1f0a'],
  night: ['#15151c', '#c9952f', '#15151c'],
  rainbow: ['#d33', '#f2b632', '#2a9d4a', '#2f6fd1', '#7b3fc4'],
  tricolor: ['#1f4fa8', '#f5f1e6', '#9c1c28'],
  sand: ['#8a6420', '#f3e6c4', '#8a6420'],
  pharaoh: ['#1b3a9c', '#f3d27a', '#1b3a9c', '#f3d27a', '#1b3a9c'],
};

/* Entwürfe. shape: round | hex | star5 | star8 | sun | cross | shield | laurel */
/** Zierde: crown (Krone statt Öse), wings (Flügel), halo (Strahlenkranz)
 * @typedef {{ shape: string, metal: string, enamel: string, ribbon: string, icon?: string, deco?: string[] }} MedalDesign */
/** @type {Record<string, MedalDesign>} */
export const MEDAL_DESIGNS = {
  // Sammlung
  first: { shape: 'round', metal: 'bronze', enamel: 'blue', ribbon: 'royal' },
  c100: { shape: 'hex', metal: 'silver', enamel: 'green', ribbon: 'forest' },
  c500: { shape: 'laurel', metal: 'gold', enamel: 'purple', ribbon: 'violet' },
  sets10: { shape: 'star8', metal: 'silver', enamel: 'teal', ribbon: 'ocean' },
  v100: { shape: 'round', metal: 'gold', enamel: 'green', ribbon: 'forest' },
  v1000: { shape: 'sun', metal: 'platinum', enamel: 'lapis', ribbon: 'royal' },
  first10: { shape: 'star5', metal: 'gold', enamel: 'red', ribbon: 'crimson' },
  graded5: { shape: 'shield', metal: 'silver', enamel: 'blue', ribbon: 'tricolor' },
  psa10: { shape: 'cross', metal: 'gold', enamel: 'red', ribbon: 'crimson' },
  lang3: { shape: 'hex', metal: 'bronze', enamel: 'teal', ribbon: 'rainbow' },
  goal1: { shape: 'round', metal: 'silver', enamel: 'red', ribbon: 'crimson' },
  // Spiel
  win1: { shape: 'cross', metal: 'bronze', enamel: 'red', ribbon: 'crimson' },
  win10: { shape: 'cross', metal: 'silver', enamel: 'red', ribbon: 'crimson' },
  win50: { shape: 'cross', metal: 'gold', enamel: 'red', ribbon: 'royal' },
  perfect: { shape: 'star8', metal: 'platinum', enamel: 'white', ribbon: 'royal' },
  counter: { shape: 'shield', metal: 'bronze', enamel: 'purple', ribbon: 'violet' },
  cheap: { shape: 'round', metal: 'bronze', enamel: 'orange', ribbon: 'sand' },
  streak5: { shape: 'sun', metal: 'bronze', enamel: 'orange', ribbon: 'ember' },
  ace: { shape: 'star5', metal: 'silver', enamel: 'black', ribbon: 'night' },
  missions10: { shape: 'hex', metal: 'silver', enamel: 'green', ribbon: 'forest' },
  weekly: { shape: 'round', metal: 'silver', enamel: 'blue', ribbon: 'ocean' },
  titles5: { shape: 'laurel', metal: 'silver', enamel: 'teal', ribbon: 'tricolor' },
  king: { shape: 'sun', metal: 'gold', enamel: 'purple', ribbon: 'violet', deco: ['crown'] },
  pharaoh: { shape: 'sun', metal: 'gold', enamel: 'lapis', ribbon: 'pharaoh', deco: ['crown', 'halo'] },
  win100: { shape: 'cross', metal: 'platinum', enamel: 'red', ribbon: 'royal' },
  win250: { shape: 'cross', metal: 'obsidian', enamel: 'red', ribbon: 'pharaoh' },
  perfect10: { shape: 'star8', metal: 'gold', enamel: 'white', ribbon: 'tricolor' },
  streak10: { shape: 'sun', metal: 'silver', enamel: 'orange', ribbon: 'ember' },
  streak25: { shape: 'sun', metal: 'gold', enamel: 'red', ribbon: 'ember' },
  missions50: { shape: 'hex', metal: 'gold', enamel: 'green', ribbon: 'forest' },
  counter10: { shape: 'shield', metal: 'silver', enamel: 'purple', ribbon: 'violet' },
  draw: { shape: 'round', metal: 'silver', enamel: 'white', ribbon: 'sand' },
  legend: { shape: 'laurel', metal: 'gold', enamel: 'lapis', ribbon: 'royal', deco: ['crown'] },
  // Titel
  't:rookie': { shape: 'round', metal: 'bronze', enamel: 'green', ribbon: 'forest', icon: '🐣' },
  't:dragon': { shape: 'star8', metal: 'gold', enamel: 'red', ribbon: 'ember', icon: '🐉' },
  't:spellcaster': { shape: 'star5', metal: 'silver', enamel: 'purple', ribbon: 'violet', icon: '🔮' },
  't:warrior': { shape: 'cross', metal: 'silver', enamel: 'red', ribbon: 'crimson', icon: '⚔️' },
  't:fiend': { shape: 'shield', metal: 'obsidian', enamel: 'red', ribbon: 'night', icon: '😈' },
  't:machine': { shape: 'hex', metal: 'silver', enamel: 'black', ribbon: 'night', icon: '⚙️' },
  't:beast': { shape: 'shield', metal: 'bronze', enamel: 'green', ribbon: 'forest', icon: '🐺' },
  't:spells': { shape: 'star8', metal: 'silver', enamel: 'teal', ribbon: 'ocean', icon: '✨' },
  't:traps': { shape: 'hex', metal: 'rose', enamel: 'purple', ribbon: 'violet', icon: '🪤' },
  't:bargain': { shape: 'round', metal: 'bronze', enamel: 'orange', ribbon: 'sand', icon: '🪙' },
  't:price': { shape: 'round', metal: 'gold', enamel: 'green', ribbon: 'forest', icon: '💶' },
  't:stars': { shape: 'star5', metal: 'platinum', enamel: 'lapis', ribbon: 'royal', icon: '⭐' },
  't:wall': { shape: 'shield', metal: 'silver', enamel: 'blue', ribbon: 'royal', icon: '🧱' },
  't:attack': { shape: 'sun', metal: 'gold', enamel: 'orange', ribbon: 'ember', icon: '⚡', deco: ['wings'] },
  't:flawless': { shape: 'star8', metal: 'platinum', enamel: 'white', ribbon: 'tricolor', icon: '🛡️' },
  't:streak': { shape: 'sun', metal: 'rose', enamel: 'red', ribbon: 'ember', icon: '🔥' },
  't:missions': { shape: 'laurel', metal: 'bronze', enamel: 'blue', ribbon: 'royal', icon: '📜' },
  't:veteran': { shape: 'laurel', metal: 'gold', enamel: 'black', ribbon: 'night', icon: '🎖️' },
  't:pharaoh': { shape: 'sun', metal: 'gold', enamel: 'lapis', ribbon: 'pharaoh', icon: '☥', deco: ['crown'] },
  't:eternal': { shape: 'sun', metal: 'obsidian', enamel: 'purple', ribbon: 'rainbow', icon: '🌌', deco: ['halo'] },
  't:archivist': { shape: 'shield', metal: 'gold', enamel: 'black', ribbon: 'night', icon: '🗄️' },
  't:hoarder': { shape: 'hex', metal: 'platinum', enamel: 'orange', ribbon: 'sand', icon: '⛰️' },
  't:treasurer': { shape: 'star8', metal: 'gold', enamel: 'green', ribbon: 'forest', icon: '💰' },
  't:completist': { shape: 'star5', metal: 'platinum', enamel: 'red', ribbon: 'crimson', icon: '🏆' },
  't:ghost': { shape: 'sun', metal: 'silver', enamel: 'white', ribbon: 'night', icon: '👻' },
  't:polyglot': { shape: 'hex', metal: 'gold', enamel: 'teal', ribbon: 'rainbow', icon: '🌍' },
  't:firsted': { shape: 'star5', metal: 'gold', enamel: 'orange', ribbon: 'sand', icon: '🥇' },
  't:packrat': { shape: 'round', metal: 'rose', enamel: 'purple', ribbon: 'violet', icon: '🎁' },
  't:relentless': { shape: 'sun', metal: 'rose', enamel: 'orange', ribbon: 'ember', icon: '🔥' },
  't:curator': { shape: 'star5', metal: 'gold', enamel: 'purple', ribbon: 'violet', icon: '🏛️' },
  't:cardgod': { shape: 'sun', metal: 'obsidian', enamel: 'lapis', ribbon: 'rainbow', icon: '🌌', deco: ['halo'] },
  't:zombie': { shape: 'shield', metal: 'obsidian', enamel: 'green', ribbon: 'night', icon: '🧟' },
  't:fairy': { shape: 'star8', metal: 'platinum', enamel: 'white', ribbon: 'royal', icon: '🧚', deco: ['wings'] },
  't:deep': { shape: 'round', metal: 'silver', enamel: 'teal', ribbon: 'ocean', icon: '🌊' },
  't:pyro': { shape: 'sun', metal: 'bronze', enamel: 'red', ribbon: 'ember', icon: '🔥' },
  't:thunder': { shape: 'star5', metal: 'gold', enamel: 'lapis', ribbon: 'night', icon: '🌩️', deco: ['wings'] },
  't:rock': { shape: 'hex', metal: 'bronze', enamel: 'black', ribbon: 'sand', icon: '🪨' },
  't:nature': { shape: 'laurel', metal: 'bronze', enamel: 'green', ribbon: 'forest', icon: '🌿' },
  't:primeval': { shape: 'shield', metal: 'bronze', enamel: 'orange', ribbon: 'forest', icon: '🦖' },
  't:mind': { shape: 'star8', metal: 'silver', enamel: 'purple', ribbon: 'violet', icon: '🧠' },
  't:immaculate': { shape: 'star8', metal: 'gold', enamel: 'white', ribbon: 'pharaoh', icon: '💎' },
  't:rescuer': { shape: 'shield', metal: 'rose', enamel: 'purple', ribbon: 'crimson', icon: '🛟' },
  't:stalemate': { shape: 'round', metal: 'platinum', enamel: 'black', ribbon: 'night', icon: '⚖️' },
  't:unbeaten': { shape: 'sun', metal: 'platinum', enamel: 'red', ribbon: 'ember', icon: '🏹' },
  't:missionlegend': { shape: 'laurel', metal: 'gold', enamel: 'blue', ribbon: 'royal', icon: '🗺️' },
  't:weekhero': { shape: 'hex', metal: 'silver', enamel: 'lapis', ribbon: 'ocean', icon: '📅' },
  't:marathon': { shape: 'round', metal: 'gold', enamel: 'teal', ribbon: 'tricolor', icon: '🏃' },
  't:duelist500': { shape: 'cross', metal: 'gold', enamel: 'red', ribbon: 'pharaoh', icon: '🗡️' },
  't:legend': { shape: 'laurel', metal: 'platinum', enamel: 'lapis', ribbon: 'royal', icon: '🌟', deco: ['halo'] },
  't:duelgod': { shape: 'sun', metal: 'obsidian', enamel: 'orange', ribbon: 'rainbow', icon: '⚡', deco: ['crown', 'halo'] },
  't:lexicon': { shape: 'shield', metal: 'platinum', enamel: 'blue', ribbon: 'night', icon: '📚' },
  't:croesus': { shape: 'sun', metal: 'gold', enamel: 'green', ribbon: 'pharaoh', icon: '👑', deco: ['crown'] },
  't:secret': { shape: 'star5', metal: 'silver', enamel: 'black', ribbon: 'rainbow', icon: '🔐' },
  't:sealed': { shape: 'hex', metal: 'rose', enamel: 'red', ribbon: 'crimson', icon: '📦' },
  't:perfectionist': { shape: 'star8', metal: 'platinum', enamel: 'red', ribbon: 'tricolor', icon: '🔟' },
  't:appraiser': { shape: 'shield', metal: 'silver', enamel: 'teal', ribbon: 'tricolor', icon: '🔍' },
  't:explorer': { shape: 'round', metal: 'bronze', enamel: 'lapis', ribbon: 'rainbow', icon: '🧭' },
  't:determined': { shape: 'star5', metal: 'rose', enamel: 'green', ribbon: 'forest', icon: '🎯' },
  't:seasoned': { shape: 'cross', metal: 'bronze', enamel: 'orange', ribbon: 'ember', icon: '🥊' },
  't:centurion': { shape: 'cross', metal: 'silver', enamel: 'red', ribbon: 'royal', icon: '💯' },
  't:regular': { shape: 'round', metal: 'silver', enamel: 'green', ribbon: 'forest', icon: '🎲' },
  't:tireless': { shape: 'hex', metal: 'platinum', enamel: 'black', ribbon: 'tricolor', icon: '🤖' },
  't:rounds': { shape: 'sun', metal: 'silver', enamel: 'blue', ribbon: 'royal', icon: '🔁' },
  't:archmage': { shape: 'star8', metal: 'gold', enamel: 'purple', ribbon: 'violet', icon: '🪄', deco: ['halo'] },
  't:trapmaster': { shape: 'hex', metal: 'obsidian', enamel: 'purple', ribbon: 'violet', icon: '🕸️' },
  't:guardian': { shape: 'shield', metal: 'platinum', enamel: 'white', ribbon: 'royal', icon: '😇', deco: ['wings'] },
  't:perfection': { shape: 'star8', metal: 'obsidian', enamel: 'white', ribbon: 'rainbow', icon: '💠', deco: ['halo'] },
  't:frenzy': { shape: 'sun', metal: 'gold', enamel: 'red', ribbon: 'ember', icon: '🌋', deco: ['wings'] },
  't:thrifty': { shape: 'round', metal: 'rose', enamel: 'orange', ribbon: 'sand', icon: '🦊' },
  't:allrounder': { shape: 'star5', metal: 'silver', enamel: 'teal', ribbon: 'tricolor', icon: '🎛️' },
  't:tribes': { shape: 'laurel', metal: 'gold', enamel: 'teal', ribbon: 'rainbow', icon: '🌐' },
  't:favorite': { shape: 'round', metal: 'gold', enamel: 'red', ribbon: 'crimson', icon: '🤝' },
  't:weeklegend': { shape: 'hex', metal: 'gold', enamel: 'lapis', ribbon: 'royal', icon: '🗓️' },
  't:champion': { shape: 'laurel', metal: 'silver', enamel: 'red', ribbon: 'crimson', icon: '🏟️' },
  't:king': { shape: 'sun', metal: 'gold', enamel: 'purple', ribbon: 'violet', icon: '🃏', deco: ['crown'] },
  't:skydragon': { shape: 'star8', metal: 'platinum', enamel: 'lapis', ribbon: 'ocean', icon: '🐲', deco: ['wings'] },
  't:keeper': { shape: 'sun', metal: 'gold', enamel: 'black', ribbon: 'pharaoh', icon: '👁️', deco: ['halo'] },
  't:starter': { shape: 'round', metal: 'bronze', enamel: 'teal', ribbon: 'ocean', icon: '🎴' },
  't:collectorsoul': { shape: 'star5', metal: 'bronze', enamel: 'purple', ribbon: 'violet', icon: '💜' },
  't:magnate': { shape: 'sun', metal: 'platinum', enamel: 'green', ribbon: 'pharaoh', icon: '🏦', deco: ['crown'] },
  't:setmaster': { shape: 'star5', metal: 'gold', enamel: 'red', ribbon: 'crimson', icon: '🧩' },
  't:starlight': { shape: 'star8', metal: 'silver', enamel: 'lapis', ribbon: 'night', icon: '🌠', deco: ['halo'] },
  't:gradeking': { shape: 'shield', metal: 'gold', enamel: 'red', ribbon: 'tricolor', icon: '🔟', deco: ['crown'] },
  't:visionary': { shape: 'star5', metal: 'platinum', enamel: 'teal', ribbon: 'rainbow', icon: '🔭' },
  't:yearlong': { shape: 'laurel', metal: 'rose', enamel: 'orange', ribbon: 'sand', icon: '📆' },
  't:masterappraiser': { shape: 'shield', metal: 'gold', enamel: 'teal', ribbon: 'tricolor', icon: '🧐' },
  't:boxbreaker': { shape: 'hex', metal: 'gold', enamel: 'orange', ribbon: 'ember', icon: '💥' },
  't:globetrotter': { shape: 'round', metal: 'silver', enamel: 'lapis', ribbon: 'rainbow', icon: '🗺️' },
  't:emperor': { shape: 'star5', metal: 'platinum', enamel: 'orange', ribbon: 'pharaoh', icon: '🥇', deco: ['crown'] },
  't:vault': { shape: 'hex', metal: 'silver', enamel: 'black', ribbon: 'night', icon: '🔒' },
};

// Ränge: Metall und Form steigen mit
/** @type {MedalDesign[]} */
export const RANK_DESIGNS = [
  { shape: 'round', metal: 'bronze', enamel: 'green', ribbon: 'forest' },
  { shape: 'round', metal: 'silver', enamel: 'blue', ribbon: 'ocean' },
  { shape: 'hex', metal: 'silver', enamel: 'red', ribbon: 'crimson' },
  { shape: 'shield', metal: 'silver', enamel: 'black', ribbon: 'night' },
  { shape: 'shield', metal: 'gold', enamel: 'blue', ribbon: 'royal' },
  { shape: 'star5', metal: 'gold', enamel: 'red', ribbon: 'crimson' },
  { shape: 'cross', metal: 'gold', enamel: 'orange', ribbon: 'ember' },
  { shape: 'star8', metal: 'platinum', enamel: 'teal', ribbon: 'ocean' },
  { shape: 'sun', metal: 'gold', enamel: 'purple', ribbon: 'violet', deco: ['crown'] },
  { shape: 'laurel', metal: 'platinum', enamel: 'lapis', ribbon: 'tricolor', deco: ['halo'] },
  { shape: 'sun', metal: 'obsidian', enamel: 'lapis', ribbon: 'pharaoh', deco: ['crown'] },
  { shape: 'star8', metal: 'rose', enamel: 'teal', ribbon: 'ember', deco: ['wings'] },
  { shape: 'sun', metal: 'platinum', enamel: 'orange', ribbon: 'tricolor', deco: ['crown', 'halo'] },
  { shape: 'laurel', metal: 'gold', enamel: 'lapis', ribbon: 'pharaoh', deco: ['halo'] },
  { shape: 'sun', metal: 'obsidian', enamel: 'purple', ribbon: 'rainbow', deco: ['crown', 'halo'] },
];

/* ---------- Zeichnen ---------- */

let medalSeq = 0;
const MCX = 50;
const MCY = 88;
const MR = 32;
/** Edelmetalle tragen Edelsteine an den Spitzen */
const PRECIOUS = new Set(['gold', 'platinum', 'obsidian']);
/** @param {number} n */
const f1 = (n) => n.toFixed(1);

/** @param {number[][]} points */
function medalPolygon(points) {
  return `M${points.map(([x, y]) => `${f1(x)},${f1(y)}`).join('L')}Z`;
}

/** n Punkte auf einem Kreis um die Mitte @param {number} n @param {number} r */
function ringPoints(n, r, rotate = -Math.PI / 2) {
  return Array.from({ length: n }, (_, i) => {
    const a = rotate + (i * 2 * Math.PI) / n;
    return [MCX + r * Math.cos(a), MCY + r * Math.sin(a)];
  });
}

/** @param {number} n @param {number} outer @param {number} inner */
function medalStarPoints(n, outer, inner, rotate = -Math.PI / 2) {
  /** @type {number[][]} */
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = rotate + (i * Math.PI) / n;
    pts.push([MCX + r * Math.cos(a), MCY + r * Math.sin(a)]);
  }
  return pts;
}

/** @param {string} shape */
function medalShapePath(shape) {
  switch (shape) {
    case 'hex': return medalPolygon(ringPoints(6, MR));
    case 'star5': return medalPolygon(medalStarPoints(5, MR + 4, MR * 0.58));
    case 'star8': return medalPolygon(medalStarPoints(8, MR + 3, MR * 0.74));
    case 'sun': return medalPolygon(medalStarPoints(16, MR + 3, MR * 0.8));
    case 'cross': {
      const arm = [[-6, -9], [-16, -MR - 1], [0, -MR + 6], [16, -MR - 1], [6, -9]];
      /** @type {number[][]} */
      const pts = [];
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        arm.forEach(([x, y]) => pts.push([MCX + x * Math.cos(a) - y * Math.sin(a), MCY + x * Math.sin(a) + y * Math.cos(a)]));
      }
      return medalPolygon(pts);
    }
    case 'shield':
      return `M${MCX - MR * 0.85},${MCY - MR * 0.9} H${MCX + MR * 0.85} V${MCY + MR * 0.05} Q${MCX + MR * 0.8},${MCY + MR * 0.75} ${MCX},${MCY + MR * 1.05} Q${MCX - MR * 0.8},${MCY + MR * 0.75} ${MCX - MR * 0.85},${MCY + MR * 0.05} Z`;
    default:
      return `M${MCX - MR},${MCY} a${MR},${MR} 0 1,0 ${MR * 2},0 a${MR},${MR} 0 1,0 ${-MR * 2},0 Z`;
  }
}

/** Lorbeerblätter mit Mittelrippe @param {string} fill @param {string} dark */
function laurelLeaves(fill, dark) {
  let out = '';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const a = Math.PI / 2 + side * (0.35 + i * 0.36);
      const x = f1(MCX + (MR + 2) * Math.cos(a));
      const y = f1(MCY + (MR + 2) * Math.sin(a));
      const rot = ((a * 180) / Math.PI + (side > 0 ? 60 : -60)).toFixed(0);
      out += `<g transform="rotate(${rot} ${x} ${y})"><ellipse cx="${x}" cy="${y}" rx="7.4" ry="3.4" fill="${fill}" stroke="${dark}" stroke-width=".4"/>`
        + `<path d="M${f1(+x - 6)},${y}H${f1(+x + 6)}" stroke="${dark}" stroke-opacity=".5" stroke-width=".4"/></g>`;
    }
  }
  return out;
}

/** Ordensband aus Moiré-Stoff mit Mittelfalte und Metallspange
 * @param {string} id @param {string[]} colors @param {string} dark */
function ribbonSvg(id, colors, dark) {
  const stops = colors.map((c, i) => {
    const a = (i / colors.length) * 100;
    const b = ((i + 1) / colors.length) * 100;
    return `<stop offset="${a}%" stop-color="${c}"/><stop offset="${b}%" stop-color="${c}"/>`;
  }).join('');
  const band = 'M27,6 H73 L64,52 H36 Z';
  return `<defs><linearGradient id="${id}r" x1="0" x2="1">${stops}</linearGradient>
    <linearGradient id="${id}rs" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".25" stop-color="#000" stop-opacity="0"/><stop offset=".6" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>
    <pattern id="${id}w" width="4" height="1.8" patternUnits="userSpaceOnUse"><path d="M0,.9 Q1,0 2,.9 T4,.9" fill="none" stroke="#000" stroke-opacity=".16" stroke-width=".35"/></pattern></defs>
    <path d="${band}" fill="url(#${id}r)"/>
    <path d="${band}" fill="url(#${id}w)"/>
    <path d="${band}" fill="url(#${id}rs)"/>
    <path d="M50,8 V52" stroke="#000" stroke-opacity=".14" stroke-width=".7"/>
    <path d="M36,52 H64 L62,47 H38 Z" fill="#000" opacity=".3"/>
    <rect x="24" y="1" width="52" height="7.5" rx="2.2" fill="url(#${id}m)" stroke="${dark}" stroke-width=".6"/>
    <rect x="28" y="3.4" width="44" height="2.6" rx="1.3" fill="${dark}" opacity=".35"/>`;
}

/** Öse mit Kugel zwischen Band und Orden @param {string} id @param {string} dark */
function suspension(id, dark) {
  return `<ellipse cx="50" cy="53.5" rx="6.2" ry="4" fill="none" stroke="url(#${id}m)" stroke-width="2.6"/>
    <circle cx="50" cy="${MCY - MR - 1}" r="3.2" fill="url(#${id}m)" stroke="${dark}" stroke-width=".5"/>`;
}

/** Krone statt Öse – für Herrscher-Orden; immer aus Gold, egal welches Metall der Orden hat
 * @param {string} id */
function crownSvg(id) {
  const y = MCY - MR;
  const tips = [[35, y - 9], [44, y - 13], [50, y - 15], [56, y - 13], [65, y - 9]];
  return `<path d="M36,${y + 2} L35,${y - 9} L41,${y - 4} L44,${y - 13} L47,${y - 5} L50,${y - 15} L53,${y - 5} L56,${y - 13} L59,${y - 4} L65,${y - 9} L64,${y + 2} Z" fill="url(#${id}k)" stroke="#6a470e" stroke-width=".7"/>
    <rect x="36" y="${y - 2}" width="28" height="4" fill="#6a470e" opacity=".4"/>
    ${[42, 50, 58].map((x) => `<circle cx="${x}" cy="${y}" r="1.5" fill="url(#${id}e)" stroke="#6a470e" stroke-width=".3"/>`).join('')}
    ${tips.map(([x, ty]) => `<circle cx="${x}" cy="${ty}" r="1.7" fill="#fff1b5" stroke="#6a470e" stroke-width=".4"/>`).join('')}`;
}

/** Ausgebreitete Flügel links und rechts – für Himmels- und Sturm-Orden
 * @param {string} id @param {string} dark */
function wingsSvg(id, dark) {
  const [rx, ry] = [MCX - MR + 10, MCY - 2];
  // Schwungfedern: kurz und flach außen unten, lang und steil oben
  const feathers = [[188, 17], [203, 22], [218, 27], [233, 30], [248, 29]].map(([deg, len]) =>
    `<g transform="translate(${rx} ${ry}) rotate(${deg})"><path d="M0,-2.5 Q${len * 0.55},-6.5 ${len},0 Q${len * 0.55},4 0,2.5 Z" fill="url(#${id}m)" stroke="${dark}" stroke-width=".5"/>`
    + `<path d="M1,0 Q${len * 0.5},-1 ${len - 2},0" fill="none" stroke="${dark}" stroke-opacity=".55" stroke-width=".45"/></g>`).join('');
  // Deckgefieder am Ansatz
  const coverts = `<path d="M${rx + 2},${ry + 5} Q${rx - 10},${ry + 3} ${rx - 14},${ry - 7} Q${rx - 6},${ry - 13} ${rx + 3},${ry - 10} Z" fill="url(#${id}b)" stroke="${dark}" stroke-width=".5"/>`
    + `<path d="M${rx - 11},${ry - 4} Q${rx - 4},${ry - 3} ${rx + 1},${ry - 6} M${rx - 8},${ry + 1} Q${rx - 2},${ry + 1} ${rx + 2},${ry - 2}" fill="none" stroke="${dark}" stroke-opacity=".5" stroke-width=".45"/>`;
  const wing = feathers + coverts;
  return `<g>${wing}</g><g transform="translate(100 0) scale(-1 1)">${wing}</g>`;
}

/** Strahlenkranz aus warmem Licht hinter dem Orden – für die höchsten Stufen @param {string} id */
function haloSvg(id) {
  let rays = '';
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16;
    const w = i % 2 ? 0.035 : 0.055;
    const r1 = MR - 2;
    const r2 = MR + (i % 2 ? 8 : 14);
    rays += `M${f1(MCX + r1 * Math.cos(a - w))},${f1(MCY + r1 * Math.sin(a - w))}L${f1(MCX + r2 * Math.cos(a))},${f1(MCY + r2 * Math.sin(a))}L${f1(MCX + r1 * Math.cos(a + w))},${f1(MCY + r1 * Math.sin(a + w))}Z`;
  }
  return `<circle cx="${MCX}" cy="${MCY}" r="${MR + 12}" fill="url(#${id}hg)"/><path d="${rays}" fill="url(#${id}h)"/>`;
}

/** Gravur im Metall: Strahlen bei Sternen, Sonnen und Kreuzen, Guilloche-Rosette sonst
 * @param {string} shape @param {number} disk @param {string} dark @param {string} shine */
function engraving(shape, disk, dark, shine) {
  if (['sun', 'star5', 'star8', 'cross'].includes(shape)) {
    let d = '';
    for (let i = 0; i < 48; i++) {
      const a = (i * Math.PI) / 24;
      d += `M${f1(MCX + (disk + 3) * Math.cos(a))},${f1(MCY + (disk + 3) * Math.sin(a))}L${f1(MCX + (MR + 6) * Math.cos(a))},${f1(MCY + (MR + 6) * Math.sin(a))}`;
    }
    return `<path d="${d}" stroke="${dark}" stroke-opacity=".3" stroke-width=".6"/>`;
  }
  // überlappende Kreise auf einem Ring ergeben das Spitzenmuster gedrehter Uhrenzifferblätter
  const center = (disk + MR) / 2;
  const radius = (MR - disk) / 2 - 1.2;
  return ringPoints(24, center - radius * 0.35).map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(radius)}" stroke="${shine}" stroke-opacity=".28" stroke-width=".4"/>`).join('')
    + `<circle cx="${MCX}" cy="${MCY}" r="${f1(MR * 0.86)}" stroke="${dark}" stroke-opacity=".45" stroke-width=".6"/>`;
}

/** Perlrand für runde Orden @param {string} dark @param {string} shine */
function beads(dark, shine) {
  return ringPoints(36, MR - 2.3).map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r=".95" fill="${shine}" stroke="${dark}" stroke-width=".3"/>`).join('');
}

/** Edelsteine an den Spitzen @param {string} id @param {string} shape @param {string} dark */
function gems(id, shape, dark) {
  /** @type {Record<string, number[][]>} */
  const tips = { star5: ringPoints(5, MR - 1), star8: ringPoints(8, MR - 1.5), sun: ringPoints(8, MR - 2.5), cross: ringPoints(4, MR - 11) };
  return (tips[shape] ?? []).map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="2.7" fill="${dark}"/>`
    + `<circle cx="${f1(x)}" cy="${f1(y)}" r="2.1" fill="url(#${id}e)"/><circle cx="${f1(x - 0.7)}" cy="${f1(y - 0.8)}" r=".7" fill="#fff" opacity=".9"/>`).join('');
}

/** Lünette mit Emaille, Motiv und Lackglanz @param {string} id @param {number} disk @param {string} icon @param {string} dark @param {string} shine */
function centerpiece(id, disk, icon, dark, shine) {
  return `<circle cx="${MCX}" cy="${MCY}" r="${f1(disk + 3.2)}" fill="url(#${id}b)" stroke="${dark}" stroke-width=".6"/>
    <circle cx="${MCX}" cy="${MCY}" r="${f1(disk + 1.1)}" fill="${dark}" opacity=".65"/>
    <circle cx="${MCX}" cy="${MCY}" r="${f1(disk)}" fill="url(#${id}e)"/>
    <text x="${MCX}" y="${f1(MCY + disk * 0.4)}" font-size="${f1(disk * 1.18)}" text-anchor="middle" filter="url(#${id}t)">${icon}</text>
    <ellipse cx="${MCX}" cy="${f1(MCY - disk * 0.5)}" rx="${f1(disk * 0.78)}" ry="${f1(disk * 0.42)}" fill="url(#${id}g)" opacity=".7" clip-path="url(#${id}d)"/>
    <circle cx="${MCX}" cy="${MCY}" r="${f1(disk)}" fill="none" stroke="${shine}" stroke-opacity=".7" stroke-width=".8"/>`;
}

/** @param {string} id @param {string[]} metal @param {string[]} enamel @param {string} shape @param {number} disk */
function medalDefs(id, metal, enamel, shape, disk) {
  const [dark, mid, shine, mid2] = metal;
  const [eLight, eMid, eDark] = enamel;
  return `<defs>
    <linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shine}"/><stop offset=".35" stop-color="${mid}"/><stop offset=".7" stop-color="${dark}"/><stop offset="1" stop-color="${mid2}"/></linearGradient>
    <linearGradient id="${id}b" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${shine}"/><stop offset=".45" stop-color="${mid}"/><stop offset="1" stop-color="${mid2}"/></linearGradient>
    <radialGradient id="${id}e" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="${eLight}"/><stop offset=".55" stop-color="${eMid}"/><stop offset="1" stop-color="${eDark}"/></radialGradient>
    <radialGradient id="${id}g" cx=".5" cy=".3" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}h" cx="${MCX}" cy="${MCY}" r="${MR + 14}" gradientUnits="userSpaceOnUse"><stop offset=".6" stop-color="#ffe48a"/><stop offset=".8" stop-color="#d9a032" stop-opacity=".85"/><stop offset="1" stop-color="#b8862b" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}hg" cx="${MCX}" cy="${MCY}" r="${MR + 12}" gradientUnits="userSpaceOnUse"><stop offset=".55" stop-color="#ffcf5a" stop-opacity=".35"/><stop offset="1" stop-color="#ffcf5a" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}k" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1b5"/><stop offset=".4" stop-color="#d3a034"/><stop offset=".75" stop-color="#6a470e"/><stop offset="1" stop-color="#9c7020"/></linearGradient>
    <filter id="${id}s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.5" stdDeviation="2" flood-color="#000" flood-opacity=".5"/></filter>
    <filter id="${id}t"><feDropShadow dx="0" dy="1" stdDeviation=".6" flood-color="#000" flood-opacity=".6"/></filter>
    <clipPath id="${id}c"><path d="${shape}"/></clipPath>
    <clipPath id="${id}d"><circle cx="${MCX}" cy="${MCY}" r="${f1(disk)}"/></clipPath>
  </defs>`;
}

/** @param {MedalDesign} design @param {string} icon */
function medalSvg(design, icon) {
  const id = `md${++medalSeq}`;
  const metal = MEDAL_METALS[design.metal] ?? MEDAL_METALS.bronze;
  const [dark, , shine] = metal;
  const base = design.shape === 'laurel' ? 'round' : design.shape;
  const shape = medalShapePath(base);
  const disk = MR * (design.shape === 'cross' || design.shape === 'star5' ? 0.54 : 0.64);
  const deco = new Set(design.deco ?? []);
  const inner = `translate(${MCX} ${MCY}) scale(.84) translate(${-MCX} ${-MCY})`;
  return `<svg viewBox="0 0 100 128" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  ${medalDefs(id, metal, MEDAL_ENAMEL[design.enamel] ?? MEDAL_ENAMEL.blue, shape, disk)}
  ${deco.has('halo') ? haloSvg(id) : ''}
  ${ribbonSvg(id, RIBBONS[design.ribbon] ?? RIBBONS.royal, dark)}
  <g filter="url(#${id}s)">
    ${deco.has('wings') ? wingsSvg(id, dark) : ''}
    ${deco.has('crown') ? crownSvg(id) : suspension(id, dark)}
    ${design.shape === 'laurel' ? laurelLeaves(`url(#${id}m)`, dark) : ''}
    <path d="${shape}" fill="url(#${id}m)" stroke="${dark}" stroke-width=".8"/>
    <path d="${shape}" transform="${inner}" fill="url(#${id}b)"/>
    <g clip-path="url(#${id}c)" fill="none">${engraving(base, disk, dark, shine)}</g>
    ${base === 'round' ? beads(dark, shine) : ''}
    ${PRECIOUS.has(design.metal) ? gems(id, base, dark) : ''}
    ${centerpiece(id, disk, icon, dark, shine)}
    <ellipse cx="${MCX - MR * 0.32}" cy="${MCY - MR * 0.5}" rx="${MR * 0.5}" ry="${MR * 0.26}" fill="url(#${id}g)" opacity=".55" clip-path="url(#${id}c)"/>
  </g>
</svg>`;
}

/* ---------- Bausteine für die Oberfläche ---------- */

// Ein Orden als <li>: vorne die Medaille, antippen dreht sie um (Rückseite: wofür es ihn gibt)
/**
 * @typedef {{ key: string, icon: string, label: string, need?: string, done: boolean, design?: MedalDesign }} Medal
 */

/** @param {Medal} medal */
export function medalItem({ key, icon, label, need, done, design }) {
  const li = el('li', null, { class: done ? 'badge medal done' : 'badge medal', 'data-medal': key });
  const button = el('button', null, { type: 'button', class: 'medal-flip', 'aria-label': `${label} – ${done ? _t('Erreicht') : _t('Noch nicht erreicht')}${need ? `: ${need}` : ''}` });
  const inner = el('span', null, { class: 'medal-inner' });
  const front = el('span', null, { class: 'medal-front' });
  front.innerHTML = medalSvg(design ?? MEDAL_DESIGNS[key] ?? MEDAL_DESIGNS.first, icon);
  if (!done) front.append(withIcon(el('span', null, { class: 'medal-lock' }), 'lock'));
  const back = el('span', null, { class: 'medal-back' });
  back.append(el('strong', done ? _t('✓ Erreicht') : _t('Noch offen')), el('small', need || label));
  inner.append(front, back);
  button.append(inner);
  li.append(button, el('span', label, { class: 'medal-name' }));
  return li;
}

/** @param {Medal[]} items */
export function medalList(items) {
  const ul = el('ul', null, { class: 'badges medals' });
  items.forEach((item) => ul.append(medalItem(item)));
  return ul;
}

/** @param {MedalDesign} design @param {string} icon */
export function medalBadge(design, icon, cls = 'medal-mini') {
  const span = el('span', null, { class: cls, 'aria-hidden': 'true' });
  span.innerHTML = medalSvg(design, icon);
  return span;
}

/** @param {number} index */
export const rankDesign = (index) => RANK_DESIGNS[Math.min(index, RANK_DESIGNS.length - 1)];

export function initMedals() {
  // Antippen dreht den Orden um (überall, wo Orden stehen)
  document.addEventListener('click', (event) => {
    const button = targetClosest(event, '.medal-flip');
    if (button) button.classList.toggle('flipped');
  });
}
