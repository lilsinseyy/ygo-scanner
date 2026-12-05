import { _t } from './i18n.js';
import { el, els, localDay, present, weekKey } from './core.js';
import { withIcon } from './icons.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { getProfile } from './profile.js';
import { rankAt, rankIndex } from './ranks.js';

// Tages- und Wochenmissionen des Kartenspiels: Auswahl pro Tag/Woche, Fortschritt, Anzeige

const MISSIONS_KEY = 'ygo.missions';

/**
 * count(ctx) = Fortschritt, den ein Spiel bringt
 * @typedef {{ stats: GameStats, outcome: string, difficulty: number, dailyDone: number }} MissionContext
 * @typedef {{ id: string, text: string, goal: number, count: (c: MissionContext) => number, minRank?: number }} Mission
 * @typedef {import('./game.js').GameState['stats']} GameStats
 */

/** @type {Mission[]} */
const DAILY_POOL = [
  { id: 'win1', text: _t('Gewinne ein Spiel'), goal: 1, count: (c) => (c.outcome === 'win' ? 1 : 0) },
  { id: 'play2', text: _t('Spiele 2 Partien'), goal: 2, count: () => 1 },
  { id: 'rounds8', text: _t('Gewinne 8 Runden'), goal: 8, count: (c) => c.stats.roundsWon },
  { id: 'atk5', text: _t('Gewinne 5 Runden über die ATK'), goal: 5, count: (c) => c.stats.byStat.atk },
  { id: 'def3', text: _t('Gewinne 3 Runden über die DEF'), goal: 3, count: (c) => c.stats.byStat.def },
  { id: 'lv3', text: _t('Gewinne 3 Runden über die Stufe'), goal: 3, count: (c) => c.stats.byStat.lv },
  { id: 'price3', text: _t('Gewinne 3 Runden über den Preis'), goal: 3, count: (c) => c.stats.byStat.price },
  { id: 'spells3', text: _t('Setze 3 Zauber ein'), goal: 3, count: (c) => c.stats.spellsUsed },
  { id: 'fullhit', text: _t('Gewinne eine Runde mit einem Volltreffer-Zauber'), goal: 1, count: (c) => c.stats.fullHitWins },
  { id: 'streak5', text: _t('Gewinne in einem Spiel 5 Runden hintereinander'), goal: 1, count: (c) => (c.stats.bestRoundStreak >= 5 ? 1 : 0) },
  { id: 'cheap', text: _t('Gewinne eine Runde mit einer Karte unter 1 €'), goal: 1, count: (c) => c.stats.cheapWins },
  { id: 'trap', text: _t('Löse eine deiner Fallen aus'), goal: 1, count: (c) => c.stats.trapsTriggered },
  { id: 'close', text: _t('Gewinne 2 knappe Runden (unter 10 % Abstand)'), goal: 2, count: (c) => c.stats.closeWins },
  { id: 'hard', text: _t('Gewinne gegen „Normal“ oder stärker'), goal: 1, minRank: rankAt('Duellant'), count: (c) => (c.outcome === 'win' && c.difficulty >= 1 ? 1 : 0) },
  { id: 'perfect', text: _t('Gewinne ein Spiel ohne verlorene Runde'), goal: 1, minRank: rankAt('Duellant'), count: (c) => (c.outcome === 'win' && c.stats.roundsLost === 0 ? 1 : 0) },
];
/** @type {Mission[]} */
const WEEKLY_POOL = [
  { id: 'wins5', text: _t('Gewinne 5 Spiele'), goal: 5, count: (c) => (c.outcome === 'win' ? 1 : 0) },
  { id: 'games10', text: _t('Spiele 10 Partien'), goal: 10, count: () => 1 },
  { id: 'rounds40', text: _t('Gewinne 40 Runden'), goal: 40, count: (c) => c.stats.roundsWon },
  { id: 'spells15', text: _t('Setze 15 Zauber ein'), goal: 15, count: (c) => c.stats.spellsUsed },
  { id: 'traps5', text: _t('Löse 5 Fallen aus'), goal: 5, count: (c) => c.stats.trapsTriggered },
  { id: 'fullhit3', text: _t('Gewinne 3 Runden mit Volltreffer-Zaubern'), goal: 3, count: (c) => c.stats.fullHitWins },
  { id: 'cheap5', text: _t('Gewinne 5 Runden mit Karten unter 1 €'), goal: 5, count: (c) => c.stats.cheapWins },
  { id: 'daily6', text: _t('Erfülle 6 Tagesmissionen'), goal: 6, count: (c) => c.dailyDone },
  { id: 'hard3', text: _t('Gewinne 3 Spiele gegen „Stark“ oder stärker'), goal: 3, minRank: rankAt('Elite-Duellant'), count: (c) => (c.outcome === 'win' && c.difficulty >= 2 ? 1 : 0) },
];
const DAILY_XP = 100;
const DAILY_ALL_XP = 100;
const WEEKLY_XP = 400;

