import { _t } from './i18n.js';
import { el, els } from './core.js';
import { setIconText } from './icons.js';
import { Events } from './events.js';

/* ---------- Einband: auf- und zuklappen ----------
   Der Deckel ist ein Kind der Ordnerseite (#binderGrid) und hat damit dieselbe Bezugskante
   wie der Einband (::before der Seite) – er liegt genau darauf, auch wenn sich darüber etwas
   verschiebt. Geöffnet wird er nach der Animation entfernt; zugeklappt bleibt er liegen,
   bis man ihn antippt oder „Aufklappen“ wählt. Einband und Titel gibt sleeves.js mit. */

let closed = false;
let swinging = false;
let swingId = 0; // nur die jüngste Drehung gibt den Knopf wieder frei

export const isBinderClosed = () => closed;

/** @param {boolean} value */
function setClosed(value) {
  closed = value;
  setIconText(els.binderToggle, 'book', closed ? _t('Aufklappen') : _t('Zuklappen'));
  els.binderToggle.setAttribute('aria-pressed', String(closed));
  els.binderView.classList.toggle('is-closed', closed);
  Events.emit('binder:lid', { closed }); // Ordner sperrt/öffnet das Blättern
}

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  || typeof els.binderGrid.animate !== 'function' || !els.binderGrid.offsetWidth;

// alten Deckel samt laufender Drehung entfernen (deren Ende wird dann übersprungen)
function removeLid() {
  const old = els.binderGrid.querySelector('.binder-lid');
  old?.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  old?.remove();
}

/** @param {string} cover @param {string} title */
function makeLid(cover, title) {
  removeLid();
  const lid = el('div', null, { class: 'binder-lid', 'aria-hidden': 'true' });
  lid.dataset.cover = cover;
  const front = el('div', null, { class: 'lid-front' });
  const plate = el('span', title, { class: 'lid-title' });
  front.append(plate);
  lid.append(front, el('div', null, { class: 'lid-inside' }));
  els.binderGrid.append(lid);
  fitTitle(plate);
  return lid;
}

// Kein Wort im Titel darf umbrechen: ragt die breiteste Zeile in den Innenabstand des Schilds,
// die Schrift schrittweise verkleinern; passt sie selbst bei 55 % nicht (sehr langes Wort), darf es
// umbrechen. Gemessen wird der Text selbst – Überstand in den Innenabstand zählt für scrollWidth nicht.
/** @param {HTMLElement} plate */
function fitTitle(plate) {
  const style = getComputedStyle(plate);
  const room = plate.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const text = document.createRange();
  text.selectNodeContents(plate);
  for (let fit = 1; fit > 0.5; fit -= 0.05) {
    plate.style.setProperty('--title-fit', fit.toFixed(2));
    if (text.getBoundingClientRect().width <= room + 0.5) return;
  }
  plate.classList.add('may-break');
}

/** @param {number} deg */
const turn = (deg) => ({ transform: `perspective(1800px) rotateY(${deg}deg)` });

/* Bewegungen des Deckels um den Rücken. fill „both“: die Startlage gilt schon vor dem ersten Bild –
   mit „forwards“ stand beim Zuklappen kurz der fertig geschlossene Deckel da (Aufblitzen).
   Aufklappen: vom geschlossenen Deckel bis fast flach nach links; Vorder- und Innenseite selbst
   umschalten (siehe Umblättern), sonst zeigen manche Handys den Titel gespiegelt am Rand.
   Zuklappen: erst ab senkrecht (−90°) – davor läge der Deckel links außerhalb des Ordners, und der
   Tipp bliebe eine halbe Sekunde ohne sichtbare Wirkung; bis 0° zeigt nur die Vorderseite nach vorn. */
const SWINGS = {
  open: {
    lid: [turn(0), turn(-178)],
    front: [{ opacity: 1 }, { opacity: 1, offset: 0.48 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }],
    inside: [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.52 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }],
    timing: { duration: 900, delay: 150, easing: 'cubic-bezier(.5,0,.2,1)' },
  },
  close: {
    lid: [turn(-90), turn(0)],
    front: null,
    inside: null,
    timing: { duration: 650, delay: 0, easing: 'cubic-bezier(.35,0,.25,1)' },
  },
};

/** @param {HTMLElement} lid @param {'open' | 'close'} kind */
async function swing(lid, kind) {
  const motion = SWINGS[kind];
  /** @type {KeyframeAnimationOptions} */
  const timing = { ...motion.timing, fill: 'both' };
  const anim = lid.animate(motion.lid, timing);
  if (motion.front) lid.querySelector('.lid-front')?.animate(motion.front, timing);
  if (motion.inside) lid.querySelector('.lid-inside')?.animate(motion.inside, timing);
  const id = ++swingId;
  swinging = true;
  els.binderToggle.disabled = true;
  try {
    await anim.finished;
    return true;
  } catch {
    return false; // abgebrochen, weil ein neuer Deckel kam
  } finally {
    if (id === swingId) {
      swinging = false;
      els.binderToggle.disabled = false;
    }
  }
}

/** Ordner aufschlagen (beim Öffnen der Ansicht, nach neuem Einband, „Aufklappen“) @param {string} cover @param {string} title */
export async function openBinder(cover, title) {
  setClosed(false);
  removeLid();
  if (calm()) return;
  const lid = makeLid(cover, title);
  if (await swing(lid, 'open')) lid.remove();
}

/** Ordner zuklappen: Deckel dreht zurück und bleibt liegen @param {string} cover @param {string} title */
export async function closeBinder(cover, title) {
  if (closed || swinging) return;
  setClosed(true);
  const lid = makeLid(cover, title);
  if (!calm() && !(await swing(lid, 'close'))) return;
  lid.getAnimations({ subtree: true }).forEach((a) => a.cancel()); // Ruhelage: ohne Drehung, Vorderseite oben
  lid.classList.add('closed');
}

export function initBinderLid() {
  setClosed(false);
}
