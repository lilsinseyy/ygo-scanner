import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashMap, merge3, presence } from '../../js/merge.js';

const card = (id, quantity = 1) => ({ id, name: `Karte ${id}`, quantity });
const ids = (result) => result.list.map((x) => `${x.id}:${x.quantity}`).sort();

test('ohne gemeinsamen Stand: beide Seiten zusammen', () => {
  const r = merge3([card('a')], [card('b')]);
  assert.deepEqual(ids(r), ['a:1', 'b:1']);
  assert.deepEqual(r.fromRemote, ['b']);
  assert.equal(r.count.added, 1);
});

test('nur in Drive geändert → Drive gewinnt', () => {
  const base = hashMap([card('a', 1)]);
  const r = merge3([card('a', 1)], [card('a', 3)], base);
  assert.deepEqual(ids(r), ['a:3']);
  assert.equal(r.count.changed, 1);
});

test('nur hier geändert → hiesige Änderung bleibt', () => {
  const base = hashMap([card('a', 1)]);
  const r = merge3([card('a', 2)], [card('a', 1)], base);
  assert.deepEqual(ids(r), ['a:2']);
  assert.equal(r.count.changed, 0);
});

test('hier gelöscht, in Drive unverändert → bleibt gelöscht', () => {
  const base = hashMap([card('a'), card('b')]);
  const r = merge3([card('a')], [card('a'), card('b')], base);
  assert.deepEqual(ids(r), ['a:1']);
  assert.equal(r.count.removed, 1);
});

test('in Drive gelöscht, hier unverändert → wird hier gelöscht', () => {
  const base = hashMap([card('a'), card('b')]);
  const r = merge3([card('a'), card('b')], [card('a')], base);
  assert.deepEqual(ids(r), ['a:1']);
  assert.equal(r.count.removed, 1);
});

test('in Drive gelöscht, hier aber geändert → Änderung geht nicht verloren', () => {
  const base = hashMap([card('a', 1)]);
  const r = merge3([card('a', 5)], [], base);
  assert.deepEqual(ids(r), ['a:5']);
});

test('beide Seiten geändert → Konflikt, Entscheidung per resolve', () => {
  const base = hashMap([card('a', 1)]);
  const keepLocal = merge3([card('a', 2)], [card('a', 3)], base);
  assert.deepEqual(ids(keepLocal), ['a:2']);
  assert.equal(keepLocal.count.conflicts, 1);
  const higher = merge3([card('a', 2)], [card('a', 3)], base, { resolve: (l, r) => (r.quantity > l.quantity ? r : l) });
  assert.deepEqual(ids(higher), ['a:3']);
  assert.deepEqual(higher.fromRemote, ['a']);
});

test('presence: nur „da / nicht da“ zählt, Inhalt egal', () => {
  const base = hashMap([{ id: 's1', price: 1 }], presence);
  const r = merge3([{ id: 's1', price: 1 }], [{ id: 's1', price: 9 }], base, { hash: presence });
  assert.equal(r.list[0].price, 1);
  assert.equal(r.count.changed, 0);
});
