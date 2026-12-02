'use strict';

/* =========================================================
   YGO Scanner – js/rewards.js
   Belohnungen fürs Kartenduell:
   - Ränge (Punkte) – schalten stärkere Gegner frei
   - Titel (für besondere Leistungen, frei wählbar)
   - Tages- und Wochenmissionen
   - Freischaltbares: Kartenrahmen, Rückseiten, Spielfelder
   - Siege je Karte mit „Ass“, Spiel-Abzeichen
   ========================================================= */

const PROFILE_KEY = 'ygo.gameProfile';
const MISSIONS_KEY = 'ygo.missions';

const RANKS = [
  { name: 'Neuling', xp: 0, icon: '🌱' },
  { name: 'Lehrling', xp: 150, icon: '📘' },
  { name: 'Duellant', xp: 300, icon: '⚔️' },
  { name: 'Veteran', xp: 600, icon: '🗡️' },
  { name: 'Elite-Duellant', xp: 1000, icon: '🛡️' },
  { name: 'Champion', xp: 1700, icon: '🏆' },
  { name: 'Duell-Meister', xp: 2500, icon: '🔥' },
  { name: 'Großmeister', xp: 3700, icon: '💠' },
  { name: 'König der Spiele', xp: 5000, icon: '👑' },
  { name: 'Legende', xp: 7500, icon: '🌟' },
  { name: 'Pharao', xp: 10000, icon: '☥' },
];
const rankAt = (name) => RANKS.findIndex((r) => r.name === name);

// Gegnerstufen: zufällige Wertwahl, „bessere“ Stapel, Punkte-Multiplikator, nötiger Rang
const DIFFICULTY = [
  { label: 'Leicht', randomStat: 0.4, steal: 0, xpMult: 1, minRank: 0 },
  { label: 'Normal', randomStat: 0.2, steal: 0, xpMult: 1.2, minRank: rankAt('Duellant') },
  { label: 'Stark', randomStat: 0.1, steal: 0.25, xpMult: 1.5, minRank: rankAt('Elite-Duellant') },
  { label: 'Meister', randomStat: 0, steal: 0.4, xpMult: 2, minRank: rankAt('Duell-Meister') },
  { label: 'König', randomStat: 0, steal: 0.55, xpMult: 2.5, minRank: rankAt('König der Spiele') },
  { label: 'Pharao', randomStat: 0, steal: 0.7, xpMult: 3, minRank: rankAt('Pharao') },
];

const ACE_MIN_WINS = 3;

// Testmodus: alles ansehen und auswählen, ohne den echten Fortschritt zu verändern
const UNLOCK_ALL_KEY = 'ygo.unlockAll';
const unlockAllOn = () => load(UNLOCK_ALL_KEY, false) === true;
const available = (item, profile) => unlockAllOn() || item.ok(profile);

/* ---------- Profil ---------- */

