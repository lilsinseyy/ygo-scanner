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
/** @typedef {{ shape: string, metal: string, enamel: string, ribbon: string, icon?: string }} MedalDesign */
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
  king: { shape: 'sun', metal: 'gold', enamel: 'purple', ribbon: 'violet' },
  pharaoh: { shape: 'sun', metal: 'gold', enamel: 'lapis', ribbon: 'pharaoh' },
  win100: { shape: 'cross', metal: 'platinum', enamel: 'red', ribbon: 'royal' },
  win250: { shape: 'cross', metal: 'obsidian', enamel: 'red', ribbon: 'pharaoh' },
  perfect10: { shape: 'star8', metal: 'gold', enamel: 'white', ribbon: 'tricolor' },
  streak10: { shape: 'sun', metal: 'silver', enamel: 'orange', ribbon: 'ember' },
  streak25: { shape: 'sun', metal: 'gold', enamel: 'red', ribbon: 'ember' },
  missions50: { shape: 'hex', metal: 'gold', enamel: 'green', ribbon: 'forest' },
  counter10: { shape: 'shield', metal: 'silver', enamel: 'purple', ribbon: 'violet' },
  draw: { shape: 'round', metal: 'silver', enamel: 'white', ribbon: 'sand' },
  legend: { shape: 'laurel', metal: 'gold', enamel: 'lapis', ribbon: 'royal' },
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
  't:attack': { shape: 'sun', metal: 'gold', enamel: 'orange', ribbon: 'ember', icon: '⚡' },
  't:flawless': { shape: 'star8', metal: 'platinum', enamel: 'white', ribbon: 'tricolor', icon: '🛡️' },
  't:streak': { shape: 'sun', metal: 'rose', enamel: 'red', ribbon: 'ember', icon: '🔥' },
  't:missions': { shape: 'laurel', metal: 'bronze', enamel: 'blue', ribbon: 'royal', icon: '📜' },
  't:veteran': { shape: 'laurel', metal: 'gold', enamel: 'black', ribbon: 'night', icon: '🎖️' },
  't:pharaoh': { shape: 'sun', metal: 'gold', enamel: 'lapis', ribbon: 'pharaoh', icon: '☥' },
  't:eternal': { shape: 'sun', metal: 'obsidian', enamel: 'purple', ribbon: 'rainbow', icon: '🌌' },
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
  't:cardgod': { shape: 'sun', metal: 'obsidian', enamel: 'lapis', ribbon: 'rainbow', icon: '🌌' },
  't:zombie': { shape: 'shield', metal: 'obsidian', enamel: 'green', ribbon: 'night', icon: '🧟' },
  't:fairy': { shape: 'star8', metal: 'platinum', enamel: 'white', ribbon: 'royal', icon: '🧚' },
  't:deep': { shape: 'round', metal: 'silver', enamel: 'teal', ribbon: 'ocean', icon: '🌊' },
  't:pyro': { shape: 'sun', metal: 'bronze', enamel: 'red', ribbon: 'ember', icon: '🔥' },
  't:thunder': { shape: 'star5', metal: 'gold', enamel: 'lapis', ribbon: 'night', icon: '🌩️' },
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
  't:legend': { shape: 'laurel', metal: 'platinum', enamel: 'lapis', ribbon: 'royal', icon: '🌟' },
  't:duelgod': { shape: 'sun', metal: 'obsidian', enamel: 'orange', ribbon: 'rainbow', icon: '⚡' },
  't:lexicon': { shape: 'shield', metal: 'platinum', enamel: 'blue', ribbon: 'night', icon: '📚' },
  't:croesus': { shape: 'sun', metal: 'gold', enamel: 'green', ribbon: 'pharaoh', icon: '👑' },
  't:secret': { shape: 'star5', metal: 'silver', enamel: 'black', ribbon: 'rainbow', icon: '🔐' },
  't:sealed': { shape: 'hex', metal: 'rose', enamel: 'red', ribbon: 'crimson', icon: '📦' },
  't:perfectionist': { shape: 'star8', metal: 'platinum', enamel: 'red', ribbon: 'tricolor', icon: '🔟' },
  't:appraiser': { shape: 'shield', metal: 'silver', enamel: 'teal', ribbon: 'tricolor', icon: '🔍' },
  't:explorer': { shape: 'round', metal: 'bronze', enamel: 'lapis', ribbon: 'rainbow', icon: '🧭' },
  't:determined': { shape: 'star5', metal: 'rose', enamel: 'green', ribbon: 'forest', icon: '🎯' },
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
  { shape: 'sun', metal: 'gold', enamel: 'purple', ribbon: 'violet' },
  { shape: 'laurel', metal: 'platinum', enamel: 'lapis', ribbon: 'tricolor' },
  { shape: 'sun', metal: 'obsidian', enamel: 'lapis', ribbon: 'pharaoh' },
  { shape: 'star8', metal: 'rose', enamel: 'teal', ribbon: 'ember' },
  { shape: 'sun', metal: 'platinum', enamel: 'orange', ribbon: 'tricolor' },
  { shape: 'laurel', metal: 'gold', enamel: 'lapis', ribbon: 'pharaoh' },
  { shape: 'sun', metal: 'obsidian', enamel: 'purple', ribbon: 'rainbow' },
];

