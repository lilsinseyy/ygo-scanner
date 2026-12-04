/* =========================================================
   YGO Scanner – js/game.js
   Kartenduell im Quartett-Stil mit deinen eigenen Karten.
   Monster vergleichen ATK, DEF, Stufe oder Preis.
   Zauber = Verstärker (Wirkung nach Zauberart, Bonus je nachdem,
   wie gut der Zauber zum Monster passt). Fallen = Schutz bei Niederlage.
   ========================================================= */

import { _t, _tn } from './i18n.js';
import { API_LANG, CONFIG, el, els, load, pl, save } from './core.js';
import { withIcon } from './icons.js';
import { apiGet } from './recognition.js';
import { fetchCards, pickCard } from './price.js';
import {
  ALL, euro, fillCollectionOptions, getCollection, renderCollection, sleep, toPrice, WISHLIST,
} from './collection.js';
import { isPhoto, PhotoDB } from './photos.js';
import { entryPicture } from './cardimages.js';
import { shuffle } from './duel.js';
import { MEDAL_DESIGNS, medalBadge } from './medals.js';
import {
  awardGame, cosmetics, DIFFICULTY, rankBlock, renderGameProfile, selectedDifficulty, titleName,
  unlockAllOn,
} from './rewards.js';

const GAME_CARDS_KEY = 'ygo.gameCards';
const GAME = { maxDeck: 20, maxRounds: 15, zoneSize: 2, minMonsters: 6 };
const STATS = {
  atk: { label: 'ATK', short: 'ATK' },
  def: { label: 'DEF', short: 'DEF' },
  lv: { label: _t('Stufe'), short: 'Stufe' },
  price: { label: _t('Preis'), short: 'Preis' },
};

const RACE_DE = {
  'Beast-Warrior': _t('Ungeheuer-Krieger'), 'Winged Beast': _t('Geflügeltes Ungeheuer'), 'Divine-Beast': _t('Göttliches Ungeheuer'),
  'Sea Serpent': _t('Seeschlange'), Warrior: _t('Krieger'), Spellcaster: _t('Hexer'), Dragon: _t('Drache'), Zombie: _t('Zombie'),
  Fiend: _t('Unterweltler'), Fairy: _t('Fee'), Beast: _t('Ungeheuer'), Machine: _t('Maschine'), Aqua: _t('Aqua'), Pyro: _t('Pyro'),
  Rock: _t('Fels'), Plant: _t('Pflanze'), Insect: _t('Insekt'), Thunder: _t('Donner'), Fish: _t('Fisch'), Reptile: _t('Reptil'),
  Psychic: _t('Psi'), Wyrm: _t('Wyrm'), Cyberse: _t('Cyberse'), Dinosaur: _t('Dinosaurier'), Illusion: _t('Illusion'),
};
const ATTR_DE = { LIGHT: 'LICHT', DARK: 'FINSTERNIS', EARTH: 'ERDE', WATER: 'WASSER', FIRE: 'FEUER', WIND: 'WIND', DIVINE: _t('GÖTTLICH') };
// Längere Namen zuerst, damit „Winged Beast“ nicht auch als „Beast“ zählt
const RACE_KEYS = Object.keys(RACE_DE).sort((a, b) => b.length - a.length);

// Zauberarten: Bonus je Wert (ATK/DEF in Punkten, Stufe in Sternen, Wert in Prozent)
const SPELL_TYPES = {
  Normal: { label: _t('Normal'), atk: 500, def: 500, lv: 1, price: 20, text: _t('+500 einmalig') },
  'Quick-Play': { label: _t('Schnell'), atk: 500, def: 500, lv: 1, price: 20, quick: true, text: _t('+500, auch nach dem Aufdecken') },
  Equip: { label: _t('Ausrüstung'), atk: 1000, def: 1000, lv: 0, price: 0, text: _t('+1000 auf ATK oder DEF') },
  Field: { label: _t('Feld'), atk: 300, def: 300, lv: 1, price: 10, rounds: 3, text: _t('+300 für 3 Runden') },
  Continuous: { label: _t('Permanent'), atk: 200, def: 200, lv: 0, price: 5, rounds: Infinity, text: _t('+200 bis zum Spielende') },
  Ritual: { label: _t('Ritual'), atk: 500, def: 500, lv: 0, price: 20, doubleLevel: true, text: _t('verdoppelt die Stufe (sonst +500)') },
};
const TRAP_TYPES = {
  Normal: { label: _t('Normal'), uses: 1, effect: 'draw', text: _t('Niederlage → Unentschieden') },
  Continuous: { label: _t('Permanent'), uses: 2, effect: 'draw', text: _t('Niederlage → Unentschieden (2×)') },
  Counter: { label: _t('Konter'), uses: 1, effect: 'win', text: _t('Niederlage → Sieg') },
};

