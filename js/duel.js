import { _t } from './i18n.js';
import { el, els, shuffle, targetClosest } from './core.js';
import { setIconText } from './icons.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { showToast } from './toast.js';
import { getDecks } from './decks-data.js';
import { keepLayout } from './fit-text.js';

const DUEL_KEY = 'ygo.duel';
const START_LP = 8000;

/** @typedef {{ lp: number[], log: string[], names?: string[], match?: { round: number, match: number } }} Duel */

/** @type {Duel} */
export let duel = { lp: [START_LP, START_LP], log: [] };
/** @type {{ deckId: string | null, pile: string[], hand: string[] }} */
let testHand = { deckId: null, pile: [], hand: [] };
// Spieler neben- oder untereinander – je nachdem, was mit dieser Schrift passt (fit-text.js)
let relayout = () => {};

function loadDuel() {
  const data = load(DUEL_KEY, null);
  if (data && Array.isArray(data.lp) && data.lp.length === 2 && data.lp.every(Number.isFinite)) {
    duel = { lp: data.lp, log: Array.isArray(data.log) ? data.log.slice(-30) : [] };
    if (Array.isArray(data.names) && data.names.length === 2) duel.names = data.names.map((/** @type {unknown} */ n) => String(n).slice(0, 24));
    if (data.match && Number.isInteger(data.match.round) && Number.isInteger(data.match.match)) duel.match = data.match;
  }
}

/** @param {string[] | null} [names] @param {{ round: number, match: number } | null} [match] */
export function startDuel(names = null, match = null) {
  duel = { lp: [START_LP, START_LP], log: [] };
  if (names) duel.names = names;
  if (match) duel.match = match;
  save(DUEL_KEY, duel);
  els.duelRandom.textContent = '';
  renderDuel();
}

/** @param {number} player  0 oder 1 */
const duelName = (player) => duel.names?.[player] ?? _t('Spieler {0}', player + 1);

/** @param {number} player @param {number} delta */
export function changeLp(player, delta) {
  if (!delta) return;
  const before = duel.lp[player];
  duel.lp[player] = Math.max(0, before + delta);
  duel.log.push(`S${player + 1}: ${before} ${delta > 0 ? '+' : '−'} ${Math.abs(delta)} = ${duel.lp[player]}`);
  duel.log = duel.log.slice(-30);
  save(DUEL_KEY, duel);
  navigator.vibrate?.(20);
  renderDuel();
  if (duel.lp[player] !== 0) return;
  // ein Turnier trägt das Ergebnis ein und meldet das zurück (recorded)
  const report = { match: duel.match, loser: player, recorded: false };
  if (duel.match) Events.emit('duel:lost', report);
  if (report.recorded) {
    showToast(_t('{0} gewinnt – im Turnier eingetragen.', duelName(1 - player)));
    delete duel.match;
    save(DUEL_KEY, duel);
    return;
  }
  showToast(duel.names
    ? _t('{0} hat keine Lebenspunkte mehr – {1} gewinnt!', duelName(player), duelName(1 - player))
    : _t('Spieler {0} hat keine Lebenspunkte mehr – Spieler {1} gewinnt!', player + 1, 2 - player));
}

function renderDuel() {
  if (!els.lp1) return;
  els.lp1.textContent = String(duel.lp[0]);
  els.lp2.textContent = String(duel.lp[1]);
  els.lp1.classList.toggle('low', duel.lp[0] <= 2000);
  els.lp2.classList.toggle('low', duel.lp[1] <= 2000);
  els.duelLog.textContent = duel.log.slice(-4).reverse().join(' · ');
  els.lpName1.textContent = duelName(0);
  els.lpName2.textContent = duelName(1);
  relayout(); // z. B. „16000“ ist breiter als „8000“
}

/** @param {Event} event */
function handleDuelClick(event) {
  const button = targetClosest(event, '[data-lp]');
  if (!button) return;
  const player = Number(button.dataset.player);
  const action = button.dataset.lp;
  if (action === 'half') {
    changeLp(player, -Math.ceil(duel.lp[player] / 2));
    return;
  }
  if (action === 'custom') {
    const amount = Number.parseInt(els.lpAmount.value, 10);
    if (!(amount > 0)) {
      els.lpAmount.focus();
      return;
    }
    changeLp(player, Number(button.dataset.sign) * amount);
    els.lpAmount.value = '';
    return;
  }
  changeLp(player, Number(action));
}

function rollDie() {
  const n = 1 + Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * 6);
  setIconText(els.duelRandom, 'dice', String(n));
  els.duelRandom.classList.remove('pop');
  void els.duelRandom.offsetWidth;
  els.duelRandom.classList.add('pop');
}

function flipCoin() {
  const heads = crypto.getRandomValues(new Uint8Array(1))[0] < 128;
  setIconText(els.duelRandom, 'coin', heads ? _t('Kopf') : _t('Zahl'));
  els.duelRandom.classList.remove('pop');
  void els.duelRandom.offsetWidth;
  els.duelRandom.classList.add('pop');
}

/* Probehand */

function renderHandDecks() {
  const decks = getDecks();
  const current = els.handDeck.value;
  els.handDeck.replaceChildren(el('option', decks.length ? _t('Deck wählen…') : _t('Noch keine Decks'), { value: '' }));
  decks.forEach((d) => els.handDeck.append(el('option', `${d.name} (${d.main.reduce((s, c) => s + c.qty, 0)})`, { value: d.id })));
  if (decks.some((d) => d.id === current)) els.handDeck.value = current;
}

/** @param {number | 'new'} count */
function drawHand(count) {
  const deck = getDecks().find((d) => d.id === els.handDeck.value);
  if (!deck) {
    showToast(_t('Wähle zuerst ein Deck.'));
    return;
  }
  if (count === 'new' || testHand.deckId !== deck.id) {
    testHand = { deckId: deck.id, pile: shuffle(deck.main.flatMap((c) => Array(c.qty).fill(c.name))), hand: [] };
    count = 5;
  }
  testHand.hand.push(...testHand.pile.splice(0, count));
  els.handCards.replaceChildren();
  testHand.hand.forEach((name, i) => els.handCards.append(el('li', name, { class: i >= testHand.hand.length - count ? 'new' : '' })));
  els.handInfo.textContent = _t('{0} auf der Hand · {1} im Deck', testHand.hand.length, testHand.pile.length);
  els.handMore.disabled = !testHand.pile.length;
}

export function initDuel() {
  relayout = keepLayout(els.lpGrid, ['wide', 'compact', 'stacked'], '.lp, button');
  Events.on('view:shown', ({ view }) => { if (view === 'duel') renderHandDecks(); });
  loadDuel();
  els.duelSection.addEventListener('click', handleDuelClick);
  els.duelReset.addEventListener('click', () => startDuel());
  els.duelDie.addEventListener('click', rollDie);
  els.duelCoin.addEventListener('click', flipCoin);
  els.handNew.addEventListener('click', () => drawHand('new'));
  els.handMore.addEventListener('click', () => drawHand(1));
  els.handDeck.addEventListener('focus', renderHandDecks);
  renderHandDecks();
  renderDuel();
}

