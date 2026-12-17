/* Unteransichten der Bereiche „Handel“ (Tausch | Einkauf | Booster)
   und „Spielen“ (Kartenspiel & Quiz | Duell & Turnier). Jeder Bereich zeichnet sich
   selbst, sobald „view:shown“ für ihn kommt. */

import { byId } from './core.js';
import { showTab } from './nav.js';
import { Events } from './events.js';

/** @type {Record<string, [string, string, string]>} Bereich, Knopf, Abschnitt */
const SUB_VIEWS = {
  trade: ['handel', 'viewTrade', 'tradeSection'],
  shop: ['handel', 'viewShop', 'shopSection'],
  booster: ['handel', 'viewBooster', 'boosterSection'],
  game: ['spielen', 'viewGame', 'gameSection'],
  duel: ['spielen', 'viewDuel', 'duelSection'],
};

// Unteransicht auswählen (Knopf gedrückt, Abschnitt sichtbar), ohne sie schon zu melden
/** @param {string} view */
function selectSubView(view) {
  const [panel] = SUB_VIEWS[view];
  Object.entries(SUB_VIEWS).forEach(([name, [group, button, section]]) => {
    if (group !== panel) return;
    byId(button).setAttribute('aria-pressed', String(name === view));
    byId(section).hidden = name !== view;
  });
}

/** @param {string} view */
function showSubView(view) {
  selectSubView(view);
  Events.emit('view:shown', { view });
}

// Bereich öffnen und gleich die passende Unteransicht zeigen (gemeldet wird sie über „tab:shown“, siehe unten)
/** @param {string} view  Unteransicht oder Bereich */
export function openSubView(view) {
  if (SUB_VIEWS[view]) selectSubView(view);
  showTab(SUB_VIEWS[view]?.[0] ?? view);
}

export function initMoreViews() {
  Object.entries(SUB_VIEWS).forEach(([view, [, button]]) => byId(button).addEventListener('click', () => showSubView(view)));
  // Bereich über die Menüleiste geöffnet: die gewählte Unteransicht zeichnet sich wie beim Umschalten –
  // sonst blieb z. B. „Karten aus“ im Kartenspiel leer, bis man einmal zum Duell und zurück wechselte
  Events.on('tab:shown', ({ tab }) => announce(tab));
  // Start direkt in einem Bereich (z. B. #spielen nach Neuladen): der war schon offen, bevor es diese Meldung gab
  new Set(Object.values(SUB_VIEWS).map(([group]) => group)).forEach((group) => { if (!byId(`panel-${group}`).hidden) announce(group); });
}

/** @param {string} tab  Bereich, dessen gewählte Unteransicht sich melden soll */
function announce(tab) {
  const shown = Object.entries(SUB_VIEWS).find(([, [group, button]]) => group === tab && byId(button).getAttribute('aria-pressed') === 'true');
  if (shown) Events.emit('view:shown', { view: shown[0] });
}
