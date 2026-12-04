import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clamp, loadOnce, localDay, pl, present, toPrice, weekKey } from '../../js/core.js';
import { levelForXp, xpForLevel } from '../../js/collector.js';
import { cachedUntilChange, save } from '../../js/store.js';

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

test('Nur einmal laden – nach einem Fehler neu versuchen', async () => {
  let calls = 0;
  const get = loadOnce(async () => {
    calls++;
    if (calls === 1) throw new Error('offline');
    return calls;
  });
  await assert.rejects(get(), /offline/);
  assert.equal(await get(), 2);
  assert.equal(await get(), 2);
  assert.equal(calls, 2);
});

test('present filtert null und undefined, aber nicht 0 oder leere Texte', () => {
  assert.deepEqual([0, null, '', undefined, 'a'].filter(present), [0, '', 'a']);
});

test('Zwischenspeicher rechnet erst nach einer Datenänderung neu', () => {
  let runs = 0;
  const stats = cachedUntilChange(() => ++runs);
  assert.equal(stats(), 1);
  assert.equal(stats(), 1);
  save('ygo.test.cache', 1);
  assert.equal(stats(), 2);
});