/* ---------- Zeichnen ---------- */

let medalSeq = 0;
const MCX = 50;
const MCY = 88;
const MR = 32;

/** @param {number[][]} points */
function medalPolygon(points) {
  return `M${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}Z`;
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
    case 'hex': return medalPolygon(Array.from({ length: 6 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      return [MCX + MR * Math.cos(a), MCY + MR * Math.sin(a)];
    }));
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

/** @param {string} fill */
function laurelLeaves(fill) {
  let out = '';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const a = Math.PI / 2 + side * (0.35 + i * 0.36);
      const x = MCX + (MR + 2) * Math.cos(a);
      const y = MCY + (MR + 2) * Math.sin(a);
      const rot = (a * 180) / Math.PI + (side > 0 ? 60 : -60);
      out += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="7" ry="3.4" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${fill}"/>`;
    }
  }
  return out;
}

/** @param {string} id @param {string[]} colors */
function ribbonSvg(id, colors) {
  const stops = colors.map((c, i) => {
    const a = (i / colors.length) * 100;
    const b = ((i + 1) / colors.length) * 100;
    return `<stop offset="${a}%" stop-color="${c}"/><stop offset="${b}%" stop-color="${c}"/>`;
  }).join('');
  return `<defs><linearGradient id="${id}r" x1="0" x2="1">${stops}</linearGradient>
    <linearGradient id="${id}rs" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".25" stop-color="#000" stop-opacity="0"/><stop offset=".6" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient></defs>
    <path d="M27,0 H73 L64,52 H36 Z" fill="url(#${id}r)"/>
    <path d="M27,0 H73 L64,52 H36 Z" fill="url(#${id}rs)"/>
    <path d="M36,52 H64 L62,47 H38 Z" fill="#000" opacity=".3"/>`;
}

/** @param {MedalDesign} design @param {string} icon */
function medalSvg(design, icon) {
  const id = `md${++medalSeq}`;
  const [dark, mid, shine, mid2] = MEDAL_METALS[design.metal] ?? MEDAL_METALS.bronze;
  const [eLight, eMid, eDark] = MEDAL_ENAMEL[design.enamel] ?? MEDAL_ENAMEL.blue;
  const shape = medalShapePath(design.shape === 'laurel' ? 'round' : design.shape);
  const disk = MR * (design.shape === 'cross' ? 0.5 : design.shape === 'star5' ? 0.5 : 0.62);
  const inner = `translate(${MCX} ${MCY}) scale(.84) translate(${-MCX} ${-MCY})`;
  return `<svg viewBox="0 0 100 128" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shine}"/><stop offset=".35" stop-color="${mid}"/><stop offset=".7" stop-color="${dark}"/><stop offset="1" stop-color="${mid2}"/></linearGradient>
    <linearGradient id="${id}b" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${shine}"/><stop offset=".45" stop-color="${mid}"/><stop offset="1" stop-color="${mid2}"/></linearGradient>
    <radialGradient id="${id}e" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="${eLight}"/><stop offset=".55" stop-color="${eMid}"/><stop offset="1" stop-color="${eDark}"/></radialGradient>
    <radialGradient id="${id}g" cx=".3" cy=".2" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <filter id="${id}s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.5" stdDeviation="2" flood-color="#000" flood-opacity=".5"/></filter>
    <filter id="${id}t"><feDropShadow dx="0" dy="1" stdDeviation=".6" flood-color="#000" flood-opacity=".6"/></filter>
    <clipPath id="${id}c"><path d="${shape}"/></clipPath>
  </defs>
  ${ribbonSvg(id, RIBBONS[design.ribbon] ?? RIBBONS.royal)}
  <ellipse cx="50" cy="54" rx="7" ry="4.5" fill="none" stroke="url(#${id}m)" stroke-width="3"/>
  <g filter="url(#${id}s)">
    ${design.shape === 'laurel' ? laurelLeaves(`url(#${id}m)`) : ''}
    <path d="${shape}" fill="url(#${id}m)" stroke="${dark}" stroke-width=".8"/>
    <path d="${shape}" transform="${inner}" fill="url(#${id}b)"/>
    <circle cx="${MCX}" cy="${MCY}" r="${disk + 2.2}" fill="${dark}" opacity=".55"/>
    <circle cx="${MCX}" cy="${MCY}" r="${disk}" fill="url(#${id}e)"/>
    <circle cx="${MCX}" cy="${MCY}" r="${disk}" fill="none" stroke="${shine}" stroke-opacity=".6" stroke-width=".8"/>
    <text x="${MCX}" y="${MCY + disk * 0.36}" font-size="${(disk * 1.05).toFixed(1)}" text-anchor="middle" filter="url(#${id}t)">${icon}</text>
    <ellipse cx="${MCX - MR * 0.32}" cy="${MCY - MR * 0.45}" rx="${MR * 0.55}" ry="${MR * 0.32}" fill="url(#${id}g)" clip-path="url(#${id}c)"/>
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
