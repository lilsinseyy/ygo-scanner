import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';
import { applyTrade, tradeBalance } from '../../js/trade.js';
import { sanitizeEntry, WISHLIST } from '../../js/collection.js';

const item = (name, price, qty = 1, extra = {}) => ({ name, price, qty, cardId: null, code: '', ...extra });
const entry = (id, name, quantity, extra = {}) => sanitizeEntry({ id, name, quantity, ...extra });

test('Bilanz: leer, fair, bedenklich, unfair', () => {
  assert.equal(tradeBalance({ give: [], get: [] }).level, 'none');
  const fair = tradeBalance({ give: [item('A', 10)], get: [item('B', 9.5)] });
  assert.equal(fair.level, 'good');
  assert.equal(fair.diff, -0.5);
  assert.equal(tradeBalance({ give: [item('A', 10)], get: [item('B', 8)] }).level, 'warn');
  assert.equal(tradeBalance({ give: [item('A', 10)], get: [item('B', 5)] }).level, 'bad');
});

test('Bilanz rechnet mit Anzahl, fehlende Preise zählen als 0', () => {
  const b = tradeBalance({ give: [item('A', 2, 3)], get: [item('B', null, 4), item('C', 6)] });
  assert.equal(b.give, 6);
  assert.equal(b.get, 6);
  assert.equal(b.diff, 0);
});

test('Gegebene Karte wird abgezogen, leerer Eintrag verschwindet', () => {
  const r = applyTrade([entry('a', 'Kuriboh', 2), entry('b', 'Raigeki', 1)],
    { give: [item('Raigeki', 5, 1, { entryId: 'b' }), item('Kuriboh', 1, 1, { entryId: 'a' })], get: [] }, 'main');
  assert.deepEqual(r.collection.map((e) => [e.name, e.quantity]), [['Kuriboh', 1]]);
  assert.deepEqual(r.emptied, ['b']);
  assert.equal(r.missing, 0);
});

test('ohne Eintrag gewählt: passende Karte außerhalb der Wunschliste', () => {
  const r = applyTrade([entry('w', 'Kuriboh', 5, { collectionId: WISHLIST }), entry('a', 'Kuriboh', 1)],
    { give: [item('Kuriboh', 1, 1)], get: [] }, 'main');
  assert.equal(r.collection.find((e) => e.id === 'w').quantity, 5); // Wunschliste unangetastet
  assert.equal(r.collection.some((e) => e.id === 'a'), false);
});

test('mehr gegeben als vorhanden → als fehlend gezählt', () => {
  const r = applyTrade([entry('a', 'Kuriboh', 1)], { give: [item('Kuriboh', 1, 3)], get: [] }, 'main');
  assert.equal(r.missing, 2);
});

test('Bekommenes landet in der Ziel-Sammlung und verschwindet von der Wunschliste', () => {
  const r = applyTrade([entry('w', 'Dunkler Magier', 1, { collectionId: WISHLIST, cardId: 46986414 })],
    { give: [], get: [item('Dunkler Magier', 20, 1, { cardId: 46986414 })] }, 'o1');
  assert.equal(r.collection.length, 1);
  assert.equal(r.collection[0].collectionId, 'o1');
  assert.equal(r.collection[0].note, 'aus Tausch');
});

test('die übergebene Sammlung wird nicht verändert', () => {
  const before = [entry('a', 'Kuriboh', 2)];
  applyTrade(before, { give: [item('Kuriboh', 1, 2, { entryId: 'a' })], get: [] }, 'main');
  assert.equal(before[0].quantity, 2);
});
