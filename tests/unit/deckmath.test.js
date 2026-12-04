import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atLeast, hyper } from '../../js/deckmath.js';

const near = (actual, expected, digits = 4) => assert.equal(actual.toFixed(digits), expected.toFixed(digits));

test('3 Exemplare in 40 Karten: mindestens eins auf der Starthand', () => {
  near(atLeast(40, 3, 5, 1), 1 - 435897 / 658008); // als Erster, 5 Karten ≈ 33,8 %
  near(atLeast(40, 3, 6, 1), 1 - 2324784 / 3838380); // als Zweiter, 6 Karten ≈ 39,4 %
});

test('Grenzfälle', () => {
  assert.equal(atLeast(40, 0, 5, 1), 0);
  assert.equal(atLeast(40, 40, 5, 5), 1);
  assert.equal(atLeast(40, 3, 5, 0), 1);
  assert.equal(hyper(40, 3, 5, 4), 0); // mehr Treffer als Exemplare geht nicht
});

test('alle Möglichkeiten zusammen ergeben 100 %', () => {
  let sum = 0;
  for (let k = 0; k <= 5; k++) sum += hyper(40, 9, 5, k);
  near(sum, 1, 10);
});
