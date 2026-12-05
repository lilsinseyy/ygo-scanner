import { _t } from './i18n.js';
import { API_LANG, CONFIG, els, errorText, pl, shuffle, sleep, targetClosest } from './core.js';
import { ALL, fillCollectionOptions, getCollection, WISHLIST } from './collection.js';
import { isPhoto, PhotoDB } from './photos.js';
import { entryPicture } from './cardimages.js';
import { awardGame, cosmetics, renderGameProfile, selectedDifficulty } from './rewards.js';
import { DIFFICULTY } from './ranks.js';
import { renderCollection } from './collection-list.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { apiGet, fetchCards, pickCard } from './cardapi.js';
import {
  baseValue, compactInfo, fmtStat, GAME, spellBonus, spellFit, spellType, STATS, trapType,
} from './game-rules.js';
import { unlockAllOn } from './profile.js';

const GAME_CARDS_KEY = 'ygo.gameCards';

/**
 * @typedef {{ uid: string, name: string, entryId: string, photo: string | null, info: import('./game-rules.js').CardInfo, kind: string, uses?: number }} GameCard
 * @typedef {{ pile: GameCard[], zone: GameCard[], active: { spell: GameCard, rounds: number }[], card: GameCard | null, used: GameCard[], won: number }} Player
 * @typedef {'me' | 'cpu'} Side
 * @typedef {object} GameState
 * @property {Player} me
 * @property {Player} cpu
 * @property {number} round
 * @property {Side} chooser
 * @property {string | null} stat
 * @property {string} phase
 * @property {string[]} log
 * @property {boolean} over
 * @property {Record<string, number>} avg
 * @property {number} difficulty
 * @property {ReturnType<typeof awardGame> | null} reward
 * @property {ReturnType<typeof newStats>} stats
 * @property {ReturnType<typeof cosmetics>} look
 * @property {boolean} [justRevealed]
 * @property {any} [result]
 * @property {string} [outcome]
 * @property {{ mine: number, his: number }} [final]
 */

/** @type {GameState | null} */
let current = null;
/** @type {Side[]} */
const SIDES = ['me', 'cpu'];
export const currentGame = () => current;

// Nur aufrufen, während ein Spiel läuft
export function activeGame() {
  if (!current) throw new Error('Kein laufendes Spiel');
  return current;
}

// Fehlende Datenbank-IDs über den Namen nachschlagen (ältere, manuell erfasste Karten)
/** @param {CollectionEntry[]} entries @param {(text: string) => void} onStep */
async function resolveCardIds(entries, onStep) {
  const missing = entries.filter((e) => e.cardId == null).slice(0, 40);
  if (!missing.length) return;
  const collection = getCollection();
  let i = 0;
  for (const e of missing) {
    onStep(_t('Karten werden zugeordnet… {0}/{1}', ++i, missing.length));
    try {
      let cards = await fetchCards(e.name, e.language);
      if (!cards.length && API_LANG[e.language]) cards = await fetchCards(e.name, 'EN');
      const card = cards.length ? pickCard(cards, e.name) : null;
      if (card?.id) {
        e.cardId = card.id;
        const stored = collection.find((x) => x.id === e.id);
        if (stored) stored.cardId = card.id;
      }
    } catch { /* ohne ID nicht spielbar */ }
    await sleep(100);
  }
  save(CONFIG.storage.collection, collection);
}

/** @param {number[]} ids @param {(text: string) => void} onStep @returns {Promise<Record<string, import('./game-rules.js').CardInfo>>} */
async function loadGameInfo(ids, onStep) {
  const cache = load(GAME_CARDS_KEY, {});
  const missing = ids.filter((id) => !cache[id]);
  for (let i = 0; i < missing.length; i += 50) {
    onStep(_t('Kartenwerte werden geladen… {0}/{1}', Math.min(i + 50, missing.length), missing.length));
    const res = await apiGet('cardinfo.php', { id: missing.slice(i, i + 50).join(',') });
    (res?.data ?? []).forEach((/** @type {ApiCard} */ card) => { cache[card.id] = compactInfo(card); });
  }
  if (missing.length) save(GAME_CARDS_KEY, cache);
  return cache;
}

