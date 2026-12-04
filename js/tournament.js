import { _t } from './i18n.js';
import { el, els, shuffle, targetClosest } from './core.js';
import { withIcon } from './icons.js';
import { startDuel } from './duel.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { showToast } from './toast.js';

const TOURNEY_KEY = 'ygo.tournament';
const TOURNEY_MAX_PLAYERS = 16;
const BYE = null;

/**
 * Spieler sind Indizes in players; null ist ein Freilos
 * @typedef {{ a: number | null, b: number | null, winner: 'a' | 'b' | 'draw' | null }} Match
 * @typedef {{ format: string, players: string[], rounds: Match[][], started: boolean }} Tourney
 */

/** @type {Tourney} */
export let tourney = { format: 'league', players: [], rounds: [], started: false };

function loadTourney() {
  const data = load(TOURNEY_KEY, null);
  if (!data || typeof data !== 'object' || !Array.isArray(data.players)) return;
  const players = data.players.filter((/** @type {unknown} */ p) => typeof p === 'string' && p.trim()).map((/** @type {string} */ p) => p.trim().slice(0, 24)).slice(0, TOURNEY_MAX_PLAYERS);
  /** @param {any} m */
  const okMatch = (m) => m && (m.a === BYE || Number.isInteger(m.a)) && (m.b === BYE || Number.isInteger(m.b));
  const rounds = Array.isArray(data.rounds) ? data.rounds.filter((/** @type {unknown} */ r) => Array.isArray(r) && r.every(okMatch)) : [];
  tourney = { format: data.format === 'ko' ? 'ko' : 'league', players, rounds, started: Boolean(data.started) && rounds.length > 0 };
}

const saveTourney = () => save(TOURNEY_KEY, tourney);

/* ---------- Auslosung ---------- */

// Jeder gegen jeden nach dem Kreisverfahren (Spieler 0 bleibt stehen, die anderen rotieren)
/** @param {number} count @returns {Match[][]} */
function leagueRounds(count) {
  /** @type {(number | null)[]} */
  const ids = [...Array(count).keys()];
  if (count % 2) ids.push(BYE);
  const n = ids.length;
  const rounds = [];
  let ring = ids.slice(1);
  for (let r = 0; r < n - 1; r++) {
    const order = [ids[0], ...ring];
    const round = [];
    for (let i = 0; i < n / 2; i++) {
      const a = order[i];
      const b = order[n - 1 - i];
      round.push(r % 2 ? { a: b, b: a, winner: null } : { a, b, winner: null });
    }
    rounds.push(round);
    ring = [...ring.slice(-1), ...ring.slice(0, -1)];
  }
  return rounds;
}

// K.-o.: auf die nächste Zweierpotenz auffüllen, Freilose gegen die ersten Plätze der Auslosung
/** @param {number} count @returns {Match[]} */
function koFirstRound(count) {
  let size = 2;
  while (size < count) size *= 2;
  const seeds = [...Array(size).keys()].map((i) => (i < count ? i : BYE));
  const round = [];
  for (let i = 0; i < size / 2; i++) round.push({ a: seeds[i], b: seeds[size - 1 - i], winner: null });
  return round;
}

/** @param {number} count */
const koRoundCount = (count) => Math.ceil(Math.log2(Math.max(2, count)));

// Sieger eines Spiels (Spielerindex) oder null
/** @param {Match} m */
const winnerOf = (m) => (m.winner === 'a' ? m.a : m.winner === 'b' ? m.b : null);

/** @param {Match[]} round */
function settleByes(round) {
  round.forEach((m) => {
    if (m.winner == null && (m.a === BYE || m.b === BYE)) m.winner = m.a === BYE ? 'b' : 'a';
  });
}

function startTourney() {
  const count = tourney.players.length;
  const min = tourney.format === 'ko' ? 2 : 3;
  if (count < min) {
    showToast(_t('Mindestens {0} Spieler eintragen.', min));
    return;
  }
  tourney.players = shuffle(tourney.players);
  if (tourney.format === 'ko') {
    tourney.rounds = [koFirstRound(count)];
    settleByes(tourney.rounds[0]);
    advanceKo();
  } else {
    tourney.rounds = leagueRounds(count);
    tourney.rounds.forEach(settleByes);
  }
  tourney.started = true;
  saveTourney();
  renderTourney();
}

