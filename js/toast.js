// Kurze Meldung unten am Bildschirm, optional mit Rückgängig-Knopf

import { els } from './core.js';
import { setIconText } from './icons.js';

let toastTimer = 0;

/**
 * @param {string} text
 * @param {{ undo?: (() => void) | null, icon?: string | null }} [options]
 */
export function showToast(text, { undo = null, icon: name = null } = {}) {
  setIconText(els.toastText, name, text);
  els.toastUndo.hidden = !undo;
  els.toastUndo.onclick = () => {
    undo?.();
    els.toast.hidden = true;
  };
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 6000);
}
