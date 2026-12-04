/* =========================================================
   YGO Scanner – js/rewards.js
   Belohnungen fürs Kartenduell:
   - Ränge (Punkte) – schalten stärkere Gegner frei
   - Titel (für besondere Leistungen, frei wählbar)
   - Tages- und Wochenmissionen
   - Freischaltbares: Kartenrahmen, Rückseiten, Spielfelder
   - Siege je Karte mit „Ass“, Spiel-Orden
   ========================================================= */

import { _t } from './i18n.js';
import { el, els, Events, load, localDay, pl, save, UNLOCK_GROUPS, weekKey } from './core.js';
import { setIconText, withIcon } from './icons.js';
import { showToast } from './ui.js';
import { collectorProgress, collectorStats } from './collector.js';
import { MEDAL_DESIGNS, medalBadge, medalList, rankDesign } from './medals.js';
import { COVERS, SLEEVES } from './sleeves.js';

export const PROFILE_KEY = 'ygo.gameProfile';
const MISSIONS_KEY = 'ygo.missions';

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
const rankAt = (key) => RANKS.findIndex((r) => r.key === key);

// Gegnerstufen: zufällige Wertwahl, „bessere“ Stapel, Punkte-Multiplikator, nötiger Rang
export const DIFFICULTY = [
  { label: _t('Leicht'), randomStat: 0.4, steal: 0, xpMult: 1, minRank: 0 },
  { label: _t('Normal'), randomStat: 0.2, steal: 0, xpMult: 1.2, minRank: rankAt('Duellant') },
  { label: _t('Stark'), randomStat: 0.1, steal: 0.25, xpMult: 1.5, minRank: rankAt('Elite-Duellant') },
  { label: _t('Meister'), randomStat: 0, steal: 0.4, xpMult: 2, minRank: rankAt('Duell-Meister') },
  { label: _t('König'), randomStat: 0, steal: 0.55, xpMult: 2.5, minRank: rankAt('König der Spiele') },
  { label: _t('Pharao'), randomStat: 0, steal: 0.7, xpMult: 3, minRank: rankAt('Pharao') },
];

const ACE_MIN_WINS = 3;

// Testmodus: alles ansehen und auswählen, ohne den echten Fortschritt zu verändern
const UNLOCK_ALL_KEY = 'ygo.unlockAll';
export const unlockAllOn = () => load(UNLOCK_ALL_KEY, false) === true;
export const available = (item, profile) => unlockAllOn() || item.ok(profile);

/* ---------- Profil ---------- */

