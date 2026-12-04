import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './setup.js';
import { getSales, SALES_KEY, saveSales } from '../../js/sales.js';
import { getOpenings, OPENINGS_KEY } from '../../js/openings.js';
import { getProfile, saveProfile } from '../../js/profile.js';
import { load, save } from '../../js/store.js';

beforeEach(resetStorage);

test('Verkäufe: kaputte Einträge raus, Werte begrenzt', () => {
  save(SALES_KEY, [{ name: 'Kuriboh', qty: '5000', price: '2,5' }, { qty: 1 }, null, 'x']);
  const [sale] = getSales();
  assert.equal(getSales().length, 1);
  assert.equal(sale.qty, 999);
  assert.equal(sale.price, 2.5);
  assert.ok(sale.id && sale.date);
});

test('Verkäufe: es bleiben höchstens die letzten 1000', () => {
  saveSales(Array.from({ length: 1005 }, (_, i) => ({ id: String(i), name: 'K', qty: 1, price: 1 })));
  const stored = load(SALES_KEY, []);
  assert.equal(stored.length, 1000);
  assert.equal(stored[0].id, '5');
});

test('Booster-Öffnungen: Packungen begrenzt, Züge geprüft', () => {
  save(OPENINGS_KEY, [{ set: 'LOB', packs: 0, cost: '3,99', pulls: [{ name: 'Dunkler Magier', rarity: 'Ultra Rare' }, { rarity: 'x' }] }, { packs: 2 }]);
  const [o] = getOpenings();
  assert.equal(getOpenings().length, 1);
  assert.equal(o.packs, 1);
  assert.equal(o.cost, 3.99);
  assert.deepEqual(o.pulls.map((p) => p.name), ['Dunkler Magier']);
});

test('Spielstand: Unsinn wird zu 0, Speichern ergänzt statt zu überschreiben', () => {
  save('ygo.gameProfile', { xp: -5, wins: 2.5, cardWins: { 1: 3, 2: -1 } });
  assert.equal(getProfile().xp, 0);
  assert.equal(getProfile().wins, 0);
  assert.deepEqual(getProfile().cardWins, { 1: 3 });
  saveProfile({ xp: 50 });
  saveProfile({ wins: 1 });
  assert.equal(getProfile().xp, 50);
  assert.equal(getProfile().wins, 1);
});