function advanceKo() {
  for (;;) {
    const last = tourney.rounds.at(-1);
    if (!last || !last.every((m) => m.winner) || last.length === 1) return;
    const winners = last.map(winnerOf);
    /** @type {Match[]} */
    const next = [];
    for (let i = 0; i < winners.length; i += 2) next.push({ a: winners[i], b: winners[i + 1], winner: null });
    settleByes(next);
    tourney.rounds.push(next);
  }
}

/** @param {number} r  Runde @param {number} i  Spiel @param {'a' | 'b' | 'draw'} result */
export function setResult(r, i, result) {
  const match = tourney.rounds[r]?.[i];
  if (!match || match.a === BYE || match.b === BYE) return;
  if (tourney.format === 'ko') {
    // spätere Runden hängen vom Sieger ab: beim Ändern ab hier neu auslosen
    if (tourney.rounds.length > r + 1 && match.winner !== result) tourney.rounds = tourney.rounds.slice(0, r + 1);
    match.winner = match.winner === result ? null : result;
    advanceKo();
  } else {
    match.winner = match.winner === result ? null : result;
  }
  saveTourney();
  renderTourney();
  const champ = tourneyChampion();
  if (champ != null && match.winner) {
    showToast(_t('{0} gewinnt das Turnier!', tourney.players[champ]), { icon: 'trophy' });
    navigator.vibrate?.([30, 60, 30]);
  }
}

/* ---------- Auswertung ---------- */

export function leagueTable() {
  const rows = tourney.players.map((name, id) => ({ id, name, played: 0, won: 0, drawn: 0, lost: 0, points: 0 }));
  tourney.rounds.flat().forEach((m) => {
    if (!m.winner || m.a === BYE || m.b === BYE) return;
    const a = rows[m.a];
    const b = rows[m.b];
    a.played++;
    b.played++;
    if (m.winner === 'draw') {
      a.drawn++; b.drawn++; a.points++; b.points++;
    } else {
      const [w, l] = m.winner === 'a' ? [a, b] : [b, a];
      w.won++; w.points += 3; l.lost++;
    }
  });
  // direkter Vergleich als Gleichstand-Brecher
  /** @param {number} x @param {number} y */
  const beat = (x, y) => tourney.rounds.flat().some((m) => (m.a === x && m.b === y && m.winner === 'a') || (m.a === y && m.b === x && m.winner === 'b'));
  return rows.sort((x, y) => y.points - x.points || y.won - x.won || (beat(y.id, x.id) ? 1 : beat(x.id, y.id) ? -1 : 0) || x.name.localeCompare(y.name));
}

export function tourneyChampion() {
  if (!tourney.started) return null;
  if (tourney.format === 'ko') {
    const last = tourney.rounds.at(-1);
    return last?.length === 1 ? winnerOf(last[0]) : null;
  }
  const all = tourney.rounds.flat().filter((m) => m.a !== BYE && m.b !== BYE);
  if (!all.every((m) => m.winner)) return null;
  return leagueTable()[0].id;
}

/** @param {number} r */
export function roundTitle(r) {
  if (tourney.format !== 'ko') return _t('Runde {0} von {1}', r + 1, tourney.rounds.length);
  const left = koRoundCount(tourney.players.length) - r;
  if (left === 1) return _t('Finale');
  if (left === 2) return _t('Halbfinale');
  if (left === 3) return _t('Viertelfinale');
  return _t('Runde {0}', r + 1);
}

/* ---------- Anzeige ---------- */

