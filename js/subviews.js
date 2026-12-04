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

/** @param {string} view */
function showSubView(view) {
  const [panel] = SUB_VIEWS[view];
  Object.entries(SUB_VIEWS).forEach(([name, [group, button, section]]) => {
    if (group !== panel) return;
    byId(button).setAttribute('aria-pressed', String(name === view));
    byId(section).hidden = name !== view;
  });
  Events.emit('view:shown', { view });
}

// Bereich öffnen und gleich die passende Unteransicht zeigen
/** @param {string} view  Unteransicht oder Bereich */
export function openSubView(view) {
  if (!SUB_VIEWS[view]) {
    showTab(view);
    return;
  }
  showTab(SUB_VIEWS[view][0]);
  showSubView(view);
}

export function initMoreViews() {
  Object.entries(SUB_VIEWS).forEach(([view, [, button]]) => byId(button).addEventListener('click', () => showSubView(view)));
}
