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
    cardWins: wins, difficulty: int(raw.difficulty),
  };
}

const saveProfile = (profile) => save(PROFILE_KEY, profile);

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
  const parts = [`${stats.roundsWon} Runden gewonnen`];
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
  profile.roundsWon += stats.roundsWon;
  profile.counterSaves += stats.counterSaves;
  if (stats.cheapWin) profile.cheapWin = true;
  Object.entries(stats.cardWins).forEach(([id, n]) => { profile.cardWins[id] = (profile.cardWins[id] ?? 0) + n; });
  saveProfile(profile);

  const afterRank = rankIndex(profile.xp);
  const newBadges = gameBadges(profile).filter((b) => b[2] && !beforeBadges.has(b[1]));
  const mvp = Object.entries(stats.cardWins).sort((a, b) => b[1] - a[1])[0] ?? null;
  return {
    xp, parts, profile,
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
    box.append(el('small', `${profile.games} Spiele · ${profile.wins} Siege · ${profile.losses} Niederlagen${profile.streak > 1 ? ` · Serie ${profile.streak}` : ''}`));
  }
  return box;
}

function renderGameProfile() {
  if (!els.gameProfile) return;
  const profile = getProfile();
  els.gameProfile.replaceChildren(rankBlock(profile));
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
}
