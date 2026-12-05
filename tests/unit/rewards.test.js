import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './setup.js';
import { awardGame } from '../../js/rewards.js';
import { rankIndex, RANKS } from '../../js/ranks.js';
import { getProfile, saveProfile } from '../../js/profile.js';

const stats = (over = {}) => ({
  roundsWon: 0, roundsLost: 0, closeWins: 0, counterSaves: 0, spellsUsed: 0, trapsTriggered: 0, cheapWins: 0,
  cardWins: {}, byRace: {}, byStat: {}, ...over,
});
// Punkte ohne Missionen (die hängen vom Tag ab)
const baseXp = (r) => r.xp - r.missions.reduce((s, m) => s + m.xp, 0);

beforeEach(resetStorage);

test('Rang aus den Punkten', () => {
  assert.equal(rankIndex(0), 0);
  assert.equal(rankIndex(RANKS[1].xp), 1);
  assert.equal(rankIndex(RANKS[1].xp - 1), 0);
  assert.equal(rankIndex(10 ** 9), RANKS.length - 1);
});

test('Sieg: Runden, Sieg- und Perfekt-Bonus', () => {
  const r = awardGame(stats({ roundsWon: 5, closeWins: 1 }), 'win', 0);
  assert.equal(baseXp(r), 5 * 10 + 5 + 100 + 100);
  assert.equal(r.profile.wins, 1);
  assert.equal(r.profile.perfect, 1);
  assert.equal(r.parts[0], '5 Runden gewonnen');
});

test('Siegesserie gibt steigenden Bonus, höchstens viermal', () => {
  saveProfile({ streak: 7, bestStreak: 7 });
  const r = awardGame(stats({ roundsWon: 1, roundsLost: 1 }), 'win', 0);
  assert.equal(baseXp(r), 10 + 100 + 25 * 4);
  assert.equal(r.profile.streak, 8);
  assert.equal(r.profile.bestStreak, 8);
});

test('Niederlage beendet die Serie, gibt aber Trostpunkte', () => {
  saveProfile({ streak: 3, bestStreak: 3 });
  const r = awardGame(stats({ roundsWon: 2, roundsLost: 5 }), 'loss', 0);
  assert.equal(baseXp(r), 20 + 20);
  assert.equal(r.profile.streak, 0);
  assert.equal(r.profile.bestStreak, 3);
  assert.equal(r.profile.losses, 1);
});

test('stärkerer Gegner vervielfacht die Punkte', () => {
  const r = awardGame(stats({ roundsWon: 2, roundsLost: 1 }), 'draw', 1);
  assert.equal(baseXp(r), Math.round((20 + 40) * 1.2));
});

test('Punkte und Zähler werden gespeichert, Rangaufstieg wird gemeldet', () => {
  saveProfile({ xp: RANKS[1].xp - 10 });
  const r = awardGame(stats({ roundsWon: 3, cardWins: { 46986414: 2 }, byRace: { Dragon: 2 } }), 'win', 0);
  assert.equal(getProfile().xp, RANKS[1].xp - 10 + r.xp);
  assert.equal(r.rankUp?.name, RANKS[rankIndex(getProfile().xp)].name);
  assert.equal(getProfile().cardWins[46986414], 2);
  assert.equal(getProfile().raceWins.Dragon, 2);
  assert.deepEqual(r.mvp, ['46986414', 2]);
});
