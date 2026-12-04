import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clamp, localDay, pl, toPrice, weekKey } from '../../js/core.js';
import { levelForXp, xpForLevel } from '../../js/collector.js';

test('Preise: Text mit Komma, Rundung, ungültig → null', () => {
  assert.equal(toPrice('3,456'), 3.46);
  assert.equal(toPrice(2), 2);
  assert.equal(toPrice('abc'), null);
  assert.equal(toPrice(-1), null);
  assert.equal(toPrice(undefined), null);
});

test('Datum: Tag und Wochenbeginn (Montag)', () => {
  assert.equal(localDay(new Date(2026, 11, 4)), '2026-12-04');
  assert.equal(weekKey(new Date(2026, 11, 4)), '2026-11-30'); // Freitag → Montag davor
  assert.equal(weekKey(new Date(2026, 11, 6)), '2026-11-30'); // Sonntag gehört noch dazu
  assert.equal(weekKey(new Date(2026, 11, 7)), '2026-12-07');
});

test('Einzahl und Mehrzahl', () => {
  assert.equal(pl(1, 'Karte', 'Karten'), '1 Karte');
  assert.equal(pl(3, 'Karte', 'Karten'), '3 Karten');
});

test('Wert begrenzen', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-2, 0, 3), 0);
});

test('Sammler-Level: Punkte und Level passen zusammen', () => {
  assert.equal(xpForLevel(1), 0);
  for (const level of [1, 2, 5, 20, 99]) {
    assert.equal(levelForXp(xpForLevel(level)), level);
    assert.equal(levelForXp(xpForLevel(level + 1) - 1), level);
  }
  assert.equal(levelForXp(-50), 1);
});