/** @param {Side} side @param {string} stat */
export function totalValue(side, stat) {
  const game = activeGame();
  const p = game[side];
  const { card } = p;
  if (!card) return { value: 0, parts: [] };
  let value = baseValue(card, stat);
  /** @type {string[]} */
  const parts = [];
  // dauerhafte Effekte (Feld, Permanent)
  p.active.forEach((a) => {
    const b = spellBonus(a.spell, card, stat);
    if (b.usable) {
      value += b.value;
      parts.push(`${a.spell.name} +${fmtStat(stat, b.value)}`);
    }
  });
  p.used.forEach((spell) => {
    const b = spellBonus(spell, card, stat);
    if (b.usable) {
      value += b.value;
      parts.push(`${spell.name} +${fmtStat(stat, b.value)}`);
    }
  });
  return { value, parts };
}

/* ---------- Spielaufbau ---------- */

/** @param {GameCard[]} deck @returns {Player} */
function newPlayer(deck) {
  return { pile: deck, zone: [], active: [], card: null, used: [], won: 0 };
}

function newStats() {
  return {
    roundsWon: 0, roundsLost: 0, closeWins: 0, counterSaves: 0, cheapWins: 0,
    /** @type {Record<string, number>} */ cardWins: {},
    /** @type {Record<string, number>} */ byRace: {},
    /** @type {Record<string, number>} */ byStat: { atk: 0, def: 0, lv: 0, price: 0 },
    spellsUsed: 0, fullHitWins: 0, trapsTriggered: 0, roundStreak: 0, bestRoundStreak: 0,
  };
}

// Karten der gewählten Sammlung samt Spielwerten laden (offline nur bereits bekannte)
/** @param {(text: string) => void} step */
async function gameEntries(step) {
  const source = els.gameCollection.value;
  let entries = getCollection().filter((e) => e.collectionId !== WISHLIST && e.kind !== 'sealed' && (source === ALL || e.collectionId === source));
  if (!entries.length) throw new Error(_t('In dieser Sammlung sind noch keine Karten.'));
  if (!navigator.onLine && entries.some((e) => !load(GAME_CARDS_KEY, {})[e.cardId])) {
    step(_t('Offline – es werden nur Karten verwendet, deren Werte schon geladen sind.'));
  } else {
    await resolveCardIds(entries, step);
    entries = entries.filter((e) => e.cardId != null);
    await loadGameInfo([...new Set(entries.map((e) => e.cardId))], step);
  }
  return entries;
}

// Spielkarten: je Eintrag bis zu 3 Exemplare, mit Bild (offiziell oder eigenes Foto, wie im Ordner)
/** @param {CollectionEntry[]} entries */
async function gamePool(entries) {
  const info = load(GAME_CARDS_KEY, {});
  /** @type {Record<string, string | null>} */
  const photos = {};
  await Promise.all(entries.map(async (e) => {
    const own = await PhotoDB.get(e.id).catch(() => null);
    photos[e.id] = (await entryPicture(e, own)).src;
  }));
  /** @type {GameCard[]} */
  const pool = [];
  entries.forEach((e) => {
    const data = info[e.cardId ?? ''];
    if (!data || data.kind === 'other') return;
    for (let i = 0; i < Math.min(e.quantity, 3); i++) {
      pool.push({
        uid: `${e.id}-${i}`, name: e.name, entryId: e.id, photo: isPhoto(photos[e.id]) ? photos[e.id] : null,
        info: { ...data, price: e.price ?? data.price ?? 0 }, kind: data.kind,
      });
    }
  });
  return pool;
}

// Austeilen; stärkere Gegner tauschen manchmal ihr schwächeres Monster gegen deins
/** @param {GameCard[]} pool @param {number} difficulty */
function dealGame(pool, difficulty) {
  const shuffled = shuffle(pool);
  const size = Math.min(GAME.maxDeck, Math.floor(shuffled.length / 2));
  /** @type {GameCard[]} */
  const me = [];
  /** @type {GameCard[]} */
  const cpu = [];
  shuffled.slice(0, size * 2).forEach((c, i) => (i % 2 ? cpu : me).push(c));
  const steal = DIFFICULTY[difficulty].steal;
  /** @param {GameCard} c */
  const power = (c) => (c.kind === 'monster' ? c.info.atk + c.info.def + c.info.lv * 200 : -1);
  if (steal) {
    for (let i = 0; i < Math.min(me.length, cpu.length); i++) {
      if (power(me[i]) > power(cpu[i]) && power(cpu[i]) >= 0 && Math.random() < steal) [me[i], cpu[i]] = [cpu[i], me[i]];
    }
  }
  return { me, cpu };
}

