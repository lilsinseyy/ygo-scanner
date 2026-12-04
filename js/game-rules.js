// Kartenspiel (Quartett): Kartendaten und Regeln – welcher Zauber passt, wie viel Bonus

import { _t } from './i18n.js';
import { euro, toPrice } from './core.js';

export const GAME = { maxDeck: 20, maxRounds: 15, zoneSize: 2, minMonsters: 6 };

/** @type {Record<string, { label: string, short: string }>} */
export const STATS = {
  atk: { label: 'ATK', short: 'ATK' },
  def: { label: 'DEF', short: 'DEF' },
  lv: { label: _t('Stufe'), short: 'Stufe' },
  price: { label: _t('Preis'), short: 'Preis' },
};

/** @type {Record<string, string>} */
const RACE_DE = {
  'Beast-Warrior': _t('Ungeheuer-Krieger'), 'Winged Beast': _t('Geflügeltes Ungeheuer'), 'Divine-Beast': _t('Göttliches Ungeheuer'),
  'Sea Serpent': _t('Seeschlange'), Warrior: _t('Krieger'), Spellcaster: _t('Hexer'), Dragon: _t('Drache'), Zombie: _t('Zombie'),
  Fiend: _t('Unterweltler'), Fairy: _t('Fee'), Beast: _t('Ungeheuer'), Machine: _t('Maschine'), Aqua: _t('Aqua'), Pyro: _t('Pyro'),
  Rock: _t('Fels'), Plant: _t('Pflanze'), Insect: _t('Insekt'), Thunder: _t('Donner'), Fish: _t('Fisch'), Reptile: _t('Reptil'),
  Psychic: _t('Psi'), Wyrm: _t('Wyrm'), Cyberse: _t('Cyberse'), Dinosaur: _t('Dinosaurier'), Illusion: _t('Illusion'),
};

/** @type {Record<string, string>} */
const ATTR_DE = { LIGHT: 'LICHT', DARK: 'FINSTERNIS', EARTH: 'ERDE', WATER: 'WASSER', FIRE: 'FEUER', WIND: 'WIND', DIVINE: _t('GÖTTLICH') };

// Längere Namen zuerst, damit „Winged Beast“ nicht auch als „Beast“ zählt
const RACE_KEYS = Object.keys(RACE_DE).sort((a, b) => b.length - a.length);

// Zauberarten: Bonus je Wert (ATK/DEF in Punkten, Stufe in Sternen, Wert in Prozent)
/**
 * @type {Record<string, { label: string, text: string, bonus: Record<string, number>,
 *   quick?: boolean, rounds?: number, doubleLevel?: boolean }>}
 */
const SPELL_TYPES = {
  Normal: { label: _t('Normal'), bonus: { atk: 500, def: 500, lv: 1, price: 20 }, text: _t('+500 einmalig') },
  'Quick-Play': { label: _t('Schnell'), bonus: { atk: 500, def: 500, lv: 1, price: 20 }, quick: true, text: _t('+500, auch nach dem Aufdecken') },
  Equip: { label: _t('Ausrüstung'), bonus: { atk: 1000, def: 1000, lv: 0, price: 0 }, text: _t('+1000 auf ATK oder DEF') },
  Field: { label: _t('Feld'), bonus: { atk: 300, def: 300, lv: 1, price: 10 }, rounds: 3, text: _t('+300 für 3 Runden') },
  Continuous: { label: _t('Permanent'), bonus: { atk: 200, def: 200, lv: 0, price: 5 }, rounds: Infinity, text: _t('+200 bis zum Spielende') },
  Ritual: { label: _t('Ritual'), bonus: { atk: 500, def: 500, lv: 0, price: 20 }, doubleLevel: true, text: _t('verdoppelt die Stufe (sonst +500)') },
};

/** @type {Record<string, { label: string, uses: number, effect: string, text: string }>} */
const TRAP_TYPES = {
  Normal: { label: _t('Normal'), uses: 1, effect: 'draw', text: _t('Niederlage → Unentschieden') },
  Continuous: { label: _t('Permanent'), uses: 2, effect: 'draw', text: _t('Niederlage → Unentschieden (2×)') },
  Counter: { label: _t('Konter'), uses: 1, effect: 'win', text: _t('Niederlage → Sieg') },
};

/** @param {ApiCard} info */
export function cardKind(info) {
  if (info.frameType === 'spell' || /Spell Card/.test(info.type ?? '')) return 'spell';
  if (info.frameType === 'trap' || /Trap Card/.test(info.type ?? '')) return 'trap';
  if (/Monster/.test(info.type ?? '')) return 'monster';
  return 'other';
}

