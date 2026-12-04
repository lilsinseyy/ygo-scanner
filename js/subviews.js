/* Unteransichten der Bereiche „Handel“ (Tausch | Einkauf | Booster)
   und „Spielen“ (Kartenspiel & Quiz | Duell & Turnier). Jeder Bereich zeichnet sich
   selbst, sobald „view:shown“ für ihn kommt. */

import { els } from './core.js';
import { showTab } from './nav.js';
import { Events } from './events.js';

const SUB_VIEWS = {
  trade: ['handel', 'viewTrade', 'tradeSection'],
  shop: ['handel', 'viewShop', 'shopSection'],
  booster: ['handel', 'viewBooster', 'boosterSection'],
  game: ['spielen', 'viewGame', 'gameSection'],
  duel: ['spielen', 'viewDuel', 'duelSection'],
};

function showSubView(view) {
  const [panel] = SUB_VIEWS[view];
  Object.entries(SUB_VIEWS).forEach(([name, [group, button, section]]) => {
    if (group !== panel) return;
    els[button].setAttribute('aria-pressed', String(name === view));
    els[section].hidden = name !== view;
  });
  Events.emit('view:shown', { view });
}

// Bereich öffnen und gleich die passende Unteransicht zeigen
export function openSubView(view) {
  if (!SUB_VIEWS[view]) {
    showTab(view);
    return;
  }
  showTab(SUB_VIEWS[view][0]);
  showSubView(view);
}

export function initMoreViews() {
  Object.entries(SUB_VIEWS).forEach(([view, [, button]]) => els[button].addEventListener('click', () => showSubView(view)));
}