/** @param {HTMLElement} box */
function renderTourneySetup(box) {
  const form = el('form', null, { class: 'tourney-add' });
  const input = el('input', null, { type: 'text', id: 'tourneyName', maxlength: '24', placeholder: _t('Name'), autocomplete: 'off', 'aria-label': _t('Name des Spielers') });
  form.append(input, el('button', _t('+ Spieler'), { type: 'submit' }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = input.value.trim().slice(0, 24);
    if (!name) return;
    if (tourney.players.some((p) => p.toLowerCase() === name.toLowerCase())) {
      showToast(_t('„{0}“ ist schon dabei.', name));
      return;
    }
    if (tourney.players.length >= TOURNEY_MAX_PLAYERS) {
      showToast(_t('Höchstens {0} Spieler.', TOURNEY_MAX_PLAYERS));
      return;
    }
    tourney.players.push(name);
    saveTourney();
    renderTourney();
    document.getElementById('tourneyName')?.focus();
  });
  const chips = el('ul', null, { class: 'tourney-players' });
  tourney.players.forEach((name, i) => {
    const li = el('li');
    li.append(el('span', name), el('button', '✕', { type: 'button', 'data-tourney-remove': i, 'aria-label': _t('{0} entfernen', name) }));
    chips.append(li);
  });
  if (!tourney.players.length) chips.append(el('li', _t('Noch keine Spieler – trage mindestens drei Namen ein.'), { class: 'empty' }));
  const format = el('div', null, { class: 'segmented', role: 'group', 'aria-label': _t('Modus') });
  [['league', _t('Jeder gegen jeden')], ['ko', _t('K.-o.-System')]].forEach(([id, label]) => {
    format.append(el('button', label, { type: 'button', 'data-tourney-format': id, 'aria-pressed': String(tourney.format === id) }));
  });
  const n = tourney.players.length;
  const info = tourney.format === 'ko'
    ? _t('Verlierer scheiden aus. Bei {0} Spielern: {1} Runden.', n, koRoundCount(n))
    : _t('Alle spielen gegen alle. Bei {0} Spielern: {1} Runden, {2} Spiele. Sieg 3 Punkte, Unentschieden 1.', n, n < 2 ? 0 : n - 1 + (n % 2), (n * (n - 1)) / 2);
  box.append(form, chips, format, el('p', info, { class: 'hint' }),
    withIcon(el('button', _t('Auslosen & starten'), { type: 'button', class: 'add-button', 'data-tourney-start': '1' }), 'dice'));
}

/** @param {Match} m @param {number} r @param {number} i */
function matchRow(m, r, i) {
  const li = el('li', null, { class: `tourney-match${m.winner ? ' done' : ''}` });
  /** @param {number | null} id */
  const name = (id) => (id === BYE || id == null ? _t('Freilos') : tourney.players[id]);
  if (m.a === BYE || m.b === BYE) {
    li.append(el('span', _t('{0} hat spielfrei', name(m.a === BYE ? m.b : m.a)), { class: 'tourney-bye' }));
    return li;
  }
  /** @param {'a' | 'b'} key */
  const side = (key) => el('button', name(m[key]), {
    type: 'button', class: 'tourney-side', 'data-tourney-result': key, 'data-round': r, 'data-match': i,
    'aria-pressed': String(m.winner === key), 'aria-label': _t('{0} hat gewonnen', name(m[key])),
  });
  li.append(side('a'), el('span', 'vs', { class: 'tourney-vs' }), side('b'));
  const tools = el('div', null, { class: 'tourney-tools' });
  if (tourney.format !== 'ko') {
    tools.append(el('button', '=', { type: 'button', 'data-tourney-result': 'draw', 'data-round': r, 'data-match': i, 'aria-pressed': String(m.winner === 'draw'), 'aria-label': _t('Unentschieden') }));
  }
  if (!m.winner) tools.append(withIcon(el('button', null, { type: 'button', 'data-tourney-duel': '1', 'data-round': r, 'data-match': i, 'aria-label': _t('Duell mit Lebenspunkten starten') }), 'swords'));
  li.append(tools);
  return li;
}

