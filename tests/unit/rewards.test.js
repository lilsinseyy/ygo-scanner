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

test('jeder Titel und jeder Spiel-Orden hat einen eigenen Ordensentwurf', async () => {
  const { MEDAL_DESIGNS } = await import('../../js/medals.js');
  const { TITLES, gameBadges } = await import('../../js/rewards.js');
  const missing = [
    ...TITLES.filter((t) => t.id !== 'none' && !MEDAL_DESIGNS[`t:${t.id}`]).map((t) => `t:${t.id}`),
    ...gameBadges(getProfile()).filter((b) => !MEDAL_DESIGNS[b.key]).map((b) => b.key),
  ];
  assert.deepEqual(missing, []);
});

test('Belohnungen haben eindeutige IDs', async () => {
  const { TITLES, FRAMES, BACKS, gameBadges } = await import('../../js/rewards.js');
  for (const list of [TITLES, FRAMES, BACKS, gameBadges(getProfile()).map((b) => ({ id: b.key }))]) {
    const ids = list.map((x) => x.id);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
  }
});

test('Spiel-Titel schalten genau an ihrer Schwelle frei', async () => {
  const { TITLES } = await import('../../js/rewards.js');
  const xpOf = (name) => RANKS.find((r) => r.key === name).xp;
  /** @type {[string, (n: number) => object, number][]} Titel, Profil zu n, Schwelle */
  const cases = [
    ['zombie', (n) => ({ raceWins: { Zombie: n } }), 20],
    ['fairy', (n) => ({ raceWins: { Fairy: n } }), 20],
    ['deep', (n) => ({ raceWins: { Aqua: n - 10, Fish: 5, 'Sea Serpent': 5 } }), 20],
    ['pyro', (n) => ({ raceWins: { Pyro: n } }), 20],
    ['thunder', (n) => ({ raceWins: { Thunder: n } }), 20],
    ['rock', (n) => ({ raceWins: { Rock: n } }), 20],
    ['nature', (n) => ({ raceWins: { Plant: n - 1, Insect: 1 } }), 20],
    ['primeval', (n) => ({ raceWins: { Dinosaur: n - 7, Reptile: 7 } }), 20],
    ['mind', (n) => ({ raceWins: { Psychic: n - 2, Cyberse: 2 } }), 20],
    ['immaculate', (n) => ({ perfect: n }), 25],
    ['rescuer', (n) => ({ counterSaves: n }), 10],
    ['stalemate', (n) => ({ draws: n }), 10],
    ['unbeaten', (n) => ({ bestStreak: n }), 25],
    ['missionlegend', (n) => ({ missionsDone: n }), 100],
    ['weekhero', (n) => ({ weekliesDone: n }), 10],
    ['marathon', (n) => ({ games: n }), 500],
    ['duelist500', (n) => ({ wins: n }), 500],
    ['legend', (n) => ({ xp: n }), xpOf('Legende')],
    ['duelgod', (n) => ({ xp: n }), xpOf('Duellgott')],
    ['seasoned', (n) => ({ wins: n }), 50],
    ['centurion', (n) => ({ wins: n }), 100],
    ['regular', (n) => ({ games: n }), 50],
    ['tireless', (n) => ({ games: n }), 1000],
    ['rounds', (n) => ({ roundsWon: n }), 1000],
    ['archmage', (n) => ({ spellsUsed: n }), 200],
    ['trapmaster', (n) => ({ trapsTriggered: n }), 50],
    ['guardian', (n) => ({ counterSaves: n }), 50],
    ['perfection', (n) => ({ perfect: n }), 100],
    ['frenzy', (n) => ({ bestStreak: n }), 50],
    ['thrifty', (n) => ({ cheapWins: n }), 50],
    ['allrounder', (n) => ({ statWins: { atk: 40, def: 12, lv: 10, price: n } }), 10],
    ['tribes', (n) => ({ raceWins: Object.fromEntries(['Dragon', 'Zombie', 'Fairy', 'Pyro', 'Rock', 'Aqua', 'Fish', 'Plant', 'Insect', 'Machine'].map((r, i) => [r, i < n ? 5 : 4])) }), 10],
    ['favorite', (n) => ({ cardWins: { 46986414: n, 89631139: 3 } }), 25],
    ['weeklegend', (n) => ({ weekliesDone: n }), 50],
    ['champion', (n) => ({ xp: n }), xpOf('Champion')],
    ['king', (n) => ({ xp: n }), xpOf('König der Spiele')],
    ['skydragon', (n) => ({ xp: n }), xpOf('Himmelsdrache')],
    ['keeper', (n) => ({ xp: n }), xpOf('Millenniums-Hüter')],
  ];
  for (const [id, profileAt, threshold] of cases) {
    const title = TITLES.find((t) => t.id === id);
    assert.ok(title, id);
    resetStorage();
    saveProfile(profileAt(threshold - 1));
    assert.equal(title.ok(getProfile()), false, `${id} schon bei ${threshold - 1}`);
    saveProfile(profileAt(threshold));
    assert.equal(title.ok(getProfile()), true, `${id} nicht bei ${threshold}`);
  }
});

test('erstes Unentschieden bringt einen Orden', () => {
  const r = awardGame(stats({ roundsWon: 2, roundsLost: 2 }), 'draw', 0);
  assert.ok(r.newBadges.some((b) => b.key === 'draw'));
  assert.equal(awardGame(stats({ roundsWon: 2, roundsLost: 2 }), 'draw', 0).newBadges.some((b) => b.key === 'draw'), false);
});
