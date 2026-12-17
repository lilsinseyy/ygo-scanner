import { _t } from './i18n.js';
import { el } from './core.js';
import { entryPicture } from './cardimages.js';
import { isPhoto, PhotoDB } from './photos.js';

/* ---------- Vorschaubilder in der Sammlungsliste ----------
   Jede Zeile beginnt mit einem ruhigen Platzhalter; das Bild (eigenes Foto oder offizielles, wie
   „Bilder im Ordner“ eingestellt) wird erst geholt, wenn die Zeile in die Nähe des Bildschirms kommt –
   bei langen Listen lädt so nichts unnötig. Antippen öffnet die Großansicht (data-action="view").
   Die Liste wird bei jeder Änderung neu gezeichnet (auch bei +/−): Bilder, die schon zu sehen waren,
   stehen dann sofort wieder da und werden nur im Hintergrund nachgeprüft – kein Flackern. */

/** @type {IntersectionObserver | null} */
let observer = null;
/** @type {WeakMap<Element, CollectionEntry>} */
let waiting = new WeakMap();
/** @type {Map<string, string>} Eintrag → zuletzt gezeigtes Bild (nur aus der vorigen Liste) */
let lastShown = new Map();

/**
 * Bild holen und einsetzen. Fehlt das offizielle Bild noch, lädt es im Hintergrund und meldet sich
 * dann – neu gewählt wird erst danach, damit ein eigenes Foto (Einstellung „Mein Foto“) gewinnt.
 * @param {HTMLElement} thumb
 * @param {CollectionEntry} entry
 */
async function fill(thumb, entry) {
  const own = await PhotoDB.get(entry.id).catch(() => null);
  const { src } = await entryPicture(entry, own, () => fill(thumb, entry));
  if (!thumb.isConnected) return;
  if (!isPhoto(src)) thumb.replaceChildren(); // Foto gelöscht, kein offizielles: wieder Platzhalter
  else if (thumb.querySelector('img')?.getAttribute('src') !== src) {
    // ein neues Bild blendet ein; beim Neuzeichnen übernommene (picture ohne fade-in, siehe entryThumb) nicht
    const img = picture(src);
    img.classList.add('fade-in');
    thumb.replaceChildren(img);
  }
}

/** @param {string} src */
const picture = (src) => el('img', null, { src, alt: '', decoding: 'async' });

/** @param {IntersectionObserverEntry[]} items */
function onVisible(items) {
  for (const { isIntersecting, target } of items) {
    const entry = isIntersecting ? waiting.get(target) : null;
    if (!entry) continue;
    observer?.unobserve(target);
    waiting.delete(target);
    fill(/** @type {HTMLElement} */ (target), entry);
  }
}

/** @param {CollectionEntry} entry */
export function entryThumb(entry) {
  const thumb = el('button', null, {
    type: 'button', class: 'entry-thumb', 'data-action': 'view', 'data-id': entry.id, 'aria-label': _t('„{0}“ groß ansehen', entry.name),
  });
  const shown = lastShown.get(entry.id);
  if (shown) thumb.append(picture(shown));
  if (!('IntersectionObserver' in window)) {
    fill(thumb, entry);
    return thumb;
  }
  observer ??= new IntersectionObserver(onVisible, { rootMargin: '300px 0px' });
  waiting.set(thumb, entry);
  observer.observe(thumb);
  return thumb;
}

/**
 * Vor dem Neuzeichnen der Liste: die alten Zeilen nicht weiter beobachten, ihre Bilder merken.
 * @param {HTMLElement} list
 */
export function forgetThumbs(list) {
  observer?.disconnect();
  waiting = new WeakMap();
  lastShown = new Map([...list.querySelectorAll('.entry-thumb')].flatMap((thumb) => {
    const src = thumb.querySelector('img')?.getAttribute('src');
    return src && thumb instanceof HTMLElement && thumb.dataset.id ? [[thumb.dataset.id, src]] : [];
  }));
}
