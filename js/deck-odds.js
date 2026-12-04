// Starthand-Rechner: Chance, eine Starterkarte auf der Hand zu haben

import { _t } from './i18n.js';
import { el, els, pl } from './core.js';
import { atLeast, hyper } from './deckmath.js';
import { partCount } from './decks-data.js';

/** @param {number} p */
const pct = (p) => `${(p * 100).toFixed(p > 0.995 && p < 1 ? 1 : 0)} %`;

/** @param {string} label @param {number} p */
function oddsBar(label, p, cls = '') {
  const row = el('div', null, { class: `odds-row ${cls}` });
  const bar = el('div', null, { class: 'odds-bar' });
  const fill = el('span');
  fill.style.transform = `scaleX(${p.toFixed(4)})`;
  bar.append(fill);
  row.append(el('span', label, { class: 'odds-label' }), bar, el('strong', pct(p)));
  return row;
}

/** @param {Deck} deck */
export function renderDeckOdds(deck) {
  const box = els.deckOdds;
  if (!box) return;
  const N = partCount(deck.main);
  const n = deck.going === 'second' ? 6 : 5;
  box.replaceChildren();
  if (N < n) {
    box.append(el('p', _t('Füge mindestens 6 Karten ins Main-Deck ein, dann rechnet die App deine Starthand aus.'), { class: 'hint' }));
    return;
  }
  const seg = el('div', null, { class: 'segmented odds-switch', role: 'group', 'aria-label': _t('Reihenfolge') });
  [['first', _t('Ich beginne (5)')], ['second', _t('Als Zweiter (6)')]].forEach(([id, label]) => {
    seg.append(el('button', label, { type: 'button', 'data-going': id, 'aria-pressed': String(deck.going === id) }));
  });
  box.append(seg);

  const starters = deck.main.filter((c) => deck.starters.includes(c.id));
  const K = partCount(starters);
  if (K) {
    const brick = hyper(N, K, n, 0);
    const group = el('div', null, { class: 'odds-group' });
    group.append(
      el('h4', _t('Starter: {0} von {1}', pl(K, 'Karte', 'Karten'), N)),
      oddsBar(_t('mind. 1 Starter'), 1 - brick, 'good'),
      oddsBar(_t('mind. 2 Starter'), atLeast(N, K, n, 2)),
      oddsBar(_t('kein Starter'), brick, 'bad'),
    );
    const tip = 1 - brick >= 0.85 ? _t('Sehr konstant.')
      : 1 - brick >= 0.7 ? _t('Solide – mehr Starter machen das Deck noch konstanter.')
        : _t('Recht oft ohne Starter – mehr Starter oder Suchkarten helfen.');
    group.append(el('p', tip, { class: 'hint' }));
    box.append(group);
  } else {
    box.append(el('p', _t('Tipp: Markiere im Main-Deck deine Starter mit ☆ – dann siehst du, wie oft du mit einem Starter beginnst.'), { class: 'hint' }));
  }

  const single = el('div', null, { class: 'odds-group' });
  single.append(el('h4', _t('Einzelne Karten (mind. 1 auf der Hand)')));
  [...deck.main]
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'de'))
    .slice(0, 12)
    .forEach((c) => single.append(oddsBar(`${c.qty}× ${c.name}`, atLeast(N, c.qty, n, 1))));
  if (deck.main.length > 12) single.append(el('p', _t('Für die übrigen {0} Karten gilt je nach Anzahl: 1 Kopie {1}, 2 Kopien {2}, 3 Kopien {3}.', deck.main.length - 12, pct(atLeast(N, 1, n, 1)), pct(atLeast(N, 2, n, 1)), pct(atLeast(N, 3, n, 1))), { class: 'hint' }));
  box.append(single);
}