export let game = null;

/* ---------- Kartendaten ---------- */

export function cardKind(info) {
  if (info.frameType === 'spell' || /Spell Card/.test(info.type)) return 'spell';
  if (info.frameType === 'trap' || /Trap Card/.test(info.type)) return 'trap';
  if (/Monster/.test(info.type ?? '')) return 'monster';
  return 'other';
}

// Welche Typen/Attribute nennt ein Zaubertext?
function spellTargets(desc, archetype) {
  let text = ` ${desc ?? ''} `;
  const races = [];
  RACE_KEYS.forEach((race) => {
    const re = new RegExp(`\\b${race.replace('-', '[- ]')}(?:-Type)?s?\\b`, 'i');
    if (re.test(text)) {
      races.push(race);
      text = text.replace(new RegExp(re.source, 'gi'), ' ');
    }
  });
  const attrs = Object.keys(ATTR_DE).filter((a) => new RegExp(`\\b${a}\\b`).test(desc ?? ''));
  const archetypes = [...(desc ?? '').matchAll(/"([^"]{2,40})"/g)].map((m) => m[1]);
  if (archetype) archetypes.push(archetype);
  return { races, attrs, archetypes: [...new Set(archetypes)] };
}

export function compactInfo(card) {
  const kind = cardKind(card);
  const info = {
    kind,
    race: card.race ?? '',
    attr: card.attribute ?? '',
    arch: card.archetype ?? '',
    atk: Number.isFinite(card.atk) ? card.atk : 0,
    def: Number.isFinite(card.def) ? card.def : 0,
    lv: Number.isFinite(card.level) ? card.level : (Number.isFinite(card.linkval) ? card.linkval : 0),
    price: toPrice(card.card_prices?.[0]?.cardmarket_price) ?? 0,
    frame: card.frameType ?? '',
  };
  if (kind === 'spell') info.targets = spellTargets(card.desc, card.archetype);
  return info;
}

// Fehlende Datenbank-IDs über den Namen nachschlagen (ältere, manuell erfasste Karten)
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

async function loadGameInfo(ids, onStep) {
  const cache = load(GAME_CARDS_KEY, {});
  const missing = ids.filter((id) => !cache[id]);
  for (let i = 0; i < missing.length; i += 50) {
    onStep(_t('Kartenwerte werden geladen… {0}/{1}', Math.min(i + 50, missing.length), missing.length));
    const res = await apiGet('cardinfo.php', { id: missing.slice(i, i + 50).join(',') });
    (res?.data ?? []).forEach((card) => { cache[card.id] = compactInfo(card); });
  }
  if (missing.length) save(GAME_CARDS_KEY, cache);
  return cache;
}

/* ---------- Regeln ---------- */

const raceLabel = (race) => RACE_DE[race] ?? race;
const attrLabel = (attr) => ATTR_DE[attr] ?? attr;

// Wie gut passt ein Zauber zu einem Monster? → { mult, label }
export function spellFit(spell, monster) {
  const t = spell.info.targets ?? { races: [], attrs: [], archetypes: [] };
  if (monster.info.arch && t.archetypes.some((a) => a.toLowerCase() === monster.info.arch.toLowerCase())) {
    return { mult: 2, label: _t('Volltreffer ({0})', monster.info.arch) };
  }
  if (t.races.length || t.attrs.length) {
    if (t.races.includes(monster.info.race)) return { mult: 1, label: `passt (${raceLabel(monster.info.race)})` };
    if (t.attrs.includes(monster.info.attr)) return { mult: 1, label: `passt (${attrLabel(monster.info.attr)})` };
    const wanted = [...t.races.map(raceLabel), ...t.attrs.map(attrLabel)].slice(0, 2).join('/');
    return { mult: 0, label: _t('passt nicht (nur {0})', wanted) };
  }
  // Zauber gehört zu einem Archetyp, das Monster aber nicht
  if (spell.info.arch) return { mult: 0, label: _t('passt nicht (nur {0})', spell.info.arch) };
  return { mult: 0.5, label: _t('allgemein (halber Bonus)') };
}

