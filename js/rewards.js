'use strict';

/* =========================================================
   YGO Scanner – js/rewards.js
   Belohnungen fürs Kartenduell: Erfahrungspunkte und Ränge
   (schalten stärkere Gegner frei), Siege je Karte mit „Ass“,
   Spiel-Abzeichen.
   ========================================================= */

const PROFILE_KEY = 'ygo.gameProfile';

const RANKS = [
  { name: 'Neuling', xp: 0, icon: '🌱' },
  { name: 'Duellant', xp: 300, icon: '⚔️' },
  { name: 'Elite-Duellant', xp: 1000, icon: '🛡️' },
  { name: 'Duell-Meister', xp: 2500, icon: '🔥' },
  { name: 'König der Spiele', xp: 5000, icon: '👑' },
];

// Je Rang eine Gegnerstufe: zufällige Wertwahl, „bessere“ Stapel, Punkte-Multiplikator
const DIFFICULTY = [
  { label: 'Leicht', randomStat: 0.4, steal: 0, xpMult: 1 },
  { label: 'Normal', randomStat: 0.2, steal: 0, xpMult: 1.2 },
  { label: 'Stark', randomStat: 0.1, steal: 0.25, xpMult: 1.5 },
  { label: 'Meister', randomStat: 0, steal: 0.4, xpMult: 2 },
  { label: 'König', randomStat: 0, steal: 0.55, xpMult: 2.5 },
];

const ACE_MIN_WINS = 3;