/** @param {string | undefined} desc @param {string | undefined} archetype */
function spellTargets(desc, archetype) {
  let text = ` ${desc ?? ''} `;
  /** @type {string[]} */
  const races = [];
  RACE_KEYS.forEach((race) => {
    const re = new RegExp(`\\b${race.replace('-', '[- ]')}(?:-Type)?s?\\b`, 'i');
    if (re.test(text)) {
      races.push(race);
      text = text.replace(new RegExp(re.source, 'gi'), ' ');
    }
  });
  const attrs = Object.keys(ATTR_DE).filter((a) => new RegExp(`\\b${a}\\b`).test(desc ?? ''));
  const archetypes = [...(desc ?? '').matchAll(/"([^"]{2,40})"/g)].map((m) => m[1]);
  if (archetype) archetypes.push(archetype);
  return { races, attrs, archetypes: [...new Set(archetypes)] };
}

/**
 * Spielwerte einer Karte (so im Zwischenspeicher abgelegt)
 * @typedef {{ kind: string, race: string, attr: string, arch: string, atk: number, def: number, lv: number,
 *   price: number, frame: string, targets?: ReturnType<typeof spellTargets> }} CardInfo
 */

/** @param {ApiCard} card @returns {CardInfo} */
export function compactInfo(card) {
  const kind = cardKind(card);
  /** @type {CardInfo} */
  const info = {
    kind,
    race: card.race ?? '',
    attr: card.attribute ?? '',
    arch: card.archetype ?? '',
    atk: finite(card.atk),
    def: finite(card.def),
    lv: finite(card.level) || finite(card.linkval),
    price: toPrice(card.card_prices?.[0]?.cardmarket_price) ?? 0,
    frame: card.frameType ?? '',
  };
  if (kind === 'spell') info.targets = spellTargets(card.desc, card.archetype);
  return info;
}

/** @param {unknown} value */
const finite = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** @param {string} race */
export const raceLabel = (race) => RACE_DE[race] ?? race;

/** @param {string} attr */
export const attrLabel = (attr) => ATTR_DE[attr] ?? attr;

// Wie gut passt ein Zauber zu einem Monster? → { mult, label }
/** @typedef {{ info: CardInfo }} WithInfo  Karte im Spiel (Zauber, Falle, Monster) */

/** @param {WithInfo} spell @param {WithInfo} monster */
export function spellFit(spell, monster) {
  const t = spell.info.targets ?? { races: [], attrs: [], archetypes: [] };
  if (monster.info.arch && t.archetypes.some((a) => a.toLowerCase() === monster.info.arch.toLowerCase())) {
    return { mult: 2, label: _t('Volltreffer ({0})', monster.info.arch) };
  }
  if (t.races.length || t.attrs.length) {
    if (t.races.includes(monster.info.race)) return { mult: 1, label: _t('passt ({0})', raceLabel(monster.info.race)) };
    if (t.attrs.includes(monster.info.attr)) return { mult: 1, label: _t('passt ({0})', attrLabel(monster.info.attr)) };
    const wanted = [...t.races.map(raceLabel), ...t.attrs.map(attrLabel)].slice(0, 2).join('/');
    return { mult: 0, label: _t('passt nicht (nur {0})', wanted) };
  }
  // Zauber gehört zu einem Archetyp, das Monster aber nicht
  if (spell.info.arch) return { mult: 0, label: _t('passt nicht (nur {0})', spell.info.arch) };
  return { mult: 0.5, label: _t('allgemein (halber Bonus)') };
}

/** @param {WithInfo} spell */
export const spellType = (spell) => SPELL_TYPES[spell.info.race] ?? SPELL_TYPES.Normal;

/** @param {WithInfo} trap */
export const trapType = (trap) => TRAP_TYPES[trap.info.race] ?? TRAP_TYPES.Normal;

// Bonus eines Zaubers für Monster + Wert (ohne Passung: null)
/** @param {WithInfo} spell @param {WithInfo} monster @param {string} stat */
export function spellBonus(spell, monster, stat) {
  const type = spellType(spell);
  const fit = spellFit(spell, monster);
  if (!fit.mult) return { value: 0, fit, usable: false };
  if (type.doubleLevel && stat === 'lv') return { value: monster.info.lv * fit.mult, fit, usable: monster.info.lv > 0 };
  const base = type.bonus[stat] ?? 0;
  if (!base) return { value: 0, fit, usable: false };
  const value = stat === 'price'
    ? Math.round(monster.info.price * (base / 100) * fit.mult * 100) / 100
    : base * fit.mult;
  return { value, fit, usable: value > 0 };
}

/** @param {WithInfo} monster @param {string} stat */
export function baseValue(monster, stat) {
  return /** @type {Record<string, any>} */ (monster.info)[stat] ?? 0;
}

/** @param {string} stat @param {number} value */
export function fmtStat(stat, value) {
  if (stat === 'price') return euro.format(value);
  return String(Math.round(value * 10) / 10);
}