function getProfile() {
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

const saveProfile = (profile) => save(PROFILE_KEY, { ...(load(PROFILE_KEY, {}) ?? {}), ...profile });

function rankIndex(xp) {
  let index = 0;
  RANKS.forEach((r, i) => { if (xp >= r.xp) index = i; });
  return index;
}

function rankProgress(xp) {
  const i = rankIndex(xp);
  const next = RANKS[i + 1];
  if (!next) return { rank: RANKS[i], index: i, next: null, pct: 100, text: `${xp} Punkte – höchster Rang!` };
  const pct = Math.round(((xp - RANKS[i].xp) / (next.xp - RANKS[i].xp)) * 100);
  return { rank: RANKS[i], index: i, next, pct, text: `${xp} / ${next.xp} Punkte bis ${next.icon} ${next.name}` };
}

// Ass = Karte mit den meisten Siegen (mindestens 3)
function aceEntryId(profile = getProfile()) {
  const best = Object.entries(profile.cardWins).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= ACE_MIN_WINS ? best[0] : null;
}

const atRank = (name) => (p) => rankIndex(p.xp) >= rankAt(name);
const race = (name, n) => (p) => (p.raceWins[name] ?? 0) >= n;
const stat = (name, n) => (p) => (p.statWins[name] ?? 0) >= n;

/* ---------- Titel ---------- */

const TITLES = [
  { id: 'none', name: 'Kein Titel', need: 'immer verfügbar', ok: () => true },
  { id: 'rookie', name: 'Frischling', need: 'erstes Spiel', ok: (p) => p.games >= 1 },
  { id: 'dragon', name: 'Drachenbändiger', need: '20 Runden mit Drachen gewonnen', ok: race('Dragon', 20) },
  { id: 'spellcaster', name: 'Hexenmeister', need: '20 Runden mit Hexern gewonnen', ok: race('Spellcaster', 20) },
  { id: 'warrior', name: 'Kriegsherr', need: '20 Runden mit Kriegern gewonnen', ok: race('Warrior', 20) },
  { id: 'fiend', name: 'Herr der Unterwelt', need: '20 Runden mit Unterweltlern gewonnen', ok: race('Fiend', 20) },
  { id: 'machine', name: 'Maschinist', need: '20 Runden mit Maschinen gewonnen', ok: race('Machine', 20) },
  { id: 'beast', name: 'Bestienzähmer', need: '20 Runden mit Ungeheuern gewonnen', ok: (p) => ['Beast', 'Beast-Warrior', 'Winged Beast'].reduce((s, r) => s + (p.raceWins[r] ?? 0), 0) >= 20 },
  { id: 'spells', name: 'Zauberkundiger', need: '50 Zauber eingesetzt', ok: (p) => p.spellsUsed >= 50 },
  { id: 'traps', name: 'Fallensteller', need: '10 Fallen ausgelöst', ok: (p) => p.trapsTriggered >= 10 },
  { id: 'bargain', name: 'Schnäppchenjäger', need: '10 Runden mit Karten unter 1 € gewonnen', ok: (p) => p.cheapWins >= 10 },
  { id: 'price', name: 'Preistreiber', need: '30 Runden über den Preis gewonnen', ok: stat('price', 30) },
  { id: 'stars', name: 'Sternendeuter', need: '30 Runden über die Stufe gewonnen', ok: stat('lv', 30) },
  { id: 'wall', name: 'Eiserne Mauer', need: '30 Runden über die DEF gewonnen', ok: stat('def', 30) },
  { id: 'attack', name: 'Sturmangreifer', need: '50 Runden über die ATK gewonnen', ok: stat('atk', 50) },
  { id: 'flawless', name: 'Unbesiegbar', need: '3 perfekte Spiele', ok: (p) => p.perfect >= 3 },
  { id: 'streak', name: 'Seriensieger', need: '10 Siege in Folge', ok: (p) => p.bestStreak >= 10 },
  { id: 'missions', name: 'Missionsprofi', need: '25 Missionen erfüllt', ok: (p) => p.missionsDone >= 25 },
  { id: 'veteran', name: 'Altgedienter', need: '100 Spiele', ok: (p) => p.games >= 100 },
  { id: 'pharaoh', name: 'Der Pharao', need: 'Rang Pharao', ok: atRank('Pharao') },
];

/* ---------- Freischaltbares ---------- */

const FRAMES = [
  { id: 'standard', label: 'Standard', need: 'immer verfügbar', ok: () => true },
  { id: 'holo', label: 'Glanz', need: 'Rang Duellant', ok: atRank('Duellant') },
  { id: 'ice', label: 'Eisblau', need: 'Rang Veteran', ok: atRank('Veteran') },
  { id: 'gold', label: 'Gold', need: 'Rang Elite-Duellant', ok: atRank('Elite-Duellant') },
  { id: 'shadow', label: 'Schatten', need: 'Rang Champion', ok: atRank('Champion') },
  { id: 'millennium', label: 'Millennium', need: 'Rang Duell-Meister', ok: atRank('Duell-Meister') },
  { id: 'scales', label: 'Drachenschuppe', need: 'Titel Drachenbändiger', ok: race('Dragon', 20) },
  { id: 'arcane', label: 'Arkan', need: 'Titel Hexenmeister', ok: race('Spellcaster', 20) },
  { id: 'royal', label: 'Königlich', need: 'Rang König der Spiele', ok: atRank('König der Spiele') },
  { id: 'rainbow', label: 'Regenbogen', need: 'Rang Pharao', ok: atRank('Pharao') },
];
const BACKS = [
  { id: 'standard', label: 'Standard', need: 'immer verfügbar', ok: () => true },
  { id: 'dragon', label: 'Drachenschuppen', need: 'erster Sieg', ok: (p) => p.wins >= 1 },
  { id: 'stars', label: 'Sternenhimmel', need: '10 Siege', ok: (p) => p.wins >= 10 },
  { id: 'eye', label: 'Millenniums-Auge', need: 'perfektes Spiel', ok: (p) => p.perfect >= 1 },
  { id: 'flame', label: 'Flammen', need: '5 Siege in Folge', ok: (p) => p.bestStreak >= 5 },
  { id: 'ocean', label: 'Tiefsee', need: 'erste Wochenmission', ok: (p) => p.weekliesDone >= 1 },
  { id: 'stack', label: 'Kartenstapel', need: '100 Spiele', ok: (p) => p.games >= 100 },
  { id: 'void', label: 'Leere', need: 'Rang Großmeister', ok: atRank('Großmeister') },
  { id: 'sun', label: 'Sonnenscheibe', need: 'Rang Pharao', ok: atRank('Pharao') },
];
const FIELDS = [
  { id: 'standard', label: 'Standard', need: 'immer verfügbar', ok: () => true },
  { id: 'forest', label: 'Wald', need: '5 Missionen erfüllt', ok: (p) => p.missionsDone >= 5 },
  { id: 'night', label: 'Sternennacht', need: '15 Missionen erfüllt', ok: (p) => p.missionsDone >= 15 },
  { id: 'volcano', label: 'Vulkan', need: '30 Missionen erfüllt', ok: (p) => p.missionsDone >= 30 },
  { id: 'shadows', label: 'Reich der Schatten', need: 'Titel Fallensteller', ok: (p) => p.trapsTriggered >= 10 },
  { id: 'temple', label: 'Tempel', need: '60 Missionen erfüllt', ok: (p) => p.missionsDone >= 60 },
];

const UNLOCK_GROUPS = [
  { key: 'title', label: 'Titel', list: TITLES.map((t) => ({ ...t, label: t.name })) },
  { key: 'frame', label: 'Kartenrahmen', list: FRAMES },
  { key: 'back', label: 'Rückseite', list: BACKS },
  { key: 'field', label: 'Spielfeld', list: FIELDS },
];

function cosmetics(profile = getProfile()) {
  const raw = load(PROFILE_KEY, {}) ?? {};
  const pick = (list, id) => (list.find((x) => x.id === id && available(x, profile)) ?? list[0]).id;
  return { frame: pick(FRAMES, raw.frame), back: pick(BACKS, raw.back), field: pick(FIELDS, raw.field), title: pick(TITLES, raw.title) };
}

function titleName(profile = getProfile()) {
  const id = cosmetics(profile).title;
  return id === 'none' ? '' : TITLES.find((t) => t.id === id).name;
}

function setCosmetic(kind, id) {
  const raw = load(PROFILE_KEY, {}) ?? {};
  raw[kind] = id;
  save(PROFILE_KEY, raw);
  if (typeof refreshBinder === 'function') refreshBinder();
  if (kind === 'title') renderGameProfile();
}

function fillCosmeticSelect(select, list, current, profile) {
  select.replaceChildren();
  list.forEach((item) => {
    const unlocked = available(item, profile);
    const option = el('option', unlocked ? (item.label ?? item.name) : `🔒 ${item.label ?? item.name} – ${item.need}`, { value: item.id });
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

function gameBadges(profile = getProfile()) {
  return [
    ['⚔️', 'Erster Sieg', profile.wins >= 1],
    ['🏅', '10 Siege', profile.wins >= 10],
    ['🎖️', '50 Siege', profile.wins >= 50],
    ['💯', 'Perfektes Spiel', profile.perfect >= 1],
    ['🪤', 'Rettung durch Konterfalle', profile.counterSaves >= 1],
    ['🪙', 'Runde mit Karte unter 1 € gewonnen', profile.cheapWin || profile.cheapWins > 0],
    ['🔥', '5 Siege in Folge', profile.bestStreak >= 5],
    ['🃏', 'Ass gekürt', Boolean(aceEntryId(profile))],
    ['🎯', '10 Missionen erfüllt', profile.missionsDone >= 10],
    ['📅', 'Wochenmission erfüllt', profile.weekliesDone >= 1],
    ['🏷️', '5 Titel gesammelt', TITLES.filter((t) => t.id !== 'none' && t.ok(profile)).length >= 5],
    ['👑', 'König der Spiele', atRank('König der Spiele')(profile)],
    ['☥', 'Pharao', atRank('Pharao')(profile)],
  ];
}

/* ---------- Missionen ---------- */

// count(ctx) = Fortschritt, den ein Spiel bringt; ctx = { stats, outcome, difficulty, dailyDone }
const DAILY_POOL = [
  { id: 'win1', text: 'Gewinne ein Spiel', goal: 1, count: (c) => (c.outcome === 'win' ? 1 : 0) },
  { id: 'play2', text: 'Spiele 2 Partien', goal: 2, count: () => 1 },
  { id: 'rounds8', text: 'Gewinne 8 Runden', goal: 8, count: (c) => c.stats.roundsWon },
  { id: 'atk5', text: 'Gewinne 5 Runden über die ATK', goal: 5, count: (c) => c.stats.byStat.atk },
  { id: 'def3', text: 'Gewinne 3 Runden über die DEF', goal: 3, count: (c) => c.stats.byStat.def },
  { id: 'lv3', text: 'Gewinne 3 Runden über die Stufe', goal: 3, count: (c) => c.stats.byStat.lv },
  { id: 'price3', text: 'Gewinne 3 Runden über den Preis', goal: 3, count: (c) => c.stats.byStat.price },
  { id: 'spells3', text: 'Setze 3 Zauber ein', goal: 3, count: (c) => c.stats.spellsUsed },
  { id: 'fullhit', text: 'Gewinne eine Runde mit einem Volltreffer-Zauber', goal: 1, count: (c) => c.stats.fullHitWins },
  { id: 'streak5', text: 'Gewinne in einem Spiel 5 Runden hintereinander', goal: 1, count: (c) => (c.stats.bestRoundStreak >= 5 ? 1 : 0) },
  { id: 'cheap', text: 'Gewinne eine Runde mit einer Karte unter 1 €', goal: 1, count: (c) => c.stats.cheapWins },
  { id: 'trap', text: 'Löse eine deiner Fallen aus', goal: 1, count: (c) => c.stats.trapsTriggered },
  { id: 'close', text: 'Gewinne 2 knappe Runden (unter 10 % Abstand)', goal: 2, count: (c) => c.stats.closeWins },
  { id: 'hard', text: 'Gewinne gegen „Normal“ oder stärker', goal: 1, minRank: rankAt('Duellant'), count: (c) => (c.outcome === 'win' && c.difficulty >= 1 ? 1 : 0) },
  { id: 'perfect', text: 'Gewinne ein Spiel ohne verlorene Runde', goal: 1, minRank: rankAt('Duellant'), count: (c) => (c.outcome === 'win' && c.stats.roundsLost === 0 ? 1 : 0) },
];
const WEEKLY_POOL = [
  { id: 'wins5', text: 'Gewinne 5 Spiele', goal: 5, count: (c) => (c.outcome === 'win' ? 1 : 0) },
  { id: 'games10', text: 'Spiele 10 Partien', goal: 10, count: () => 1 },
  { id: 'rounds40', text: 'Gewinne 40 Runden', goal: 40, count: (c) => c.stats.roundsWon },
  { id: 'spells15', text: 'Setze 15 Zauber ein', goal: 15, count: (c) => c.stats.spellsUsed },
  { id: 'traps5', text: 'Löse 5 Fallen aus', goal: 5, count: (c) => c.stats.trapsTriggered },
  { id: 'fullhit3', text: 'Gewinne 3 Runden mit Volltreffer-Zaubern', goal: 3, count: (c) => c.stats.fullHitWins },
  { id: 'cheap5', text: 'Gewinne 5 Runden mit Karten unter 1 €', goal: 5, count: (c) => c.stats.cheapWins },
  { id: 'daily6', text: 'Erfülle 6 Tagesmissionen', goal: 6, count: (c) => c.dailyDone },
  { id: 'hard3', text: 'Gewinne 3 Spiele gegen „Stark“ oder stärker', goal: 3, minRank: rankAt('Elite-Duellant'), count: (c) => (c.outcome === 'win' && c.difficulty >= 2 ? 1 : 0) },
];
const DAILY_XP = 100;
const DAILY_ALL_XP = 100;
const WEEKLY_XP = 400;

const localDay = (date = new Date()) => date.toLocaleDateString('sv'); // JJJJ-MM-TT in Ortszeit
function weekKey(date = new Date()) {
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDay(monday);
}

function pickMissions(pool, seed, profile, n = 3) {
  const available = pool.filter((m) => (m.minRank ?? 0) <= rankIndex(profile.xp));
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // Mischen mit einem kleinen, vom Datum abhängigen Zufallsgenerator (gleiche Auswahl den ganzen Tag)
  const rest = [...available];
  const picked = [];
  while (picked.length < n && rest.length) {
    hash = (Math.imul(hash ^ (hash >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    picked.push(rest.splice((hash >>> 8) % rest.length, 1)[0]);
  }
  return picked;
}

function missionState(profile = getProfile()) {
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
function progressMissions(ctx, profile) {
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
    done.push({ id: 'all', text: 'Alle Tagesmissionen erfüllt', kind: 'Bonus', xp: DAILY_ALL_XP });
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
  if (typeof updateWidget === 'function') updateWidget();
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
    li.append(text, el('small', m.goal > 1 ? `${value}/${m.goal}` : finished ? 'erfüllt' : 'offen'));
    ul.append(li);
  });
  return ul;
}

function renderMissions() {
  if (!els.gameDaily) return;
  const { state, daily, weekly } = missionState();
  const allDone = state.allBonus;
  els.gameDaily.replaceChildren(
    el('strong', `🎯 Tagesmissionen (je +${DAILY_XP}, alle drei +${DAILY_ALL_XP} extra)`),
    missionList(daily, state.daily, state.dailyClaimed),
    el('strong', `📅 Wochenmissionen (je +${WEEKLY_XP}, neu ab Montag)`),
    missionList(weekly, state.weekly, state.weeklyClaimed),
  );
  els.gameDaily.classList.toggle('done', allDone);
}

/* ---------- Auswertung einer Partie ---------- */

function awardGame(stats, outcome, difficulty) {
  const profile = getProfile();
  const beforeRank = rankIndex(profile.xp);
  const beforeBadges = new Set(gameBadges(profile).filter((b) => b[2]).map((b) => b[1]));
  const beforeUnlocks = unlockedSet(profile);

  let xp = stats.roundsWon * 10 + stats.closeWins * 5 + stats.counterSaves * 20;
  const parts = [`${pl(stats.roundsWon, 'Runde', 'Runden')} gewonnen`];
  profile.games++;
  if (outcome === 'win') {
    profile.wins++;
    profile.streak++;
    profile.bestStreak = Math.max(profile.bestStreak, profile.streak);
    xp += 100;
    parts.push('Sieg +100');
    if (stats.roundsLost === 0) {
      xp += 100;
      profile.perfect++;
      parts.push('perfekt +100');
    }
    if (profile.streak > 1) {
      const bonus = 25 * Math.min(profile.streak - 1, 4);
      xp += bonus;
      parts.push(`Serie ${profile.streak} +${bonus}`);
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
  if (mult !== 1) parts.push(`Gegner ${DIFFICULTY[difficulty].label} ×${String(mult).replace('.', ',')}`);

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
    parts.push(`${m.kind} +${m.xp}`);
  });

  profile.xp += xp;
  saveProfile(profile);

  const afterRank = rankIndex(profile.xp);
  const newBadges = gameBadges(profile).filter((b) => b[2] && !beforeBadges.has(b[1]));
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

function rankBlock(profile = getProfile()) {
  const p = rankProgress(profile.xp);
  const box = el('div', null, { class: 'rank-block' });
  const head = el('div', null, { class: 'rank-head' });
  head.append(el('span', p.rank.icon, { class: 'rank-icon' }), el('strong', p.rank.name));
  const title = titleName(profile);
  if (title) head.append(el('em', `„${title}“`, { class: 'rank-title' }));
  const bar = el('div', null, { class: 'progress' });
  const fill = el('span');
  fill.style.width = `${p.pct}%`;
  bar.append(fill);
  box.append(head, bar, el('small', p.text));
  if (profile.games) {
    box.append(el('small', `${pl(profile.games, 'Spiel', 'Spiele')} · ${pl(profile.wins, 'Sieg', 'Siege')} · ${pl(profile.losses, 'Niederlage', 'Niederlagen')}${profile.streak > 1 ? ` · Serie ${profile.streak}` : ''}`));
  }
  return box;
}

// Übersicht aller Belohnungen mit Fortschritt
function renderUnlockOverview(profile) {
  if (!els.gameUnlocks) return;
  const total = UNLOCK_GROUPS.reduce((s, g) => s + g.list.length, 0);
  const have = UNLOCK_GROUPS.reduce((s, g) => s + g.list.filter((i) => i.ok(profile)).length, 0);
  els.gameUnlocksSummary.textContent = `🏆 Alle Belohnungen (${have}/${total})`;
  els.gameUnlocksBody.replaceChildren();
  const toggle = el('label', null, { class: 'series-toggle unlock-test' });
  const box = el('input', null, { type: 'checkbox', id: 'unlockAllToggle' });
  box.checked = unlockAllOn();
  toggle.append(box, el('span', '🧪 Testmodus: alles freischalten – zum Ansehen und Ausprobieren. Dein echter Fortschritt bleibt, Partien im Testmodus geben keine Punkte.'));
  els.gameUnlocksBody.append(toggle, previewGallery());
  UNLOCK_GROUPS.forEach((g) => {
    els.gameUnlocksBody.append(el('h4', g.plural ?? (g.label === 'Rückseite' ? 'Rückseiten' : g.label === 'Spielfeld' ? 'Spielfelder' : g.label)));
    const ul = el('ul', null, { class: 'unlock-list' });
    g.list.forEach((item) => {
      const ok = item.ok(profile);
      const li = el('li', null, { class: ok ? 'ok' : '' });
      li.append(el('span', `${ok ? '✓' : '🔒'} ${item.label}`), el('small', item.need));
      ul.append(li);
    });
    els.gameUnlocksBody.append(ul);
  });
  const ranks = el('ul', null, { class: 'unlock-list' });
  RANKS.forEach((r) => {
    const li = el('li', null, { class: profile.xp >= r.xp ? 'ok' : '' });
    li.append(el('span', `${r.icon} ${r.name}`), el('small', `${r.xp} Punkte`));
    ranks.append(li);
  });
  els.gameUnlocksBody.append(el('h4', 'Ränge'), ranks);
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
  section('Kartenrahmen', FRAMES, (f) => {
    const card = el('div', null, { class: `gcard monster attr-dark frame-${f.id}` });
    card.append(el('div', null, { class: 'gcard-body' }));
    return card;
  });
  section('Rückseiten', BACKS, (b) => {
    const card = el('div', null, { class: `gcard back back-${b.id}` });
    card.append(el('span', '?', { class: 'gcard-back' }));
    return card;
  });
  section('Spielfelder', FIELDS, (f) => el('div', null, { class: `field-swatch field-${f.id}` }));
  if (typeof SLEEVES !== 'undefined') {
    section('Hüllen (Ordner)', SLEEVES, (sl) => {
      const grid = el('div', null, { class: `binder-grid sleeve-${sl.id} sleeve-preview` });
      const pocket = el('div', null, { class: 'pocket' });
      pocket.append(el('div', null, { class: 'pocket-sample' }));
      grid.append(pocket);
      return grid;
    });
    section('Einbände (Ordner)', COVERS, (c) => {
      const lid = el('div', null, { class: 'cover-swatch' });
      lid.dataset.cover = c.id;
      lid.append(el('span', 'YGO', { class: 'lid-title' }));
      return lid;
    });
  }
  return wrap;
}

function renderGameProfile() {
  if (!els.gameProfile) return;
  const profile = getProfile();
  els.gameProfile.replaceChildren(rankBlock(profile));
  renderMissions();
  const look = cosmetics(profile);
  fillCosmeticSelect(els.gameTitle, TITLES, look.title, profile);
  fillCosmeticSelect(els.gameFrame, FRAMES, look.frame, profile);
  fillCosmeticSelect(els.gameBack, BACKS, look.back, profile);
  fillCosmeticSelect(els.gameField, FIELDS, look.field, profile);
  const rank = rankIndex(profile.xp);
  els.gameDifficulty.replaceChildren();
  DIFFICULTY.forEach((d, i) => {
    const open = unlockAllOn() || rank >= d.minRank;
    const option = el('option', open ? `${d.label} (Punkte ×${String(d.xpMult).replace('.', ',')})` : `🔒 ${d.label} – ab ${RANKS[d.minRank].name}`, { value: String(i) });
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

function selectedDifficulty() {
  const profile = getProfile();
  const d = maxDifficulty(profile, Number.parseInt(els.gameDifficulty.value, 10) || 0);
  if (profile.difficulty !== d) saveProfile({ difficulty: d });
  return d;
}

function initRewards() {
  renderGameProfile();
  els.gameUnlocksBody.addEventListener('change', (event) => {
    if (event.target.id !== 'unlockAllToggle') return;
    save(UNLOCK_ALL_KEY, event.target.checked);
    renderGameProfile();
    if (typeof refreshBinder === 'function') refreshBinder();
    showToast(event.target.checked ? '🧪 Testmodus an: alle Belohnungen auswählbar.' : 'Testmodus aus: wieder dein echter Stand.');
  });
  [['title', els.gameTitle], ['frame', els.gameFrame], ['back', els.gameBack], ['field', els.gameField]].forEach(([kind, select]) => {
    select.addEventListener('change', () => setCosmetic(kind, select.value));
  });
}