const spellType = (spell) => SPELL_TYPES[spell.info.race] ?? SPELL_TYPES.Normal;
const trapType = (trap) => TRAP_TYPES[trap.info.race] ?? TRAP_TYPES.Normal;

// Bonus eines Zaubers für Monster + Wert (ohne Passung: null)
export function spellBonus(spell, monster, stat) {
  const type = spellType(spell);
  const fit = spellFit(spell, monster);
  if (!fit.mult) return { value: 0, fit, usable: false };
  if (type.doubleLevel && stat === 'lv') return { value: monster.info.lv * fit.mult, fit, usable: monster.info.lv > 0 };
  const base = type[stat] ?? 0;
  if (!base) return { value: 0, fit, usable: false };
  const value = stat === 'price'
    ? Math.round(monster.info.price * (base / 100) * fit.mult * 100) / 100
    : base * fit.mult;
  return { value, fit, usable: value > 0 };
}

function baseValue(monster, stat) {
  return monster.info[stat] ?? 0;
}

function totalValue(side, stat) {
  const p = game[side];
  let value = baseValue(p.card, stat);
  const parts = [];
  // dauerhafte Effekte (Feld, Permanent)
  p.active.forEach((a) => {
    const b = spellBonus(a.spell, p.card, stat);
    if (b.usable) {
      value += b.value;
      parts.push(`${a.spell.name} +${fmtStat(stat, b.value)}`);
    }
  });
  p.used.forEach((spell) => {
    const b = spellBonus(spell, p.card, stat);
    if (b.usable) {
      value += b.value;
      parts.push(`${spell.name} +${fmtStat(stat, b.value)}`);
    }
  });
  return { value, parts };
}

function fmtStat(stat, value) {
  if (stat === 'price') return euro.format(value);
  return String(Math.round(value * 10) / 10);
}

/* ---------- Spielaufbau ---------- */

function newPlayer(deck) {
  return { pile: deck, zone: [], active: [], card: null, used: [], won: 0 };
}

