import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitLine, median, percentile, solveHomography } from '../../js/centering.js';

const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);

test('Median und Perzentil', () => {
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), 0);
  assert.equal(percentile([10, 20, 30, 40, 50], 50), 30);
  assert.equal(percentile([10, 20, 30, 40, 50], 100), 50);
});

test('Gerade durch Kantenpunkte, Ausreißer werden verworfen', () => {
  const points = Array.from({ length: 20 }, (_, t) => [t, 2 * t + 5]);
  points[3][1] = 200; // Spiegelung oder Kratzer
  points[11][1] = -80;
  const line = fitLine(points);
  near(line.a, 2);
  near(line.b, 5);
});

test('zu wenige Kantenpunkte → keine Gerade', () => {
  assert.equal(fitLine([[0, 1], [1, 2], [2, 3]]), null);
  assert.equal(fitLine(Array.from({ length: 10 }, (_, t) => [t, null])), null);
});

test('Entzerrung: schräges Viereck → Rechteck', () => {
  const from = [[10, 20], [110, 10], [120, 160], [5, 150]];
  const to = [[0, 0], [590, 0], [590, 860], [0, 860]];
  const h = solveHomography(from, to);
  const map = ([u, v]) => {
    const w = h[6] * u + h[7] * v + h[8];
    return [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w];
  };
  from.forEach((p, i) => {
    const [x, y] = map(p);
    near(x, to[i][0], 1e-6);
    near(y, to[i][1], 1e-6);
  });
});