function getProfile() {
  const raw = load(PROFILE_KEY, {}) ?? {};
  const int = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const wins = {};
  if (raw.cardWins && typeof raw.cardWins === 'object') {
    Object.entries(raw.cardWins).forEach(([k, v]) => { if (int(v)) wins[String(k).slice(0, 64)] = int(v); });
  }
  return {
    xp: int(raw.xp), games: int(raw.games), wins: int(raw.wins), losses: int(raw.losses), draws: int(raw.draws),
    streak: int(raw.streak), bestStreak: int(raw.bestStreak), perfect: int(raw.perfect),
    counterSaves: int(raw.counterSaves), cheapWin: Boolean(raw.cheapWin), roundsWon: int(raw.roundsWon),
    cardWins: wins, difficulty: int(raw.difficulty), dailies: int(raw.dailies),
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

function gameBadges(profile = getProfile()) {
  return [
    ['⚔️', 'Erster Sieg', profile.wins >= 1],
    ['🏅', '10 Siege', profile.wins >= 10],
    ['💯', 'Perfektes Spiel', profile.perfect >= 1],
    ['🪤', 'Rettung durch Konterfalle', profile.counterSaves >= 1],
    ['🪙', 'Runde mit Karte unter 1 € gewonnen', profile.cheapWin],
    ['🔥', '5 Siege in Folge', profile.bestStreak >= 5],
    ['🃏', 'Ass gekürt', Boolean(aceEntryId(profile))],
    ['👑', 'König der Spiele', rankIndex(profile.xp) === RANKS.length - 1],
  ];
}

/* Auswertung einer Partie */

function awardGame(stats, outcome, difficulty) {
  const profile = getProfile();
  const beforeRank = rankIndex(profile.xp);
  const beforeBadges = new Set(gameBadges(profile).filter((b) => b[2]).map((b) => b[1]));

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

  profile.xp += xp;
  const daily = checkDaily(stats, outcome, difficulty, profile);
  if (daily) {
    xp += DAILY_BONUS;
    parts.push(`Herausforderung +${DAILY_BONUS}`);
  }
  profile.roundsWon += stats.roundsWon;
  profile.counterSaves += stats.counterSaves;
  if (stats.cheapWin) profile.cheapWin = true;
  Object.entries(stats.cardWins).forEach(([id, n]) => { profile.cardWins[id] = (profile.cardWins[id] ?? 0) + n; });
  saveProfile(profile);

  const afterRank = rankIndex(profile.xp);
  const newBadges = gameBadges(profile).filter((b) => b[2] && !beforeBadges.has(b[1]));
  const mvp = Object.entries(stats.cardWins).sort((a, b) => b[1] - a[1])[0] ?? null;
  return {
    xp, parts, profile, daily,
    rankUp: afterRank > beforeRank ? RANKS[afterRank] : null,
    unlocked: afterRank > beforeRank ? DIFFICULTY[afterRank] : null,
    newBadges, mvp,
  };
}

/* Anzeige */

function rankBlock(profile = getProfile()) {
  const p = rankProgress(profile.xp);
  const box = el('div', null, { class: 'rank-block' });
  const head = el('div', null, { class: 'rank-head' });
  head.append(el('span', p.rank.icon, { class: 'rank-icon' }), el('strong', p.rank.name));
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

function renderGameProfile() {
  if (!els.gameProfile) return;
  const profile = getProfile();
  els.gameProfile.replaceChildren(rankBlock(profile));
  renderDaily();
  const look = cosmetics(profile);
  fillCosmeticSelect(els.gameFrame, FRAMES, look.frame, profile);
  fillCosmeticSelect(els.gameBack, BACKS, look.back, profile);
  const unlocked = rankIndex(profile.xp);
  const current = Math.min(profile.difficulty, unlocked);
  els.gameDifficulty.replaceChildren();
  DIFFICULTY.forEach((d, i) => {
    const option = el('option', i <= unlocked ? `${d.label} (Punkte ×${String(d.xpMult).replace('.', ',')})` : `🔒 ${d.label} – ab ${RANKS[i].name}`, { value: String(i) });
    if (i > unlocked) option.disabled = true;
    els.gameDifficulty.append(option);
  });
  els.gameDifficulty.value = String(current);
}

function selectedDifficulty() {
  const value = Number.parseInt(els.gameDifficulty.value, 10) || 0;
  const profile = getProfile();
  const d = Math.min(value, rankIndex(profile.xp));
  if (profile.difficulty !== d) saveProfile({ ...profile, difficulty: d });
  return d;
}

function initRewards() {
  renderGameProfile();
  els.gameFrame.addEventListener('change', () => setCosmetic('frame', els.gameFrame.value));
  els.gameBack.addEventListener('change', () => setCosmetic('back', els.gameBack.value));
}

/* ---------- Kartenrahmen und Rückseiten (freischaltbar) ---------- */

const FRAMES = [
  { id: 'standard', label: 'Standard', need: 'immer verfügbar', ok: () => true },
  { id: 'holo', label: 'Glanz', need: 'ab Rang Duellant', ok: (p) => rankIndex(p.xp) >= 1 },
  { id: 'gold', label: 'Gold', need: 'ab Rang Elite-Duellant', ok: (p) => rankIndex(p.xp) >= 2 },
  { id: 'millennium', label: 'Millennium', need: 'ab Rang Duell-Meister', ok: (p) => rankIndex(p.xp) >= 3 },
  { id: 'royal', label: 'Königlich', need: 'Rang König der Spiele', ok: (p) => rankIndex(p.xp) >= 4 },
];
const BACKS = [
  { id: 'standard', label: 'Standard', need: 'immer verfügbar', ok: () => true },
  { id: 'dragon', label: 'Drachenschuppen', need: 'erster Sieg', ok: (p) => p.wins >= 1 },
  { id: 'stars', label: 'Sternenhimmel', need: '10 Siege', ok: (p) => p.wins >= 10 },
  { id: 'eye', label: 'Millenniums-Auge', need: 'perfektes Spiel', ok: (p) => p.perfect >= 1 },
  { id: 'flame', label: 'Flammen', need: '5 Siege in Folge', ok: (p) => p.bestStreak >= 5 },
];

function cosmetics(profile = getProfile()) {
  const raw = load(PROFILE_KEY, {}) ?? {};
  const pick = (list, id) => (list.find((x) => x.id === id && x.ok(profile)) ?? list[0]).id;
  return { frame: pick(FRAMES, raw.frame), back: pick(BACKS, raw.back) };
}

function setCosmetic(kind, id) {
  const raw = load(PROFILE_KEY, {}) ?? {};
  raw[kind] = id;
  save(PROFILE_KEY, raw);
  if (typeof refreshBinder === 'function') refreshBinder();
}

function fillCosmeticSelect(select, list, current, profile) {
  select.replaceChildren();
  list.forEach((item) => {
    const unlocked = item.ok(profile);
    const option = el('option', unlocked ? item.label : `🔒 ${item.label} – ${item.need}`, { value: item.id });
    option.disabled = !unlocked;
    select.append(option);
  });
  select.value = current;
}

/* ---------- Tägliche Herausforderung ---------- */

const DAILY_KEY = 'ygo.daily';
const DAILY_BONUS = 150;
const CHALLENGES = [
  { id: 'win', text: 'Gewinne ein Spiel', test: (s, o) => o === 'win' },
  { id: 'lv3', text: 'Gewinne 3 Runden über die Stufe', test: (s) => s.byStat.lv >= 3 },
  { id: 'price3', text: 'Gewinne 3 Runden über den Preis', test: (s) => s.byStat.price >= 3 },
  { id: 'def3', text: 'Gewinne 3 Runden über die DEF', test: (s) => s.byStat.def >= 3 },
  { id: 'spells3', text: 'Setze in einem Spiel 3 Zauber ein', test: (s) => s.spellsUsed >= 3 },
  { id: 'perfectFit', text: 'Gewinne eine Runde mit einem Volltreffer-Zauber (gleicher Archetyp)', test: (s) => s.fullHitWin },
  { id: 'streak5', text: 'Gewinne 5 Runden hintereinander', test: (s) => s.bestRoundStreak >= 5 },
  { id: 'cheap', text: 'Gewinne eine Runde mit einer Karte unter 1 €', test: (s) => s.cheapWin },
  { id: 'hard', text: 'Gewinne gegen einen Gegner der Stufe „Normal“ oder stärker', test: (s, o, d) => o === 'win' && d >= 1, minRank: 1 },
];

const localDay = () => new Date().toLocaleDateString('sv'); // JJJJ-MM-TT in Ortszeit

function todaysChallenge(profile = getProfile()) {
  const day = localDay();
  const pool = CHALLENGES.filter((c) => (c.minRank ?? 0) <= rankIndex(profile.xp));
  let hash = 0;
  for (const ch of day) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const challenge = pool[hash % pool.length];
  const state = load(DAILY_KEY, {});
  return { challenge, day, done: state?.day === day && state?.done === true };
}

// Nach einem Spiel: Herausforderung geschafft? → Bonus (einmal pro Tag)
function checkDaily(stats, outcome, difficulty, profile) {
  const today = todaysChallenge(profile);
  if (today.done || !today.challenge.test(stats, outcome, difficulty)) return null;
  save(DAILY_KEY, { day: today.day, done: true, id: today.challenge.id });
  profile.xp += DAILY_BONUS;
  profile.dailies = (profile.dailies ?? 0) + 1;
  saveProfile({ ...load(PROFILE_KEY, {}), ...profile });
  return today.challenge;
}

function renderDaily() {
  if (!els.gameDaily) return;
  const { challenge, done } = todaysChallenge();
  els.gameDaily.replaceChildren(
    el('strong', done ? '✓ Herausforderung geschafft' : '🎯 Heutige Herausforderung'),
    el('span', `${challenge.text} (+${DAILY_BONUS} Punkte)`),
  );
  els.gameDaily.classList.toggle('done', done);
}