/** @param {GameCard[]} pool @param {{ me: GameCard[], cpu: GameCard[] }} hands @param {number} difficulty @returns {GameState} */
function newGameState(pool, hands, difficulty) {
  /** @type {GameState} */
  const state = {
    me: newPlayer(hands.me), cpu: newPlayer(hands.cpu), round: 0, chooser: 'me', stat: null,
    phase: 'idle', log: [], over: false, avg: {}, difficulty, reward: null, stats: newStats(), look: cosmetics(),
  };
  // Durchschnittswerte für den Computer (welcher Wert ist bei seiner Karte stark?)
  const monsters = pool.filter((c) => c.kind === 'monster');
  Object.keys(STATS).forEach((s) => {
    state.avg[s] = Math.max(1, monsters.reduce((sum, c) => sum + baseValue(c, s), 0) / monsters.length);
  });
  return state;
}

async function startGame() {
  els.gameStart.disabled = true;
  /** @param {string} text */
  const step = (text) => { els.gameSetupInfo.textContent = text; };
  try {
    const pool = await gamePool(await gameEntries(step));
    const monsters = pool.filter((c) => c.kind === 'monster').length;
    if (monsters < GAME.minMonsters) {
      throw new Error(_t('Für ein Spiel brauchst du mindestens {0} Monster in der Sammlung (gefunden: {1}).', GAME.minMonsters, monsters));
    }
    const difficulty = selectedDifficulty();
    const game = newGameState(pool, dealGame(pool, difficulty), difficulty);
    current = game;
    els.gameSetup.hidden = true;
    els.gameBoard.hidden = false;
    els.gameBoard.className = `field-${game.look.field}`;
    nextRound();
  } catch (err) {
    step(errorText(err));
  } finally {
    els.gameStart.disabled = false;
  }
}

/* ---------- Ablauf einer Runde ---------- */

// Oberste Karte ziehen; Zauber/Fallen wandern in die Zone, bis ein Monster kommt
/** @param {Side} side */
function drawMonster(side) {
  const game = activeGame();
  const p = game[side];
  for (let card = p.pile.shift(); card; card = p.pile.shift()) {
    if (card.kind === 'monster') return card;
    p.zone.push(card);
    const dropped = p.zone.length > GAME.zoneSize ? p.zone.shift() : null;
    if (dropped && side === 'me') game.log.push(_t('Zone voll – „{0}“ abgelegt.', dropped.name));
  }
  return null;
}

/** @param {Side} side */
export function cardsLeft(side) {
  const game = activeGame();
  const p = game[side];
  return p.pile.length + (p.card ? 1 : 0);
}

function nextRound() {
  const game = activeGame();
  if (game.over) return;
  if (game.round >= GAME.maxRounds) {
    endGame();
    return;
  }
  game.round++;
  SIDES.forEach((side) => {
    const p = game[side];
    p.used = [];
    p.active = p.active.filter((a) => a.rounds > 0);
  });
  game.me.card = drawMonster('me');
  game.cpu.card = drawMonster('cpu');
  if (!game.me.card || !game.cpu.card) {
    endGame();
    return;
  }
  game.stat = null;
  game.result = null;
  game.phase = 'choose';
  if (game.chooser === 'cpu') {
    game.stat = cpuChooseStat(game.cpu.card);
    cpuPreSpells();
    game.phase = 'prepare';
  }
  Events.emit('game:changed');
}

// Wert und beide Karten der laufenden Runde (stehen ab der Wertwahl fest)
function roundState() {
  const game = activeGame();
  const { stat } = game;
  const myCard = game.me.card;
  const hisCard = game.cpu.card;
  if (!stat || !myCard || !hisCard) throw new Error('Runde noch nicht bereit');
  return { game, stat, myCard, hisCard };
}

/** @param {GameCard} card */
function cpuChooseStat(card) {
  const game = activeGame();
  if (Math.random() < (DIFFICULTY[game.difficulty]?.randomStat ?? 0)) {
    const keys = Object.keys(STATS);
    return keys[Math.floor(Math.random() * keys.length)];
  }
  return Object.keys(STATS).sort((a, b) => baseValue(card, b) / game.avg[b] - baseValue(card, a) / game.avg[a])[0];
}