/** @param {HTMLElement} box */
function renderTourneyRunning(box) {
  const champ = tourneyChampion();
  if (champ != null) box.append(withIcon(el('p', _t('{0} gewinnt das Turnier!', tourney.players[champ]), { class: 'tourney-champion' }), 'trophy'));
  if (tourney.format !== 'ko') {
    const table = el('table', null, { class: 'tourney-table' });
    const head = el('tr');
    ['#', _t('Spieler'), _t('S'), _t('U'), _t('N'), _t('Pkt.')].forEach((h) => head.append(el('th', h)));
    table.append(head);
    leagueTable().forEach((row, i) => {
      const tr = el('tr', null, { class: i === 0 && row.points > 0 ? 'lead' : '' });
      [String(i + 1), row.name, row.won, row.drawn, row.lost, row.points].forEach((v) => tr.append(el('td', String(v))));
      table.append(tr);
    });
    box.append(table);
  }
  // offene Runde zuerst aufklappen
  const open = tourney.rounds.findIndex((round) => round.some((m) => !m.winner));
  tourney.rounds.forEach((round, r) => {
    const details = el('details', null, { class: 'tourney-round' });
    if (r === open || (open === -1 && r === tourney.rounds.length - 1)) details.open = true;
    const doneCount = round.filter((m) => m.winner).length;
    details.append(el('summary', `${roundTitle(r)} · ${doneCount}/${round.length}`));
    const list = el('ul', null, { class: 'tourney-matches' });
    round.forEach((m, i) => list.append(matchRow(m, r, i)));
    details.append(list);
    box.append(details);
  });
  if (tourney.format === 'ko' && champ == null) {
    box.append(el('p', _t('Tippe auf den Namen des Siegers – er kommt eine Runde weiter.'), { class: 'hint' }));
  } else if (champ == null) {
    box.append(el('p', _t('Tippe auf den Namen des Siegers oder auf = bei Unentschieden.'), { class: 'hint' }));
  }
  const actions = el('div', null, { class: 'tourney-actions' });
  actions.append(
    withIcon(el('button', _t('Neu auslosen'), { type: 'button', 'data-tourney-redraw': '1' }), 'refresh'),
    el('button', _t('Neues Turnier'), { type: 'button', 'data-tourney-reset': '1' }),
  );
  box.append(actions);
}

function renderTourney() {
  const box = els.tourney;
  if (!box) return;
  box.replaceChildren();
  if (tourney.started) renderTourneyRunning(box);
  else renderTourneySetup(box);
}

/** @param {number} r @param {number} i */
function duelFromMatch(r, i) {
  const m = tourney.rounds[r]?.[i];
  if (!m || m.a === BYE || m.b === BYE) return;
  startDuel([tourney.players[m.a], tourney.players[m.b]], { round: r, match: i });
  els.duelSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Vom Duell gemeldet: player (0/1) hat keine Lebenspunkte mehr
/** @param {{ round: number, match: number } | undefined} ref @param {number} loser */
export function tourneyDuelLost(ref, loser) {
  if (!ref) return false;
  const m = tourney.rounds[ref.round]?.[ref.match];
  if (!m || m.winner) return false;
  setResult(ref.round, ref.match, loser === 0 ? 'b' : 'a');
  return true;
}

/** @param {Event} event */
function handleTourneyClick(event) {
  const t = targetClosest(event, 'button');
  if (!t) return;
  const { dataset } = t;
  if (dataset.tourneyRemove != null) {
    tourney.players.splice(Number(dataset.tourneyRemove), 1);
  } else if (dataset.tourneyFormat) {
    tourney.format = dataset.tourneyFormat;
  } else if (dataset.tourneyStart) {
    startTourney();
    return;
  } else if (dataset.tourneyResult) {
    const result = dataset.tourneyResult;
    if (result === 'a' || result === 'b' || result === 'draw') setResult(Number(dataset.round), Number(dataset.match), result);
    return;
  } else if (dataset.tourneyDuel) {
    duelFromMatch(Number(dataset.round), Number(dataset.match));
    return;
  } else if (dataset.tourneyRedraw) {
    if (!window.confirm(_t('Alle Ergebnisse löschen und mit denselben Spielern neu auslosen?'))) return;
    startTourney();
    return;
  } else if (dataset.tourneyReset) {
    if (!window.confirm(_t('Turnier beenden? Die Spielerliste bleibt erhalten.'))) return;
    tourney.started = false;
    tourney.rounds = [];
  } else {
    return;
  }
  saveTourney();
  renderTourney();
}

export function initTourney() {
  Events.on('duel:lost', (report) => { report.recorded = tourneyDuelLost(report.match, report.loser); });
  if (!els.tourney) return;
  loadTourney();
  els.tourney.addEventListener('click', handleTourneyClick);
  renderTourney();
}