export function getProfile() {
  const raw = load(PROFILE_KEY, {}) ?? {};
  const int = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const counts = (obj) => {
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

export const saveProfile = (profile) => save(PROFILE_KEY, { ...(load(PROFILE_KEY, {}) ?? {}), ...profile });

export function rankIndex(xp) {
  let index = 0;
  RANKS.forEach((r, i) => { if (xp >= r.xp) index = i; });
  return index;
}

function rankProgress(xp) {
  const i = rankIndex(xp);
  const next = RANKS[i + 1];
  if (!next) return { rank: RANKS[i], index: i, next: null, pct: 100, text: _t('{0} Punkte – höchster Rang!', xp) };
  const pct = Math.round(((xp - RANKS[i].xp) / (next.xp - RANKS[i].xp)) * 100);
  return { rank: RANKS[i], index: i, next, pct, text: _t('{0} / {1} Punkte bis {2} {3}', xp, next.xp, next.icon, next.name) };
}

// Ass = Karte mit den meisten Siegen (mindestens 3)
export function aceEntryId(profile = getProfile()) {
  const best = Object.entries(profile.cardWins).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= ACE_MIN_WINS ? best[0] : null;
}

export const atRank = (name) => (p) => rankIndex(p.xp) >= rankAt(name);
const race = (name, n) => (p) => (p.raceWins[name] ?? 0) >= n;
const stat = (name, n) => (p) => (p.statWins[name] ?? 0) >= n;

/* ---------- Titel ---------- */

export const TITLES = [
  { id: 'none', name: _t('Kein Titel'), need: _t('immer verfügbar'), ok: () => true },
  { id: 'rookie', name: _t('Frischling'), need: _t('erstes Spiel'), ok: (p) => p.games >= 1 },
  { id: 'dragon', name: _t('Drachenbändiger'), need: _t('20 Runden mit Drachen gewonnen'), ok: race('Dragon', 20) },
  { id: 'spellcaster', name: _t('Hexenmeister'), need: _t('20 Runden mit Hexern gewonnen'), ok: race('Spellcaster', 20) },
  { id: 'warrior', name: _t('Kriegsherr'), need: _t('20 Runden mit Kriegern gewonnen'), ok: race('Warrior', 20) },
  { id: 'fiend', name: _t('Herr der Unterwelt'), need: _t('20 Runden mit Unterweltlern gewonnen'), ok: race('Fiend', 20) },
  { id: 'machine', name: _t('Maschinist'), need: _t('20 Runden mit Maschinen gewonnen'), ok: race('Machine', 20) },
  { id: 'beast', name: _t('Bestienzähmer'), need: _t('20 Runden mit Ungeheuern gewonnen'), ok: (p) => ['Beast', 'Beast-Warrior', 'Winged Beast'].reduce((s, r) => s + (p.raceWins[r] ?? 0), 0) >= 20 },
  { id: 'spells', name: _t('Zauberkundiger'), need: _t('50 Zauber eingesetzt'), ok: (p) => p.spellsUsed >= 50 },
  { id: 'traps', name: _t('Fallensteller'), need: _t('10 Fallen ausgelöst'), ok: (p) => p.trapsTriggered >= 10 },
  { id: 'bargain', name: _t('Schnäppchenjäger'), need: _t('10 Runden mit Karten unter 1 € gewonnen'), ok: (p) => p.cheapWins >= 10 },
  { id: 'price', name: _t('Preistreiber'), need: _t('30 Runden über den Preis gewonnen'), ok: stat('price', 30) },
  { id: 'stars', name: _t('Sternendeuter'), need: _t('30 Runden über die Stufe gewonnen'), ok: stat('lv', 30) },
  { id: 'wall', name: _t('Eiserne Mauer'), need: _t('30 Runden über die DEF gewonnen'), ok: stat('def', 30) },
  { id: 'attack', name: _t('Sturmangreifer'), need: _t('50 Runden über die ATK gewonnen'), ok: stat('atk', 50) },
  { id: 'flawless', name: _t('Unbesiegbar'), need: _t('3 perfekte Spiele'), ok: (p) => p.perfect >= 3 },
  { id: 'streak', name: _t('Seriensieger'), need: _t('10 Siege in Folge'), ok: (p) => p.bestStreak >= 10 },
  { id: 'missions', name: _t('Missionsprofi'), need: _t('25 Missionen erfüllt'), ok: (p) => p.missionsDone >= 25 },
  { id: 'veteran', name: _t('Altgedienter'), need: _t('100 Spiele'), ok: (p) => p.games >= 100 },
  { id: 'pharaoh', name: _t('Der Pharao'), need: _t('Rang Pharao'), ok: atRank('Pharao') },
  { id: 'eternal', name: _t('Der Ewige'), need: _t('Rang Ewiger Pharao'), ok: atRank('Ewiger Pharao') },
  // Sammler-Titel (aus der Sammlung, siehe collector.js)
  { id: 'archivist', name: _t('Archivar'), need: _t('1.000 verschiedene Karten'), ok: () => collectorStats().distinct >= 1000 },
  { id: 'hoarder', name: _t('Kartenberg'), need: _t('10.000 Karten'), ok: () => collectorStats().cards >= 10000 },
  { id: 'treasurer', name: _t('Schatzmeister'), need: _t('Sammlungswert über 10.000 €'), ok: () => collectorStats().value >= 10000 },
  { id: 'completist', name: _t('Set-Vollender'), need: _t('10 komplette Sets'), ok: () => collectorStats().setsComplete >= 10 },
  { id: 'ghost', name: _t('Geisterjäger'), need: _t('10 Ghost-/Starlight-Karten'), ok: () => collectorStats().prestige >= 10 },
  { id: 'polyglot', name: _t('Polyglott'), need: _t('Karten in 6 Sprachen'), ok: () => collectorStats().langs >= 6 },
  { id: 'firsted', name: _t('Erstauflagen-Baron'), need: _t('250× 1. Auflage'), ok: () => collectorStats().firstEd >= 250 },
  { id: 'packrat', name: _t('Booster-Süchtiger'), need: _t('250 Booster geöffnet'), ok: () => collectorStats().openings >= 250 },
  { id: 'relentless', name: _t('Der Unaufhaltsame'), need: _t('100 Tage am Stück gescannt'), ok: () => collectorStats().streak >= 100 },
  { id: 'curator', name: _t('Kurator'), need: _t('Sammler-Level 30'), ok: () => collectorProgress().level >= 30 },
  { id: 'cardgod', name: _t('Kartengott'), need: _t('Sammler-Level 100'), ok: () => collectorProgress().level >= 100 },
];

/* ---------- Freischaltbares ---------- */

export const FRAMES = [
  { id: 'standard', label: _t('Standard'), need: _t('immer verfügbar'), ok: () => true },
  { id: 'holo', label: _t('Glanz'), need: _t('Rang Duellant'), ok: atRank('Duellant') },
  { id: 'ice', label: _t('Eisblau'), need: _t('Rang Veteran'), ok: atRank('Veteran') },
  { id: 'gold', label: _t('Gold'), need: _t('Rang Elite-Duellant'), ok: atRank('Elite-Duellant') },
  { id: 'shadow', label: _t('Schatten'), need: _t('Rang Champion'), ok: atRank('Champion') },
  { id: 'millennium', label: _t('Millennium'), need: _t('Rang Duell-Meister'), ok: atRank('Duell-Meister') },
  { id: 'scales', label: _t('Drachenschuppe'), need: _t('Titel Drachenbändiger'), ok: race('Dragon', 20) },
  { id: 'arcane', label: _t('Arkan'), need: _t('Titel Hexenmeister'), ok: race('Spellcaster', 20) },
  { id: 'royal', label: _t('Königlich'), need: _t('Rang König der Spiele'), ok: atRank('König der Spiele') },
  { id: 'rainbow', label: _t('Regenbogen'), need: _t('Rang Pharao'), ok: atRank('Pharao') },
];
export const BACKS = [
  { id: 'standard', label: _t('Standard'), need: _t('immer verfügbar'), ok: () => true },
  { id: 'dragon', label: _t('Drachenschuppen'), need: _t('erster Sieg'), ok: (p) => p.wins >= 1 },
  { id: 'stars', label: _t('Sternenhimmel'), need: _t('10 Siege'), ok: (p) => p.wins >= 10 },
  { id: 'eye', label: _t('Millenniums-Auge'), need: _t('perfektes Spiel'), ok: (p) => p.perfect >= 1 },
  { id: 'flame', label: _t('Flammen'), need: _t('5 Siege in Folge'), ok: (p) => p.bestStreak >= 5 },
  { id: 'ocean', label: _t('Tiefsee'), need: _t('erste Wochenmission'), ok: (p) => p.weekliesDone >= 1 },
  { id: 'stack', label: _t('Kartenstapel'), need: _t('100 Spiele'), ok: (p) => p.games >= 100 },
  { id: 'void', label: _t('Leere'), need: _t('Rang Großmeister'), ok: atRank('Großmeister') },
  { id: 'sun', label: _t('Sonnenscheibe'), need: _t('Rang Pharao'), ok: atRank('Pharao') },
];
const FIELDS = [
  { id: 'standard', label: _t('Standard'), need: _t('immer verfügbar'), ok: () => true },
  { id: 'forest', label: _t('Wald'), need: _t('5 Missionen erfüllt'), ok: (p) => p.missionsDone >= 5 },
  { id: 'night', label: _t('Sternennacht'), need: _t('15 Missionen erfüllt'), ok: (p) => p.missionsDone >= 15 },
  { id: 'volcano', label: _t('Vulkan'), need: _t('30 Missionen erfüllt'), ok: (p) => p.missionsDone >= 30 },
  { id: 'shadows', label: _t('Reich der Schatten'), need: _t('Titel Fallensteller'), ok: (p) => p.trapsTriggered >= 10 },
  { id: 'temple', label: _t('Tempel'), need: _t('60 Missionen erfüllt'), ok: (p) => p.missionsDone >= 60 },
];

// Spiel-Belohnungen stehen in der Liste vorn – egal, wer sich vorher eingetragen hat
UNLOCK_GROUPS.unshift(...[
  { key: 'title', label: _t('Titel'), plural: _t('Titel'), list: TITLES.map((t) => ({ ...t, label: t.name })) },
  { key: 'frame', label: _t('Kartenrahmen'), plural: _t('Kartenrahmen'), list: FRAMES },
  { key: 'back', label: _t('Rückseite'), plural: _t('Rückseiten'), list: BACKS },
  { key: 'field', label: _t('Spielfeld'), plural: _t('Spielfelder'), list: FIELDS },
]);

export function cosmetics(profile = getProfile()) {
  const raw = load(PROFILE_KEY, {}) ?? {};
  const pick = (list, id) => (list.find((x) => x.id === id && available(x, profile)) ?? list[0]).id;
  return { frame: pick(FRAMES, raw.frame), back: pick(BACKS, raw.back), field: pick(FIELDS, raw.field), title: pick(TITLES, raw.title) };
}

export function titleName(profile = getProfile()) {
  const id = cosmetics(profile).title;
  return id === 'none' ? '' : TITLES.find((t) => t.id === id).name;
}

function setCosmetic(kind, id) {
  const raw = load(PROFILE_KEY, {}) ?? {};
  raw[kind] = id;
  save(PROFILE_KEY, raw);
  Events.emit('looks:changed');
  if (kind === 'title') renderGameProfile();
}

export function fillCosmeticSelect(select, list, current, profile) {
  select.replaceChildren();
  list.forEach((item) => {
    const unlocked = available(item, profile);
    const option = el('option', unlocked ? (item.label ?? item.name) : `${item.label ?? item.name} – ${item.need}`, { value: item.id });
    option.disabled = !unlocked;
    select.append(option);
  });
  select.value = current;
}

// Alles, was gerade freigeschaltet ist (zum Vergleich vorher/nachher)
function unlockedSet(profile) {
  const out = new Set();
  UNLOCK_GROUPS.forEach((g) => g.list.forEach((item) => { if (item.ok(profile) && item.id !== 'standard' && item.id !== 'none') out.add(`${g.label}: ${item.label}`); }));
  return out;
}

/* ---------- Abzeichen ---------- */

// Orden aus dem Kartenspiel; key = Ordensdesign in medals.js
export function gameBadges(profile = getProfile()) {
  return [
    ['win1', '⚔️', _t('Erster Sieg'), profile.wins >= 1],
    ['win10', '🏅', _t('10 Siege'), profile.wins >= 10],
    ['win50', '🎖️', _t('50 Siege'), profile.wins >= 50],
    ['perfect', '💯', _t('Perfektes Spiel'), profile.perfect >= 1],
    ['counter', '🪤', _t('Rettung durch Konterfalle'), profile.counterSaves >= 1],
    ['cheap', '🪙', _t('Runde mit Karte unter 1 € gewonnen'), profile.cheapWin || profile.cheapWins > 0],
    ['streak5', '🔥', _t('5 Siege in Folge'), profile.bestStreak >= 5],
    ['ace', '🃏', _t('Ass gekürt'), Boolean(aceEntryId(profile))],
    ['missions10', '🎯', _t('10 Missionen erfüllt'), profile.missionsDone >= 10],
    ['weekly', '📅', _t('Wochenmission erfüllt'), profile.weekliesDone >= 1],
    ['titles5', '🏷️', _t('5 Titel gesammelt'), TITLES.filter((t) => t.id !== 'none' && t.ok(profile)).length >= 5],
    ['king', '👑', _t('König der Spiele'), atRank('König der Spiele')(profile)],
    ['pharaoh', '☥', _t('Pharao'), atRank('Pharao')(profile)],
  ].map(([key, icon, label, done]) => ({ key, icon, label, done: Boolean(done) }));
}

/* ---------- Missionen ---------- */

// count(ctx) = Fortschritt, den ein Spiel bringt; ctx = { stats, outcome, difficulty, dailyDone }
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


function pickMissions(pool, seed, profile, n = 3) {
  const open = pool.filter((m) => (m.minRank ?? 0) <= rankIndex(profile.xp));
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // Mischen mit einem kleinen, vom Datum abhängigen Zufallsgenerator (gleiche Auswahl den ganzen Tag)
  const rest = [...open];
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
  const daily = state.dailyIds.map((id) => DAILY_POOL.find((m) => m.id === id)).filter(Boolean);
  const weekly = state.weeklyIds.map((id) => WEEKLY_POOL.find((m) => m.id === id)).filter(Boolean);
  return { state, daily, weekly };
}

// Fortschritt eines Spiels eintragen; gibt die gerade erfüllten Missionen zurück
export function progressMissions(ctx, profile) {
  const { state, daily, weekly } = missionState(profile);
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

function renderMissions() {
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

/* ---------- Auswertung einer Partie ---------- */

export function awardGame(stats, outcome, difficulty) {
  const profile = getProfile();
  const beforeRank = rankIndex(profile.xp);
  const beforeBadges = new Set(gameBadges(profile).filter((b) => b.done).map((b) => b.key));
  const beforeUnlocks = unlockedSet(profile);

  let xp = stats.roundsWon * 10 + stats.closeWins * 5 + stats.counterSaves * 20;
  const parts = [`${pl(stats.roundsWon, 'Runde', 'Runden')} gewonnen`];
  profile.games++;
  if (outcome === 'win') {
    profile.wins++;
    profile.streak++;
    profile.bestStreak = Math.max(profile.bestStreak, profile.streak);
    xp += 100;
    parts.push(_t('Sieg +100'));
    if (stats.roundsLost === 0) {
      xp += 100;
      profile.perfect++;
      parts.push(_t('perfekt +100'));
    }
    if (profile.streak > 1) {
      const bonus = 25 * Math.min(profile.streak - 1, 4);
      xp += bonus;
      parts.push(_t('Serie {0} +{1}', profile.streak, bonus));
    }
  } else if (outcome === 'draw') {
    profile.draws++;
    xp += 40;
  } else {
    profile.losses++;
    profile.streak = 0;
    xp += 20;
  }
  const mult = DIFFICULTY[difficulty]?.xpMult ?? 1;
  xp = Math.round(xp * mult);
  if (mult !== 1) parts.push(_t('Gegner {0} ×{1}', DIFFICULTY[difficulty].label, String(mult).replace('.', ',')));

  // Zähler für Titel
  profile.roundsWon += stats.roundsWon;
  profile.counterSaves += stats.counterSaves;
  profile.spellsUsed += stats.spellsUsed;
  profile.trapsTriggered += stats.trapsTriggered;
  profile.cheapWins += stats.cheapWins;
  if (stats.cheapWins) profile.cheapWin = true;
  const add = (target, source) => Object.entries(source).forEach(([k, n]) => { if (n) target[k] = (target[k] ?? 0) + n; });
  add(profile.cardWins, stats.cardWins);
  add(profile.raceWins, stats.byRace);
  add(profile.statWins, stats.byStat);

  // Missionen
  const missions = progressMissions({ stats, outcome, difficulty, dailyDone: 0 }, profile);
  missions.forEach((m) => {
    xp += m.xp;
    parts.push(`${_t(m.kind)} +${m.xp}`);
  });

  profile.xp += xp;
  saveProfile(profile);

  const afterRank = rankIndex(profile.xp);
  const newBadges = gameBadges(profile).filter((b) => b.done && !beforeBadges.has(b.key));
  const newUnlocks = [...unlockedSet(profile)].filter((u) => !beforeUnlocks.has(u));
  const unlockedLevels = DIFFICULTY.filter((d) => d.minRank > beforeRank && d.minRank <= afterRank);
  const mvp = Object.entries(stats.cardWins).sort((a, b) => b[1] - a[1])[0] ?? null;
  return {
    xp, parts, profile, missions,
    rankUp: afterRank > beforeRank ? RANKS[afterRank] : null,
    unlocked: unlockedLevels.at(-1) ?? null,
    newBadges, newUnlocks, mvp,
  };
}

/* ---------- Anzeige ---------- */

export function rankBlock(profile = getProfile()) {
  const p = rankProgress(profile.xp);
  const box = el('div', null, { class: 'rank-block' });
  const head = el('div', null, { class: 'rank-head' });
  head.append(medalBadge(rankDesign(p.index), p.rank.icon, 'rank-icon medal-mini'), el('strong', p.rank.name));
  const title = titleName(profile);
  if (title) head.append(el('em', `„${title}“`, { class: 'rank-title' }));
  const bar = el('div', null, { class: 'progress' });
  const fill = el('span');
  fill.style.width = `${p.pct}%`;
  bar.append(fill);
  box.append(head, bar, el('small', p.text));
  if (profile.games) {
    box.append(el('small', `${pl(profile.games, 'Spiel', 'Spiele')} · ${pl(profile.wins, 'Sieg', 'Siege')} · ${pl(profile.losses, 'Niederlage', 'Niederlagen')}${profile.streak > 1 ? _t(' · Serie {0}', profile.streak) : ''}`));
  }
  return box;
}

// Übersicht aller Belohnungen mit Fortschritt
function renderUnlockOverview(profile) {
  if (!els.gameUnlocks) return;
  const total = UNLOCK_GROUPS.reduce((s, g) => s + g.list.length, 0);
  const have = UNLOCK_GROUPS.reduce((s, g) => s + g.list.filter((i) => i.ok(profile)).length, 0);
  setIconText(els.gameUnlocksSummary, 'trophy', _t('Alle Belohnungen ({0}/{1})', have, total));
  els.gameUnlocksBody.replaceChildren();
  const toggle = el('label', null, { class: 'series-toggle unlock-test' });
  const box = el('input', null, { type: 'checkbox', id: 'unlockAllToggle' });
  box.checked = unlockAllOn();
  toggle.append(box, el('span', _t('Testmodus: alles freischalten – zum Ansehen und Ausprobieren. Dein echter Fortschritt bleibt, Partien im Testmodus geben keine Punkte.')));
  els.gameUnlocksBody.append(toggle, previewGallery());
  UNLOCK_GROUPS.forEach((g) => {
    els.gameUnlocksBody.append(el('h4', g.plural ?? g.label));
    if (g.key === 'title') {
      // Titel als Orden
      els.gameUnlocksBody.append(medalList(TITLES.filter((t) => t.id !== 'none').map((t) => ({
        key: `t:${t.id}`, icon: MEDAL_DESIGNS[`t:${t.id}`]?.icon ?? '🏷️', label: t.name, need: t.need, done: t.ok(profile),
      }))));
      return;
    }
    const ul = el('ul', null, { class: 'unlock-list' });
    g.list.forEach((item) => {
      const ok = item.ok(profile);
      const li = el('li', null, { class: ok ? 'ok' : '' });
      li.append(ok ? el('span', `✓ ${item.label}`) : withIcon(el('span', item.label), 'lock'), el('small', item.need));
      ul.append(li);
    });
    els.gameUnlocksBody.append(ul);
  });
  els.gameUnlocksBody.append(el('h4', _t('Ränge')), medalList(RANKS.map((r, i) => ({
    key: `rank:${i}`, design: rankDesign(i), icon: r.icon, label: r.name, need: _t('{0} Punkte', r.xp), done: profile.xp >= r.xp,
  }))));
}

// Vorschau aller Rahmen, Rückseiten und Spielfelder (bewegt)
function previewGallery() {
  const wrap = el('div', null, { class: 'preview-gallery' });
  const section = (title, items, make) => {
    wrap.append(el('h4', title));
    const grid = el('div', null, { class: 'preview-grid' });
    items.forEach((item) => {
      const fig = el('figure');
      fig.append(make(item), el('figcaption', item.label));
      grid.append(fig);
    });
    wrap.append(grid);
  };
  section(_t('Kartenrahmen'), FRAMES, (f) => {
    const card = el('div', null, { class: `gcard monster attr-dark frame-${f.id}` });
    card.append(el('div', null, { class: 'gcard-body' }));
    return card;
  });
  section(_t('Rückseiten'), BACKS, (b) => {
    const card = el('div', null, { class: `gcard back back-${b.id}` });
    card.append(el('span', '?', { class: 'gcard-back' }));
    return card;
  });
  section(_t('Spielfelder'), FIELDS, (f) => el('div', null, { class: `field-swatch field-${f.id}` }));
  if (typeof SLEEVES !== 'undefined') {
    section(_t('Hüllen (Ordner)'), SLEEVES, (sl) => {
      const grid = el('div', null, { class: `binder-grid sleeve-${sl.id} sleeve-preview` });
      const pocket = el('div', null, { class: 'pocket' });
      pocket.append(el('div', null, { class: 'pocket-sample' }));
      grid.append(pocket);
      return grid;
    });
    section(_t('Einbände (Ordner)'), COVERS, (c) => {
      const lid = el('div', null, { class: 'cover-swatch' });
      lid.dataset.cover = c.id;
      lid.append(el('span', 'YGO', { class: 'lid-title' }));
      return lid;
    });
  }
  return wrap;
}

export function renderGameProfile() {
  if (!els.gameProfile) return;
  const profile = getProfile();
  els.gameProfile.replaceChildren(rankBlock(profile));
  renderMissions();
  const look = cosmetics(profile);
  fillCosmeticSelect(els.gameTitleSelect, TITLES, look.title, profile);
  fillCosmeticSelect(els.gameFrame, FRAMES, look.frame, profile);
  fillCosmeticSelect(els.gameBack, BACKS, look.back, profile);
  fillCosmeticSelect(els.gameField, FIELDS, look.field, profile);
  const rank = rankIndex(profile.xp);
  els.gameDifficulty.replaceChildren();
  DIFFICULTY.forEach((d, i) => {
    const open = unlockAllOn() || rank >= d.minRank;
    const option = el('option', open ? _t('{0} (Punkte ×{1})', d.label, String(d.xpMult).replace('.', ',')) : _t('{0} – ab {1}', d.label, RANKS[d.minRank].name), { value: String(i) });
    option.disabled = !open;
    els.gameDifficulty.append(option);
  });
  els.gameDifficulty.value = String(maxDifficulty(profile, profile.difficulty));
  renderUnlockOverview(profile);
}

function maxDifficulty(profile, wanted) {
  const rank = rankIndex(profile.xp);
  let d = Math.min(wanted, DIFFICULTY.length - 1);
  while (!unlockAllOn() && d > 0 && DIFFICULTY[d].minRank > rank) d--;
  return d;
}

export function selectedDifficulty() {
  const profile = getProfile();
  const d = maxDifficulty(profile, Number.parseInt(els.gameDifficulty.value, 10) || 0);
  if (profile.difficulty !== d) saveProfile({ difficulty: d });
  return d;
}

export function initRewards() {
  renderGameProfile();
  els.gameUnlocksBody.addEventListener('change', (event) => {
    if (event.target.id !== 'unlockAllToggle') return;
    save(UNLOCK_ALL_KEY, event.target.checked);
    renderGameProfile();
    Events.emit('looks:changed');
    showToast(event.target.checked ? _t('Testmodus an: alle Belohnungen auswählbar.') : _t('Testmodus aus: wieder dein echter Stand.'));
  });
  [['title', els.gameTitleSelect], ['frame', els.gameFrame], ['back', els.gameBack], ['field', els.gameField]].forEach(([kind, select]) => {
    select.addEventListener('change', () => setCosmetic(kind, select.value));
  });
}