function cpuPreSpells() {
  const { game, stat, hisCard } = roundState();
  const strength = baseValue(hisCard, stat) / game.avg[stat];
  game.cpu.zone.filter((c) => c.kind === 'spell' && !spellType(c).quick).forEach((spell) => {
    const b = spellBonus(spell, hisCard, stat);
    if (!b.usable) return;
    const type = spellType(spell);
    // Feld/Permanent lohnen sich immer, Einmal-Zauber eher bei schwachen Karten
    if (type.rounds || strength < 1.1 || b.fit.mult >= 2) activateSpell('cpu', spell);
  });
}

/** @param {Side} side @param {GameCard} spell */
function activateSpell(side, spell) {
  const game = activeGame();
  const p = game[side];
  p.zone = p.zone.filter((c) => c !== spell);
  const type = spellType(spell);
  if (type.rounds) p.active.push({ spell, rounds: type.rounds });
  else p.used.push(spell);
  game.log.push(side === 'me' ? _t('Du setzt „{0}“ ein ({1}).', spell.name, type.label) : _t('Computer setzt „{0}“ ein ({1}).', spell.name, type.label));
  if (side === 'me' && game.stats) game.stats.spellsUsed++;
}

/** @param {string} stat */
function chooseStat(stat) {
  const game = activeGame();
  if (game.phase !== 'choose') return;
  game.stat = stat;
  game.phase = 'prepare';
  Events.emit('game:changed');
}

function reveal() {
  const game = activeGame();
  if (game.phase !== 'prepare') return;
  if (game.chooser === 'me') cpuPreSpells();
  game.phase = 'revealed';
  game.justRevealed = true; // beim nächsten Zeichnen dreht sich die Karte des Computers um
  const { stat, myCard } = roundState();
  const hasQuick = game.me.zone.some((c) => c.kind === 'spell' && spellType(c).quick && spellBonus(c, myCard, stat).usable);
  if (!hasQuick) resolveRound();
  else Events.emit('game:changed');
}

// Nach dem Aufdecken: Computer kontert mit Schnellzauber, wenn er sonst verliert
function cpuQuickSpells() {
  const { game, stat, hisCard } = roundState();
  game.cpu.zone.filter((c) => c.kind === 'spell' && spellType(c).quick).forEach((spell) => {
    const mine = totalValue('me', stat).value;
    const his = totalValue('cpu', stat).value;
    const b = spellBonus(spell, hisCard, stat);
    if (b.usable && his <= mine && his + b.value > mine) activateSpell('cpu', spell);
  });
}

function resolveRound() {
  const { game, stat, myCard, hisCard } = roundState();
  cpuQuickSpells();
  const mine = totalValue('me', stat);
  const his = totalValue('cpu', stat);
  /** @type {Side | 'draw'} */
  const higher = mine.value > his.value ? 'me' : his.value > mine.value ? 'cpu' : 'draw';
  const { winner, trapNote, savedBy } = springTrap(higher);
  countRound(winner, { mine, his, savedBy });

  if (winner === 'draw') {
    game.me.pile.push(myCard);
    game.cpu.pile.push(hisCard);
  } else {
    game[winner].pile.push(myCard, hisCard);
    game[winner].won++;
    game.chooser = winner;
  }
  game.me.card = null;
  game.cpu.card = null;
  SIDES.forEach((side) => game[side].active.forEach((x) => { x.rounds -= 1; }));
  game.result = { winner, mine, his, trapNote, a: myCard, b: hisCard };
  game.phase = 'result';
  Events.emit('game:changed');
}

// Falle des Verlierers löst aus: Sieg oder Unentschieden statt Niederlage
/** @param {Side | 'draw'} winner @returns {{ winner: Side | 'draw', trapNote: string, savedBy: GameCard | null }} */
function springTrap(winner) {
  const game = activeGame();
  const none = { winner, trapNote: '', savedBy: null };
  if (winner === 'draw') return none;
  const loser = winner === 'me' ? 'cpu' : 'me';
  const trap = game[loser].zone.find((c) => c.kind === 'trap');
  if (!trap) return none;
  const type = trapType(trap);
  trap.uses = (trap.uses ?? type.uses) - 1;
  if (trap.uses <= 0) game[loser].zone = game[loser].zone.filter((c) => c !== trap);
  if (loser === 'me') game.stats.trapsTriggered++;
  return {
    winner: type.effect === 'win' ? loser : 'draw',
    trapNote: loser === 'me' ? _t('Deine Falle „{0}“ ({1}) löst aus!', trap.name, type.label) : _t('Gegnerische Falle „{0}“ ({1}) löst aus!', trap.name, type.label),
    savedBy: loser === 'me' && type.effect === 'win' ? trap : null,
  };
}

