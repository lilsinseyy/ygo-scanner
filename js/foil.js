import { load, save } from './store.js';

// Stärke des Folien-Glanzes seltener Karten – gilt in der Großansicht und im Ordner,
// umschaltbar in der Großansicht. „Mittel“ ist der bisherige Glanz.
const FOIL_STRENGTH_KEY = 'ygo.foilStrength';

/**
 * Stufen (die Knöpfe dazu stehen in der Großansicht, html/dialoge.html)
 * shine: Faktor für die Deckkraft von Folie und Lichtreflex
 * filter: macht die Regenbogenfarben der Folie kräftiger (none = unverändert)
 * @type {Record<string, { shine: number, filter: string }>}
 */
export const FOIL_STRENGTHS = {
  weak: { shine: 0.5, filter: 'none' },
  medium: { shine: 1, filter: 'none' },
  strong: { shine: 1.35, filter: 'saturate(1.7)' },
  ultra: { shine: 1.7, filter: 'saturate(2.6) brightness(1.05)' },
};

export function foilStrength() {
  const id = load(FOIL_STRENGTH_KEY, 'medium');
  return FOIL_STRENGTHS[id] ? id : 'medium';
}

// Werte als CSS-Variablen an die Seite hängen – Ordner und Großansicht lesen sie von dort
export function applyFoilStrength() {
  const { shine, filter } = FOIL_STRENGTHS[foilStrength()];
  const root = document.documentElement.style;
  root.setProperty('--foil-shine', String(shine));
  root.setProperty('--foil-filter', filter);
}

/** @param {string} id */
export function setFoilStrength(id) {
  if (!FOIL_STRENGTHS[id]) return;
  save(FOIL_STRENGTH_KEY, id);
  applyFoilStrength();
}