/** @param {Mission[]} pool @param {string} seed @param {Profile} profile */
function pickMissions(pool, seed, profile, n = 3) {
  const open = pool.filter((m) => (m.minRank ?? 0) <= rankIndex(profile.xp));
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // Mischen mit einem kleinen, vom Datum abhängigen Zufallsgenerator (gleiche Auswahl den ganzen Tag)
  const rest = [...open];
  /** @type {Mission[]} */
  const picked = [];
  while (picked.length < n && rest.length) {
    hash = (Math.imul(hash ^ (hash >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    picked.push(rest.splice((hash >>> 8) % rest.length, 1)[0]);
  }
  return picked;
}

export function missionState(profile = getProfile()) {
  const day = localDay();
  const week = weekKey();
  let state = load(MISSIONS_KEY, null);
  if (!state || typeof state !== 'object') state = {};
  if (state.day !== day) Object.assign(state, { day, daily: {}, dailyClaimed: [], allBonus: false, dailyIds: null });
  if (state.week !== week) Object.assign(state, { week, weekly: {}, weeklyClaimed: [], weeklyIds: null });
  // Auswahl einmal pro Tag/Woche festhalten (sonst ändert ein Rangaufstieg die Liste)
  if (!Array.isArray(state.dailyIds)) state.dailyIds = pickMissions(DAILY_POOL, day, profile).map((m) => m.id);
  if (!Array.isArray(state.weeklyIds)) state.weeklyIds = pickMissions(WEEKLY_POOL, `w${week}`, profile).map((m) => m.id);
  /** @type {Mission[]} */
  const daily = state.dailyIds.map((/** @type {string} */ id) => DAILY_POOL.find((m) => m.id === id)).filter(present);
  /** @type {Mission[]} */
  const weekly = state.weeklyIds.map((/** @type {string} */ id) => WEEKLY_POOL.find((m) => m.id === id)).filter(present);
  return { state, daily, weekly };
}

// Fortschritt eines Spiels eintragen; gibt die gerade erfüllten Missionen zurück
/** @param {MissionContext} ctx @param {Profile} profile */
export function progressMissions(ctx, profile) {
  const { state, daily, weekly } = missionState(profile);
  /** @type {{ id: string, text: string, kind: string, xp: number }[]} */
  const done = [];
  daily.forEach((m) => {
    if (state.dailyClaimed.includes(m.id)) return;
    state.daily[m.id] = Math.min(m.goal, (state.daily[m.id] ?? 0) + (m.count(ctx) || 0));
    if (state.daily[m.id] >= m.goal) {
      state.dailyClaimed.push(m.id);
      done.push({ ...m, kind: 'Tagesmission', xp: DAILY_XP });
    }
  });
  if (!state.allBonus && daily.length && daily.every((m) => state.dailyClaimed.includes(m.id))) {
    state.allBonus = true;
    done.push({ id: 'all', text: _t('Alle Tagesmissionen erfüllt'), kind: 'Bonus', xp: DAILY_ALL_XP });
  }
  const dailyDone = done.filter((m) => m.kind === 'Tagesmission').length;
  weekly.forEach((m) => {
    if (state.weeklyClaimed.includes(m.id)) return;
    state.weekly[m.id] = Math.min(m.goal, (state.weekly[m.id] ?? 0) + (m.count({ ...ctx, dailyDone }) || 0));
    if (state.weekly[m.id] >= m.goal) {
      state.weeklyClaimed.push(m.id);
      done.push({ ...m, kind: 'Wochenmission', xp: WEEKLY_XP });
    }
  });
  save(MISSIONS_KEY, state);
  Events.emit('missions:changed');
  profile.missionsDone += done.filter((m) => m.kind !== 'Bonus').length;
  profile.weekliesDone += done.filter((m) => m.kind === 'Wochenmission').length;
  return done;
}

/** @param {Mission[]} list @param {Record<string, number>} progress @param {string[]} claimed */
function missionList(list, progress, claimed) {
  const ul = el('ul', null, { class: 'mission-list' });
  list.forEach((m) => {
    const value = progress[m.id] ?? 0;
    const finished = claimed.includes(m.id);
    const li = el('li', null, { class: finished ? 'done' : '' });
    const text = el('div');
    text.append(el('span', `${finished ? '✓ ' : ''}${m.text}`));
    if (m.goal > 1) {
      const bar = el('div', null, { class: 'progress' });
      const fill = el('span');
      fill.style.width = `${Math.round((value / m.goal) * 100)}%`;
      bar.append(fill);
      text.append(bar);
    }
    li.append(text, el('small', m.goal > 1 ? `${value}/${m.goal}` : finished ? _t('erfüllt') : _t('offen')));
    ul.append(li);
  });
  return ul;
}

export function renderMissions() {
  if (!els.gameDaily) return;
  const { state, daily, weekly } = missionState();
  const allDone = state.allBonus;
  els.gameDaily.replaceChildren(
    withIcon(el('strong', _t('Tagesmissionen (je +{0}, alle drei +{1} extra)', DAILY_XP, DAILY_ALL_XP)), 'target'),
    missionList(daily, state.daily, state.dailyClaimed),
    withIcon(el('strong', _t('Wochenmissionen (je +{0}, neu ab Montag)', WEEKLY_XP)), 'calendar'),
    missionList(weekly, state.weekly, state.weeklyClaimed),
  );
  els.gameDaily.classList.toggle('done', allDone);
}
