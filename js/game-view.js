// Kartenspiel (Quartett): Anzeige von Spielfeld, Karten, Runde und Ergebnis

import { _t, _tn } from './i18n.js';
import { el, els, euro, pl } from './core.js';
import { withIcon } from './icons.js';
import { getCollection } from './collection.js';
import { activeGame, cardsLeft, currentGame, totalValue } from './game.js';
import { MEDAL_DESIGNS, medalBadge } from './medals.js';
import { rankBlock, titleName } from './rewards.js';
import { Events } from './events.js';
import {
  attrLabel, baseValue, fmtStat, GAME, raceLabel, spellBonus, spellFit, spellType, STATS, trapType,
} from './game-rules.js';
import { unlockAllOn } from './profile.js';

/** @typedef {import('./game.js').Side} Side */

/** @param {HTMLElement} tile */
function flipIn(tile) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || typeof tile.animate !== 'function') return;
  tile.animate([
    { transform: 'perspective(700px) rotateY(-90deg) scale(1.08)', filter: 'brightness(0.6)' },
    { transform: 'perspective(700px) rotateY(12deg) scale(1.04)', filter: 'brightness(1.25)', offset: 0.7 },
    { transform: 'perspective(700px) rotateY(0deg) scale(1)', filter: 'brightness(1)' },
  ], { duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)' });
}

/**
 * @param {import('./game.js').GameCard} card
 * @param {{ hidden?: boolean, stat?: string | null, total?: number | null, own?: boolean }} [options]
 */
function gameCardTile(card, { hidden = false, stat = null, total = null, own = false } = {}) {
  const look = currentGame()?.look ?? { frame: 'standard', back: 'standard', field: 'standard' };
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
      const v = key === 'price' ? euro.format(card.info.price) : String(baseValue(card, key));
      stats.append(el('span', `${s.short} ${v}`, { class: key === stat ? 'chosen' : '' }));
    });
    body.append(stats);
  }
  tile.append(body);
  if (total != null && stat) tile.append(el('div', fmtStat(stat, total), { class: 'gcard-total' }));
  return tile;
}

/** @param {Side} side @param {boolean} interactive  Zauber dürfen jetzt eingesetzt werden */
function zoneList(side, interactive) {
  const game = activeGame();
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
        const bonus = b?.usable && stat ? ` · +${fmtStat(stat, b.value)} ${STATS[stat].short}` : '';
        text.append(el('small', `${fit.mult ? '✓' : '✗'} ${fit.label}${bonus}`, { class: fit.mult ? 'fit-ok' : 'fit-no' }));
        if (canNow) li.append(el('button', _t('Einsetzen'), { type: 'button', 'data-spell': c.uid }));
      }
    }
    ul.append(li);
  });
  return ul;
}

export function renderGame() {
  const game = currentGame();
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

function gameScoreLine() {
  const game = activeGame();
  /** @param {Side} side */
  const total = (side) => cardsLeft(side) + game[side].zone.length;
  const me = (titleName() ? _t('Du („{0}“)', titleName()) : _t('Du')) + (unlockAllOn() ? _t(' (Testmodus)') : '');
  return _t('Runde {0}/{1} · {2} {3} · Computer {4}', Math.min(game.round, GAME.maxRounds), GAME.maxRounds,
    me, pl(total('me'), 'Karte', 'Karten'), pl(total('cpu'), 'Karte', 'Karten'));
}

// Spielfeld: beide Karten (die des Computers erst nach dem Aufdecken) und die Zonen
function renderGameTable() {
  const game = activeGame();
  const result = game.phase === 'result' ? game.result : null;
  const showHis = game.phase === 'revealed' || game.phase === 'result';
  /** @param {Side} side @param {{ value: number } | undefined} done */
  const shownTotal = (side, done) => {
    if (!game.stat || !showHis) return null;
    return done ? done.value : totalValue(side, game.stat).value;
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

/** @param {string} label @param {string} action */
const gameButton = (label, action) => el('button', label, { type: 'button', 'data-game': action, class: 'primary' });

// Hinweis und Knöpfe je nach Spielabschnitt
/** @type {Record<string, () => void>} */
const GAME_PHASES = {
  choose() {
    const card = activeGame().me.card;
    if (!card) return;
    els.gameInfo.append(el('strong', _t('Du bist dran – wähle einen Wert:')));
    Object.entries(STATS).forEach(([key, s]) => {
      const v = key === 'price' ? euro.format(card.info.price) : baseValue(card, key);
      els.gameActions.append(el('button', `${s.label} ${v}`, { type: 'button', 'data-stat': key }));
    });
  },
  prepare() {
    const game = activeGame();
    if (!game.stat) return;
    const label = STATS[game.stat].label;
    els.gameInfo.append(el('strong', game.chooser === 'cpu' ? _t('Computer wählt {0}.', label) : _t('Du vergleichst {0}.', label)),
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
    const { result, stat } = activeGame();
    if (!stat) return;
    /** @type {Record<string, string>} */
    const texts = {
      me: _t('Runde gewonnen! Beide Karten gehören dir.'),
      cpu: _t('Runde verloren – der Computer nimmt beide Karten.'),
    };
    const text = texts[result.winner] ?? _t('Unentschieden – jeder behält seine Karte.');
    els.gameInfo.append(el('strong', text, { class: `round-${result.winner}` }));
    if (result.trapNote) els.gameInfo.append(el('small', result.trapNote, { class: 'trap-note' }));
    /** @param {string} label @param {{ value: number, parts: string[] }} t */
    const detail = (label, t) => `${label}: ${fmtStat(stat, t.value)}${t.parts.length ? ` (${t.parts.join(', ')})` : ''}`;
    els.gameInfo.append(el('small', `${STATS[stat].label} – ${detail(_t('Du'), result.mine)} · ${detail(_t('Computer'), result.his)}`));
    els.gameActions.append(gameButton(_t('Nächste Runde'), 'next'));
  },
};

// Ende der Partie: Ergebnis, Belohnungen, Rang und „Nochmal spielen“
function renderGameOver() {
  const game = activeGame();
  if (!game.final) return;
  const { mine, his } = game.final;
  /** @type {Record<string, string>} */
  const outcomes = { win: _t('Du gewinnst!'), loss: _t('Der Computer gewinnt.'), draw: _t('Unentschieden!') };
  const outcome = outcomes[game.outcome ?? 'draw'];
  els.gameInfo.append(withIcon(el('strong', outcome, { class: 'game-outcome' }), game.outcome === 'win' ? 'trophy' : null),
    el('small', _t('Endstand: {0} zu {1} · gewonnene Runden {2}:{3}', mine, pl(his, 'Karte', 'Karten'), game.me.won, game.cpu.won)));
  if (game.reward) renderGameReward(game.reward);
  else els.gameInfo.append(withIcon(el('small', _t('Testmodus – diese Partie zählt nicht für Rang, Missionen und Titel.')), 'flask'));
  els.gameActions.append(gameButton(_t('Nochmal spielen'), 'restart'));
  els.gameZoneMine.replaceChildren();
  els.gameZoneTheirs.replaceChildren();
}

/** @param {NonNullable<ReturnType<typeof import('./rewards.js').awardGame>>} r */
function renderGameReward(r) {
  const info = els.gameInfo;
  /** @param {string} text @param {string} iconName */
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

export function initGameView() {
  Events.on('game:changed', renderGame);
}