// Karten der gewählten Sammlung samt Spielwerten laden (offline nur bereits bekannte)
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
async function gamePool(entries) {
  const info = load(GAME_CARDS_KEY, {});
  const photos = {};
  await Promise.all(entries.map(async (e) => {
    const own = await PhotoDB.get(e.id).catch(() => null);
    photos[e.id] = (await entryPicture(e, own)).src;
  }));
  const pool = [];
  entries.forEach((e) => {
    const data = info[e.cardId];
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
function dealGame(pool, difficulty) {
  const shuffled = shuffle(pool);
  const size = Math.min(GAME.maxDeck, Math.floor(shuffled.length / 2));
  const me = [];
  const cpu = [];
  shuffled.slice(0, size * 2).forEach((c, i) => (i % 2 ? cpu : me).push(c));
  const steal = DIFFICULTY[difficulty].steal;
  const power = (c) => (c.kind === 'monster' ? c.info.atk + c.info.def + c.info.lv * 200 : -1);
  if (steal) {
    for (let i = 0; i < Math.min(me.length, cpu.length); i++) {
      if (power(me[i]) > power(cpu[i]) && power(cpu[i]) >= 0 && Math.random() < steal) [me[i], cpu[i]] = [cpu[i], me[i]];
    }
  }
  return { me, cpu };
}

function newGameState(pool, hands, difficulty) {
  const state = {
    me: newPlayer(hands.me), cpu: newPlayer(hands.cpu), round: 0, chooser: 'me', stat: null,
    phase: 'idle', log: [], over: false, avg: {}, difficulty, reward: null,
    stats: {
      roundsWon: 0, roundsLost: 0, closeWins: 0, counterSaves: 0, cheapWins: 0, cardWins: {}, byRace: {},
      byStat: { atk: 0, def: 0, lv: 0, price: 0 }, spellsUsed: 0, fullHitWins: 0, trapsTriggered: 0,
      roundStreak: 0, bestRoundStreak: 0,
    },
    look: cosmetics(),
  };
  // Durchschnittswerte für den Computer (welcher Wert ist bei seiner Karte stark?)
  const monsters = pool.filter((c) => c.kind === 'monster');
  Object.keys(STATS).forEach((s) => {
    state.avg[s] = Math.max(1, monsters.reduce((sum, c) => sum + (c.info[s] ?? 0), 0) / monsters.length);
  });
  return state;
}

async function startGame() {
  els.gameStart.disabled = true;
  const step = (text) => { els.gameSetupInfo.textContent = text; };
  try {
    const pool = await gamePool(await gameEntries(step));
    const monsters = pool.filter((c) => c.kind === 'monster').length;
    if (monsters < GAME.minMonsters) {
      throw new Error(_t('Für ein Spiel brauchst du mindestens {0} Monster in der Sammlung (gefunden: {1}).', GAME.minMonsters, monsters));
    }
    const difficulty = selectedDifficulty();
    game = newGameState(pool, dealGame(pool, difficulty), difficulty);
    els.gameSetup.hidden = true;
    els.gameBoard.hidden = false;
    els.gameBoard.className = `field-${game.look.field}`;
    nextRound();
  } catch (err) {
    step(err.message);
  } finally {
    els.gameStart.disabled = false;
  }
}

/* ---------- Ablauf einer Runde ---------- */

// Oberste Karte ziehen; Zauber/Fallen wandern in die Zone, bis ein Monster kommt
function drawMonster(side) {
  const p = game[side];
  while (p.pile.length) {
    const card = p.pile.shift();
    if (card.kind === 'monster') return card;
    p.zone.push(card);
    if (p.zone.length > GAME.zoneSize) {
      const dropped = p.zone.shift();
      if (side === 'me') game.log.push(_t('Zone voll – „{0}“ abgelegt.', dropped.name));
    }
  }
  return null;
}

function cardsLeft(side) {
  const p = game[side];
  return p.pile.length + (p.card ? 1 : 0);
}

function nextRound() {
  if (game.over) return;
  if (game.round >= GAME.maxRounds) {
    endGame();
    return;
  }
  game.round++;
  ['me', 'cpu'].forEach((side) => {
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
    game.stat = cpuChooseStat();
    cpuPreSpells();
    game.phase = 'prepare';
  }
  renderGame();
}

function cpuChooseStat() {
  const card = game.cpu.card;
  if (Math.random() < (DIFFICULTY[game.difficulty]?.randomStat ?? 0)) {
    const keys = Object.keys(STATS);
    return keys[Math.floor(Math.random() * keys.length)];
  }
  return Object.keys(STATS).sort((a, b) => card.info[b] / game.avg[b] - card.info[a] / game.avg[a])[0];
}

// Computer setzt Zauber vor dem Aufdecken ein (einfache Taktik)
function cpuPreSpells() {
  const p = game.cpu;
  const strength = p.card.info[game.stat] / game.avg[game.stat];
  p.zone.filter((c) => c.kind === 'spell' && !spellType(c).quick).forEach((spell) => {
    const b = spellBonus(spell, p.card, game.stat);
    if (!b.usable) return;
    const type = spellType(spell);
    // Feld/Permanent lohnen sich immer, Einmal-Zauber eher bei schwachen Karten
    if (type.rounds || strength < 1.1 || b.fit.mult >= 2) activateSpell('cpu', spell);
  });
}

function activateSpell(side, spell) {
  const p = game[side];
  p.zone = p.zone.filter((c) => c !== spell);
  const type = spellType(spell);
  if (type.rounds) p.active.push({ spell, rounds: type.rounds });
  else p.used.push(spell);
  game.log.push(side === 'me' ? _t('Du setzt „{0}“ ein ({1}).', spell.name, type.label) : _t('Computer setzt „{0}“ ein ({1}).', spell.name, type.label));
  if (side === 'me' && game.stats) game.stats.spellsUsed++;
}

function chooseStat(stat) {
  if (game.phase !== 'choose') return;
  game.stat = stat;
  game.phase = 'prepare';
  renderGame();
}

function reveal() {
  if (game.phase !== 'prepare') return;
  if (game.chooser === 'me') cpuPreSpells();
  game.phase = 'revealed';
  game.justRevealed = true; // beim nächsten Zeichnen dreht sich die Karte des Computers um
  const hasQuick = game.me.zone.some((c) => c.kind === 'spell' && spellType(c).quick && spellBonus(c, game.me.card, game.stat).usable);
  if (!hasQuick) resolveRound();
  else renderGame();
}

// Nach dem Aufdecken: Computer kontert mit Schnellzauber, wenn er sonst verliert
function cpuQuickSpells() {
  const p = game.cpu;
  p.zone.filter((c) => c.kind === 'spell' && spellType(c).quick).forEach((spell) => {
    const mine = totalValue('me', game.stat).value;
    const his = totalValue('cpu', game.stat).value;
    const b = spellBonus(spell, p.card, game.stat);
    if (b.usable && his <= mine && his + b.value > mine) activateSpell('cpu', spell);
  });
}

function resolveRound() {
  cpuQuickSpells();
  const mine = totalValue('me', game.stat);
  const his = totalValue('cpu', game.stat);
  let winner = mine.value > his.value ? 'me' : his.value > mine.value ? 'cpu' : 'draw';
  let trapNote = '';
  let savedBy = null;

  // Falle des Verlierers löst aus
  if (winner !== 'draw') {
    const loser = winner === 'me' ? 'cpu' : 'me';
    const trap = game[loser].zone.find((c) => c.kind === 'trap');
    if (trap) {
      const type = trapType(trap);
      trap.uses = (trap.uses ?? type.uses) - 1;
      if (trap.uses <= 0) game[loser].zone = game[loser].zone.filter((c) => c !== trap);
      trapNote = loser === 'me' ? _t('Deine Falle „{0}“ ({1}) löst aus!', trap.name, type.label) : _t('Gegnerische Falle „{0}“ ({1}) löst aus!', trap.name, type.label);
      winner = type.effect === 'win' ? loser : 'draw';
      if (loser === 'me' && type.effect === 'win') savedBy = trap;
      if (loser === 'me') game.stats.trapsTriggered++;
    }
  }

  // Statistik für die Belohnungen
  const st = game.stats;
  if (winner === 'me') {
    st.roundsWon++;
    const key = game.me.card.entryId;
    st.cardWins[key] = (st.cardWins[key] ?? 0) + 1;
    if (game.me.card.info.price > 0 && game.me.card.info.price < 1) st.cheapWins++;
    const myRace = game.me.card.info.race;
    if (myRace) st.byRace[myRace] = (st.byRace[myRace] ?? 0) + 1;
    if (!savedBy && his.value > 0 && (mine.value - his.value) / Math.max(mine.value, 1) < 0.1) st.closeWins++;
    if (savedBy) st.counterSaves++;
    st.byStat[game.stat]++;
    st.roundStreak++;
    st.bestRoundStreak = Math.max(st.bestRoundStreak, st.roundStreak);
    const mySpells = [...game.me.used, ...game.me.active.map((x) => x.spell)];
    if (mySpells.some((s) => spellFit(s, game.me.card).mult >= 2)) st.fullHitWins++;
  } else if (winner === 'cpu') {
    st.roundsLost++;
    st.roundStreak = 0;
  }

  const a = game.me.card;
  const b = game.cpu.card;
  if (winner === 'draw') {
    game.me.pile.push(a);
    game.cpu.pile.push(b);
  } else {
    game[winner].pile.push(a, b);
    game[winner].won++;
    game.chooser = winner;
  }
  game.me.card = null;
  game.cpu.card = null;
  ['me', 'cpu'].forEach((side) => game[side].active.forEach((x) => { x.rounds -= 1; }));
  game.result = { winner, mine, his, trapNote, a, b };
  game.phase = 'result';
  renderGame();
}

function endGame() {
  game.over = true;
  game.phase = 'over';
  const mine = cardsLeft('me') + game.me.zone.length;
  const his = cardsLeft('cpu') + game.cpu.zone.length;
  game.outcome = mine > his ? 'win' : his > mine ? 'loss' : 'draw';
  game.final = { mine, his };
  game.reward = unlockAllOn() ? null : awardGame(game.stats, game.outcome, game.difficulty);
  renderCollection(); // Siege und Ass in Sammlung/Ordner aktualisieren
  renderGame();
}

/* ---------- Anzeige ---------- */

// Karte dreht sich räumlich von der Rückseite auf die Vorderseite
function flipIn(tile) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || typeof tile.animate !== 'function') return;
  tile.animate([
    { transform: 'perspective(700px) rotateY(-90deg) scale(1.08)', filter: 'brightness(0.6)' },
    { transform: 'perspective(700px) rotateY(12deg) scale(1.04)', filter: 'brightness(1.25)', offset: 0.7 },
    { transform: 'perspective(700px) rotateY(0deg) scale(1)', filter: 'brightness(1)' },
  ], { duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)' });
}

function gameCardTile(card, { hidden = false, stat = null, total = null, own = false } = {}) {
  const look = game?.look ?? { frame: 'standard', back: 'standard', field: 'standard' };
  const extra = hidden ? ` back-${look.back}` : own ? ` frame-${look.frame}` : '';
  // verdeckte Karten ohne Attribut-Farbe – sonst verrät die Farbe die Karte
  const tile = el('div', null, { class: hidden ? `gcard back${extra}` : `gcard ${card.kind} attr-${(card.info.attr || 'none').toLowerCase()}${extra}` });
  if (hidden) {
    tile.append(el('span', '?', { class: 'gcard-back' }));
    return tile;
  }
  if (card.photo) tile.append(el('img', null, { src: card.photo, alt: '' }));
  const body = el('div', null, { class: 'gcard-body' });
  body.append(el('strong', card.name));
  if (card.kind === 'monster') {
    body.append(el('small', [`★${card.info.lv}`, raceLabel(card.info.race), attrLabel(card.info.attr)].filter(Boolean).join(' · ')));
    const stats = el('div', null, { class: 'gcard-stats' });
    Object.entries(STATS).forEach(([key, s]) => {
      const v = key === 'price' ? euro.format(card.info.price) : String(card.info[key]);
      stats.append(el('span', `${s.short} ${v}`, { class: key === stat ? 'chosen' : '' }));
    });
    body.append(stats);
  }
  tile.append(body);
  if (total != null) tile.append(el('div', fmtStat(stat, total), { class: 'gcard-total' }));
  return tile;
}

function zoneList(side, interactive) {
  const p = game[side];
  const ul = el('ul', null, { class: 'gzone' });
  if (!p.zone.length && !p.active.length) ul.append(el('li', _t('leer'), { class: 'empty' }));
  p.active.forEach((a) => {
    ul.append(el('li', _t('✦ {0} – aktiv{1}', a.spell.name, Number.isFinite(a.rounds) ? _t(' ({0} Rd.)', a.rounds) : ''), { class: 'active' }));
  });
  p.zone.forEach((c) => {
    if (side === 'cpu') {
      ul.append(el('li', c.kind === 'trap' ? _t('▣ verdeckte Karte') : _t('▣ verdeckte Karte'), { class: 'hidden-card' }));
      return;
    }
    const li = el('li', null, { class: c.kind });
    const text = el('div');
    if (c.kind === 'trap') {
      const t = trapType(c);
      text.append(withIcon(el('strong', c.name), 'warn'), el('small', _t('Falle · {0}: {1}{2}', t.label, t.text, c.uses != null ? _t(' (noch {0}×)', c.uses) : '')));
      li.append(text);
    } else {
      const t = spellType(c);
      text.append(el('strong', `✦ ${c.name}`), el('small', _t('Zauber · {0}: {1}', t.label, t.text)));
      li.append(text);
      if (game.me.card) {
        const stat = game.stat;
        const fit = spellFit(c, game.me.card);
        const b = stat ? spellBonus(c, game.me.card, stat) : null;
        const canNow = interactive && b?.usable && (game.phase === 'prepare' || (game.phase === 'revealed' && t.quick));
        text.append(el('small', `${fit.mult ? '✓' : '✗'} ${fit.label}${b?.usable ? ` · +${fmtStat(stat, b.value)} ${STATS[stat].short}` : ''}`, { class: fit.mult ? 'fit-ok' : 'fit-no' }));
        if (canNow) li.append(el('button', _t('Einsetzen'), { type: 'button', 'data-spell': c.uid }));
      }
    }
    ul.append(li);
  });
  return ul;
}

function renderGame() {
  if (!game) return;
  els.gameScore.textContent = gameScoreLine();
  els.gameMine.replaceChildren();
  els.gameTheirs.replaceChildren();
  els.gameActions.replaceChildren();
  els.gameInfo.replaceChildren();
  if (game.phase === 'over') {
    renderGameOver();
    return;
  }
  renderGameTable();
  GAME_PHASES[game.phase]?.();
  const log = game.log.slice(-3);
  if (log.length) els.gameInfo.append(el('small', log.join(' '), { class: 'game-log' }));
}

// Kopfzeile: Runde und Kartenstand beider Seiten
function gameScoreLine() {
  const total = (side) => cardsLeft(side) + game[side].zone.length;
  const me = (titleName() ? _t('Du („{0}“)', titleName()) : _t('Du')) + (unlockAllOn() ? _t(' (Testmodus)') : '');
  return _t('Runde {0}/{1} · {2} {3} · Computer {4}', Math.min(game.round, GAME.maxRounds), GAME.maxRounds,
    me, pl(total('me'), 'Karte', 'Karten'), pl(total('cpu'), 'Karte', 'Karten'));
}

// Spielfeld: beide Karten (die des Computers erst nach dem Aufdecken) und die Zonen
function renderGameTable() {
  const result = game.phase === 'result' ? game.result : null;
  const showHis = game.phase === 'revealed' || game.phase === 'result';
  const shownTotal = (side, done) => {
    if (!game.stat || !showHis) return null;
    return result ? done.value : totalValue(side, game.stat).value;
  };
  els.gameMine.append(el('small', _t('Deine Karte')),
    gameCardTile(result ? result.a : game.me.card, { stat: game.stat, total: shownTotal('me', result?.mine), own: true }));
  const hisTile = gameCardTile(result ? result.b : game.cpu.card, { hidden: !showHis, stat: game.stat, total: shownTotal('cpu', result?.his) });
  els.gameTheirs.append(el('small', _t('Computer')), hisTile);
  if (game.justRevealed && showHis) {
    game.justRevealed = false;
    flipIn(hisTile);
  }
  els.gameZoneMine.replaceChildren(el('small', _t('Deine Zauber & Fallen')), zoneList('me', !result));
  els.gameZoneTheirs.replaceChildren(el('small', _t('Zone Computer')), zoneList('cpu', false));
}

const gameButton = (label, action) => el('button', label, { type: 'button', 'data-game': action, class: 'primary' });

// Hinweis und Knöpfe je nach Spielabschnitt
const GAME_PHASES = {
  choose() {
    els.gameInfo.append(el('strong', _t('Du bist dran – wähle einen Wert:')));
    Object.entries(STATS).forEach(([key, s]) => {
      const v = key === 'price' ? euro.format(game.me.card.info.price) : game.me.card.info[key];
      els.gameActions.append(el('button', `${s.label} ${v}`, { type: 'button', 'data-stat': key }));
    });
  },
  prepare() {
    const stat = STATS[game.stat].label;
    els.gameInfo.append(el('strong', game.chooser === 'cpu' ? _t('Computer wählt {0}.', stat) : _t('Du vergleichst {0}.', stat)),
      el('small', _t('Willst du vorher einen Zauber einsetzen? Dann tippe bei ihm auf „Einsetzen“.')));
    const mine = totalValue('me', game.stat);
    if (mine.parts.length) els.gameInfo.append(el('small', _t('Dein Wert: {0} ({1})', fmtStat(game.stat, mine.value), mine.parts.join(', '))));
    els.gameActions.append(gameButton(_t('Aufdecken'), 'reveal'));
  },
  revealed() {
    els.gameInfo.append(el('strong', _t('Aufgedeckt! Du kannst noch einen Schnellzauber einsetzen.')));
    els.gameActions.append(gameButton(_t('Auswerten'), 'resolve'));
  },
  result() {
    const result = game.result;
    const text = {
      me: _t('Runde gewonnen! Beide Karten gehören dir.'),
      cpu: _t('Runde verloren – der Computer nimmt beide Karten.'),
    }[result.winner] ?? _t('Unentschieden – jeder behält seine Karte.');
    els.gameInfo.append(el('strong', text, { class: `round-${result.winner}` }));
    if (result.trapNote) els.gameInfo.append(el('small', result.trapNote, { class: 'trap-note' }));
    const detail = (label, t) => `${label}: ${fmtStat(game.stat, t.value)}${t.parts.length ? ` (${t.parts.join(', ')})` : ''}`;
    els.gameInfo.append(el('small', `${STATS[game.stat].label} – ${detail(_t('Du'), result.mine)} · ${detail(_t('Computer'), result.his)}`));
    els.gameActions.append(gameButton(_t('Nächste Runde'), 'next'));
  },
};

// Ende der Partie: Ergebnis, Belohnungen, Rang und „Nochmal spielen“
function renderGameOver() {
  const { mine, his } = game.final;
  const outcome = { win: _t('Du gewinnst!'), loss: _t('Der Computer gewinnt.'), draw: _t('Unentschieden!') }[game.outcome];
  els.gameInfo.append(withIcon(el('strong', outcome, { class: 'game-outcome' }), game.outcome === 'win' ? 'trophy' : null),
    el('small', _t('Endstand: {0} zu {1} · gewonnene Runden {2}:{3}', mine, pl(his, 'Karte', 'Karten'), game.me.won, game.cpu.won)));
  if (game.reward) renderGameReward(game.reward);
  else els.gameInfo.append(withIcon(el('small', _t('Testmodus – diese Partie zählt nicht für Rang, Missionen und Titel.')), 'flask'));
  els.gameActions.append(gameButton(_t('Nochmal spielen'), 'restart'));
  els.gameZoneMine.replaceChildren();
  els.gameZoneTheirs.replaceChildren();
}

function renderGameReward(r) {
  const info = els.gameInfo;
  const news = (text, iconName) => info.append(withIcon(el('small', text, { class: 'new-badge' }), iconName));
  info.append(el('strong', _t('+{0} Punkte', r.xp), { class: 'xp-gain' }), el('small', r.parts.join(' · ')));
  if (r.rankUp) info.append(el('strong', _t('Neuer Rang: {0} {1}!', r.rankUp.icon, r.rankUp.name), { class: 'rank-up' }));
  if (r.unlocked) info.append(el('small', _t('Freigeschaltet: Gegner „{0}“', r.unlocked.label)));
  r.missions.forEach((m) => news(_t('{0} erfüllt: {1} (+{2})', _t(m.kind), m.text, m.xp), 'target'));
  r.newUnlocks.forEach((u) => news(_t('Freigeschaltet – {0}', u), 'unlock'));
  r.newBadges.forEach((b) => {
    const line = el('small', null, { class: 'new-badge' });
    line.append(medalBadge(MEDAL_DESIGNS[b.key], b.icon), _t('Neuer Orden: {0}', b.label));
    info.append(line);
  });
  const hero = r.mvp && getCollection().find((e) => e.id === r.mvp[0]);
  if (hero) {
    info.append(withIcon(el('small', _tn(r.mvp[1], 'Held der Partie: {1} ({0} Runde gewonnen)', 'Held der Partie: {1} ({0} Runden gewonnen)', hero.name)), 'star'));
  }
  info.append(rankBlock(r.profile));
}

function handleGameClick(event) {
  const statButton = event.target.closest('[data-stat]');
  if (statButton) {
    chooseStat(statButton.dataset.stat);
    return;
  }
  const spellButton = event.target.closest('[data-spell]');
  if (spellButton) {
    const spell = game.me.zone.find((c) => c.uid === spellButton.dataset.spell);
    if (spell) {
      activateSpell('me', spell);
      renderGame();
    }
    return;
  }
  const action = event.target.closest('[data-game]')?.dataset.game;
  if (action === 'reveal') reveal();
  if (action === 'resolve') resolveRound();
  if (action === 'next') {
    game.log = [];
    nextRound();
  }
  if (action === 'restart') showGameSetup();
}

export function showGameSetup() {
  game = null;
  renderGameProfile();
  els.gameBoard.hidden = true;
  els.gameSetup.hidden = false;
  fillCollectionOptions(els.gameCollection, { includeAll: true, includeWishlist: false, value: els.gameCollection.value || ALL });
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const info = load(GAME_CARDS_KEY, {});
  const known = owned.filter((e) => info[e.cardId]);
  const count = (kind) => known.filter((e) => info[e.cardId].kind === kind).reduce((s, e) => s + Math.min(e.quantity, 3), 0);
  els.gameSetupInfo.textContent = known.length
    ? _t('Bekannt aus deiner Sammlung: {0} Monster, {1} Zauber, {2} Fallen.', count('monster'), count('spell'), count('trap'))
    : _t('{0} in deinen Sammlungen – die Werte werden beim Start geladen.', pl(owned.length, 'Karte', 'Karten'));
}

export function initGame() {
  els.gameStart.addEventListener('click', startGame);
  els.gameBoard.addEventListener('click', handleGameClick);
  els.gameQuit.addEventListener('click', () => {
    if (!game || game.over || window.confirm(_t('Spiel abbrechen?'))) showGameSetup();
  });
}
