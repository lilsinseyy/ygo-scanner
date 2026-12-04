import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './setup.js';
import { getGoals, goalProgress, goalReached, saveGoals } from '../../js/goals-data.js';
import { saveCollection, sanitizeEntry, WISHLIST } from '../../js/collection.js';
import { saveDecks, sanitizeDeck } from '../../js/decks-data.js';
import { SETS_INFO_KEY, splitCode } from '../../js/sets.js';
import { save } from '../../js/store.js';

const entry = (name, extra = {}) => sanitizeEntry({ name, quantity: 1, ...extra });
const offline = (goal) => goalProgress(goal, { online: false });

beforeEach(resetStorage);

test('Set-Code zerlegen, auch Speed Duel', () => {
  assert.deepEqual(splitCode('LOB-DE005'), { prefix: 'LOB', num: '005' });
  assert.deepEqual(splitCode('sgx1-dea01'), { prefix: 'SGX1', num: 'A01' });
  assert.equal(splitCode('Kuriboh'), null);
});

test('Ziel „Anzahl Karten“: Wunschliste und versiegelte Produkte zählen nicht', async () => {
  saveCollection([entry('A', { quantity: 3 }), entry('B', { quantity: 5, collectionId: WISHLIST }), entry('Display', { kind: 'sealed', quantity: 2 })]);
  assert.deepEqual(await offline({ type: 'cards', ref: 10 }), { have: 3, total: 10 });
});

test('Ziel „Sammlungswert“ wird bei Erreichen gedeckelt', async () => {
  saveCollection([entry('A', { quantity: 2, price: 30 }), entry('B', { price: 50 })]);
  const p = await offline({ type: 'value', ref: 100 });
  assert.deepEqual(p, { have: 100, total: 100, money: true });
  assert.ok(goalReached(p));
});

test('Ziel „Deck komplett“: fehlende Karten mit Anzahl, Besitz per ID oder Name', async () => {
  saveDecks([sanitizeDeck({ id: 'd', name: 'Test', main: [{ id: 1, name: 'Kuriboh', qty: 3 }], side: [{ id: 2, name: 'Raigeki', qty: 1 }] })]);
  saveCollection([entry('Kuriboh', { cardId: 1, quantity: 2 }), entry('raigeki')]);
  const p = await offline({ type: 'deck', ref: 'd' });
  assert.equal(p.total, 4);
  assert.equal(p.have, 3);
  assert.deepEqual(p.missing.map((c) => [c.name, c.need]), [['Kuriboh', 1]]);
});

test('Ziel „Set komplett“ ohne Netz: nutzt die gespeicherten Set-Infos', async () => {
  save(SETS_INFO_KEY, { updated: new Date().toISOString(), sets: { LOB: { name: 'Legend of Blue Eyes', total: 3 } } });
  saveCollection([entry('A', { code: 'LOB-DE001' }), entry('B', { code: 'LOB-EN002' }), entry('C', { code: 'LOB-DE002' })]);
  assert.deepEqual(await offline({ type: 'set', ref: 'LOB' }), { have: 2, total: 3 });
});

test('unbekanntes Deck oder Set → kein Fortschritt', async () => {
  assert.equal(await offline({ type: 'deck', ref: 'gibtsnicht' }), null);
  assert.equal(await offline({ type: 'set', ref: 'XYZ' }), null);
  assert.equal(goalReached(null), false);
});

test('gespeicherte Ziele werden geprüft und begrenzt', () => {
  saveGoals([{ type: 'cards', ref: '250' }, { type: 'quatsch', ref: 1 }, { type: 'set', ref: null }, ...Array.from({ length: 20 }, () => ({ type: 'value', ref: 5 }))]);
  const goals = getGoals();
  assert.equal(goals.length, 12);
  assert.equal(goals[0].ref, 250);
  assert.ok(goals.every((g) => g.id));
});
