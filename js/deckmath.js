/* Hypergeometrische Verteilung: Wie wahrscheinlich ziehst du bestimmte Karten
   in deiner Starthand (5 Karten als Erster, 6 als Zweiter)? Reine Rechnung. */

/** @param {number} n @param {number} k */
function choose(n, k) {
  if (k < 0 || k > n) return 0;
  const m = Math.min(k, n - k); // C(n, k) = C(n, n − k)
  let r = 1;
  for (let i = 1; i <= m; i++) r = (r * (n - m + i)) / i;
  return r;
}

// P(genau k Treffer) bei N Karten im Deck, K Treffern im Deck, n gezogenen Karten
/** @param {number} N @param {number} K @param {number} n @param {number} k */
export const hyper = (N, K, n, k) => (choose(K, k) * choose(N - K, n - k)) / choose(N, n);

// P(mindestens k Treffer)
/** @param {number} N @param {number} K @param {number} n @param {number} k */
export function atLeast(N, K, n, k) {
  let p = 0;
  for (let i = k; i <= Math.min(K, n); i++) p += hyper(N, K, n, i);
  return Math.min(1, Math.max(0, p));
}
