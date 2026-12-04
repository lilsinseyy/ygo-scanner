// Kennzahlen der Sammlung für Freischaltungen und Sammler-Level (Karten, Wert, komplette Sets, Scan-Serie)

import { entryValue, getCollection, WISHLIST } from './collection.js';
import { dataVersion, load } from './store.js';
import { getOpenings } from './openings.js';
import { SETS_INFO_KEY, splitCode } from './sets.js';

export const SCAN_DAYS_KEY = 'ygo.scanDays';

// längste Serie aufeinanderfolgender Scan-Tage
export function longestScanStreak() {
  const days = load(SCAN_DAYS_KEY, []);
  if (!Array.isArray(days) || !days.length) return 0;
  const sorted = [...new Set(days)].sort();
  let best = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const gap = Math.round((Date.parse(sorted[i]) - Date.parse(sorted[i - 1])) / 86_400_000);
    run = gap === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

function completeSets(owned) {
  const sets = load(SETS_INFO_KEY, null)?.sets;
  if (!sets) return 0;
  const have = {};
  owned.forEach((e) => {
    const code = splitCode(e.code);
    if (code) (have[code.prefix] ??= new Set()).add(code.num);
  });
  return Object.entries(have).filter(([prefix, nums]) => sets[prefix]?.total && nums.size >= sets[prefix].total).length;
}

let collStats = null;

let collStatsVersion = -1;

function collectionStats() {
  if (collStats && collStatsVersion === dataVersion()) return collStats;
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const singles = owned.filter((e) => e.kind !== 'sealed');
  collStats = {
    cards: singles.reduce((s, e) => s + e.quantity, 0),
    value: owned.reduce((s, e) => s + entryValue(e), 0),
    maxPrice: singles.reduce((m, e) => Math.max(m, Number(e.price) || 0), 0),
    graded: owned.some((e) => e.gradeCompany),
    openings: getOpenings().length,
    sets: completeSets(singles),
    streak: longestScanStreak(),
  };
  collStatsVersion = dataVersion();
  return collStats;
}

export const cs = () => collectionStats();


export const cardsAtLeast = (n) => () => cs().cards >= n;
