// Spielstand des Kartenspiels (Rang, Siege, Statistik) und Testmodus

import { load, save } from './store.js';

export const PROFILE_KEY = 'ygo.gameProfile';

// Testmodus: alles ansehen und auswählen, ohne den echten Fortschritt zu verändern
export const UNLOCK_ALL_KEY = 'ygo.unlockAll';

export const unlockAllOn = () => load(UNLOCK_ALL_KEY, false) === true;

export function getProfile() {
  const raw = load(PROFILE_KEY, {}) ?? {};
  /** @param {unknown} v */
  const int = (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
  /** @param {unknown} obj */
  const counts = (obj) => {
    /** @type {Record<string, number>} */
    const out = {};
    if (obj && typeof obj === 'object') Object.entries(obj).forEach(([k, v]) => { if (int(v)) out[String(k).slice(0, 64)] = int(v); });
    return out;
  };
  return {
    xp: int(raw.xp), games: int(raw.games), wins: int(raw.wins), losses: int(raw.losses), draws: int(raw.draws),
    streak: int(raw.streak), bestStreak: int(raw.bestStreak), perfect: int(raw.perfect),
    counterSaves: int(raw.counterSaves), cheapWin: Boolean(raw.cheapWin), cheapWins: int(raw.cheapWins),
    roundsWon: int(raw.roundsWon), spellsUsed: int(raw.spellsUsed), trapsTriggered: int(raw.trapsTriggered),
    missionsDone: int(raw.missionsDone), weekliesDone: int(raw.weekliesDone),
    cardWins: counts(raw.cardWins), raceWins: counts(raw.raceWins), statWins: counts(raw.statWins),
    difficulty: int(raw.difficulty),
  };
}

/** @param {Partial<Profile>} profile */
export const saveProfile = (profile) => save(PROFILE_KEY, { ...(load(PROFILE_KEY, {}) ?? {}), ...profile });