// Statistik für die Belohnungen (Missionen, Titel, Ass-Karten)
/** @param {Side | 'draw'} winner @param {{ mine: { value: number }, his: { value: number }, savedBy: GameCard | null }} round */
function countRound(winner, { mine, his, savedBy }) {
  const { game, stat, myCard } = roundState();
  const st = game.stats;
  if (winner === 'cpu') {
    st.roundsLost++;
    st.roundStreak = 0;
  }
  if (winner !== 'me') return;
  st.roundsWon++;
  st.cardWins[myCard.entryId] = (st.cardWins[myCard.entryId] ?? 0) + 1;
  if (myCard.info.price > 0 && myCard.info.price < 1) st.cheapWins++;
  const myRace = myCard.info.race;
  if (myRace) st.byRace[myRace] = (st.byRace[myRace] ?? 0) + 1;
  if (!savedBy && his.value > 0 && (mine.value - his.value) / Math.max(mine.value, 1) < 0.1) st.closeWins++;
  if (savedBy) st.counterSaves++;
  st.byStat[stat]++;
  st.roundStreak++;
  st.bestRoundStreak = Math.max(st.bestRoundStreak, st.roundStreak);
  const mySpells = [...game.me.used, ...game.me.active.map((x) => x.spell)];
  if (mySpells.some((s) => spellFit(s, myCard).mult >= 2)) st.fullHitWins++;
}

function endGame() {
  const game = activeGame();
  game.over = true;
  game.phase = 'over';
  const mine = cardsLeft('me') + game.me.zone.length;
  const his = cardsLeft('cpu') + game.cpu.zone.length;
  game.outcome = mine > his ? 'win' : his > mine ? 'loss' : 'draw';
  game.final = { mine, his };
  game.reward = unlockAllOn() ? null : awardGame(game.stats, game.outcome, game.difficulty);
  renderCollection();
  Events.emit('game:changed');
}

/** @param {Event} event */
function handleGameClick(event) {
  const statButton = targetClosest(event, '[data-stat]');
  if (statButton) {
    chooseStat(statButton.dataset.stat ?? '');
    return;
  }
  const spellButton = targetClosest(event, '[data-spell]');
  if (spellButton) {
    const spell = activeGame().me.zone.find((c) => c.uid === spellButton.dataset.spell);
    if (spell) {
      activateSpell('me', spell);
      Events.emit('game:changed');
    }
    return;
  }
  const action = targetClosest(event, '[data-game]')?.dataset.game;
  if (action === 'reveal') reveal();
  if (action === 'resolve') resolveRound();
  if (action === 'next') {
    activeGame().log = [];
    nextRound();
  }
  if (action === 'restart') showGameSetup();
}

function showGameSetup() {
  current = null;
  renderGameProfile();
  els.gameBoard.hidden = true;
  els.gameSetup.hidden = false;
  fillCollectionOptions(els.gameCollection, { includeAll: true, includeWishlist: false, value: els.gameCollection.value || ALL });
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const info = load(GAME_CARDS_KEY, {});
  const known = owned.filter((e) => info[e.cardId]);
  /** @param {string} kind */
  const count = (kind) => known.filter((e) => info[e.cardId].kind === kind).reduce((s, e) => s + Math.min(e.quantity, 3), 0);
  els.gameSetupInfo.textContent = known.length
    ? _t('Bekannt aus deiner Sammlung: {0} Monster, {1} Zauber, {2} Fallen.', count('monster'), count('spell'), count('trap'))
    : _t('{0} in deinen Sammlungen – die Werte werden beim Start geladen.', pl(owned.length, 'Karte', 'Karten'));
}

export function initGame() {
  Events.on('view:shown', ({ view }) => { if (view === 'game' && !current) showGameSetup(); });
  els.gameStart.addEventListener('click', startGame);
  els.gameBoard.addEventListener('click', handleGameClick);
  els.gameQuit.addEventListener('click', () => {
    if (!current || current.over || window.confirm(_t('Spiel abbrechen?'))) showGameSetup();
  });
}
