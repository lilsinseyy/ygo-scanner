import { targetClosest } from './core.js';

/* ---------- Aufklappmenüs ----------
   Ein Knopf mit aria-haspopup="menu" öffnet das Menü direkt dahinter
   (<div class="pop-menu" role="menu" hidden> als nächstes Geschwister).
   Es ist immer nur ein Menü offen; eine Auswahl, ein Tipp daneben oder
   Escape schließt es wieder. Fehlt unten der Platz, klappt es nach oben auf. */

/** @type {HTMLElement | null} */
let openTrigger = null;

/** @param {HTMLElement} trigger */
const menuOf = (trigger) => /** @type {HTMLElement | null} */ (trigger.nextElementSibling);

export function closeMenu() {
  if (!openTrigger) return;
  const menu = menuOf(openTrigger);
  if (menu) menu.hidden = true;
  openTrigger.setAttribute('aria-expanded', 'false');
  openTrigger = null;
}

/** Unterkante des freien Bereichs: Oberkante der Leiste unten (falls sichtbar), sonst der Bildschirmrand. */
function visibleBottom() {
  const bar = document.getElementById('tabbar')?.getBoundingClientRect();
  return bar?.height ? bar.top : innerHeight;
}

/** Das Menü klappt nach unten auf – außer es ragte dort hinter die Leiste und oben ist mehr Platz
 *  (sonst wäre z. B. „Löschen“ bei der untersten Karte nicht antippbar, auch ganz nach unten gescrollt).
 *  @param {HTMLElement} trigger @param {HTMLElement} menu */
function placeMenu(trigger, menu) {
  menu.classList.remove('up');
  const below = visibleBottom() - menu.getBoundingClientRect().bottom;
  const above = trigger.getBoundingClientRect().top - menu.offsetHeight - 6;
  menu.classList.toggle('up', below < 0 && above > below);
}

/** @param {HTMLElement} trigger */
function openMenu(trigger) {
  closeMenu();
  const menu = menuOf(trigger);
  if (!menu) return;
  menu.hidden = false;
  placeMenu(trigger, menu);
  trigger.setAttribute('aria-expanded', 'true');
  openTrigger = trigger;
  /** @type {HTMLElement | null} */ (menu.querySelector('button:not(:disabled), label'))?.focus();
}

/** @param {Event} event */
function handleClick(event) {
  const trigger = targetClosest(event, '[aria-haspopup="menu"]');
  if (trigger) {
    if (trigger === openTrigger) closeMenu();
    else openMenu(trigger);
    return;
  }
  // Auswahl im Menü (die eigene Aktion lief schon beim Element selbst) oder Tipp daneben
  closeMenu();
}

/** @param {KeyboardEvent} event */
function handleKey(event) {
  if (event.key !== 'Escape' || !openTrigger) return;
  const trigger = openTrigger;
  closeMenu();
  trigger.focus();
}

export function initMenus() {
  document.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKey);
}
