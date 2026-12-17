import { _t } from './i18n.js';
import { $$, clamp, els, priceText, takeFile, targetClosest } from './core.js';
import { setIconText } from './icons.js';
import { loadImage } from './camera.js';
import { enhanceCardPhoto, isPhoto, PhotoDB } from './photos.js';
import { CARD_IMAGE_MODE_KEY, cardImage, cardImageMode, officialImageId, renderCardImageSwitch } from './cardimages.js';
import { Events } from './events.js';
import { save } from './store.js';
import { foilOf } from './cardtext.js';
import { FOIL_STRENGTHS, foilStrength, setFoilStrength } from './foil.js';
import { showToast } from './toast.js';

export const CardViewer = (() => {
  const MAX = 12; // maximale Neigung in Grad
  /** @type {import('./collection.js').CollectionEntry | null} */
  let entry = null;
  /** @type {{ official: string | null, own: string | null, showing: string | null }} */
  let pictures = { official: null, own: null, showing: null };
  let target = { x: 0, y: 0 };
  let cur = { x: 0, y: 0 };
  /** @type {{ beta: number, gamma: number } | null} Lage beim Öffnen = Mitte */
  let base = null;
  let sensor = false;
  let dragging = false;
  let frame = 0;
  let shine = 1; // Glanz-Stärke (js/foil.js)
  /** @type {CollectionEntry[]} Karten, durch die die Pfeile blättern (leer = nur diese eine) */
  let list = [];
  /** @type {((e: CollectionEntry) => void) | null} wird beim Schließen mit der zuletzt gezeigten Karte aufgerufen */
  let onLeave = null;
  let position = -1; // Stelle in der Liste – zählt beim Tippen sofort weiter, das Bild zieht nach
  let showing = 0; // nur das Bild der zuletzt gewählten Karte anzeigen (Bilder laden unterschiedlich schnell)

  function apply() {
    cur.x += (target.x - cur.x) * 0.14;
    cur.y += (target.y - cur.y) * 0.14;
    const { x, y } = cur;
    els.cardViewerCard.style.transform = `perspective(1600px) rotateX(${x.toFixed(2)}deg) rotateY(${y.toFixed(2)}deg)`;
    // Kartenkante: auf der Seite sichtbar, die sich vom Betrachter wegdreht (Pappe ist ~0,3 mm dick)
    els.cardViewerCard.style.setProperty('--edge-x', (-y / MAX * 3).toFixed(2));
    els.cardViewerCard.style.setProperty('--edge-y', (x / MAX * 3).toFixed(2));
    const tilt = Math.min(1, Math.hypot(x, y) / MAX);
    els.cardViewerHolo.style.transform = `translate3d(${(y * 1.6).toFixed(1)}%, ${(-x * 1.6).toFixed(1)}%, 0)`;
    els.cardViewerHolo.style.opacity = Math.min(1, (0.2 + tilt * 0.6) * shine).toFixed(3);
    els.cardViewerGlare.style.transform = `translate3d(${(-y * 2.4).toFixed(1)}%, ${(x * 2.4).toFixed(1)}%, 0)`;
    els.cardViewerGlare.style.opacity = Math.min(1, (0.25 + tilt * 0.45) * shine).toFixed(3);
    frame = requestAnimationFrame(apply);
  }

  /** @param {DeviceOrientationEvent} event */
  function onOrientation(event) {
    if (dragging || event.beta == null || event.gamma == null) return;
    if (!base) base = { beta: event.beta, gamma: event.gamma };
    sensor = true;
    // Gamma springt bei ±90° um – solche Sprünge ignorieren statt die Karte umklappen zu lassen
    if (Math.abs(event.gamma - base.gamma) > 60) { base = { beta: event.beta, gamma: event.gamma }; return; }
    const tx = clamp((base.beta - event.beta) * 0.6, -MAX, MAX);
    const ty = clamp((event.gamma - base.gamma) * 0.6, -MAX, MAX);
    // Sensorrauschen glätten
    target.x += (tx - target.x) * 0.35;
    target.y += (ty - target.y) * 0.35;
  }

  /** @param {PointerEvent} event */
  function onPointer(event) {
    if (!dragging) return;
    const rect = els.cardViewerStage.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    target.y = clamp(px * 2 * MAX, -MAX, MAX);
    target.x = clamp(-py * 2 * MAX, -MAX, MAX);
  }

  /** @param {string | null} src */
  function showPicture(src) {
    pictures.showing = src;
    els.cardViewerImg.hidden = !src;
    els.cardViewerEmpty.hidden = Boolean(src);
    if (src) els.cardViewerImg.src = src;
    const both = pictures.official && pictures.own;
    els.cardViewerSwitch.hidden = !both;
    if (both) setIconText(els.cardViewerSwitch, src === pictures.own ? 'image' : 'camera', src === pictures.own ? _t('Offizielles Bild') : _t('Mein Foto zeigen'));
  }

  // Pfeile und Zähler passend zur Stelle in der Liste
  function updateBrowsing() {
    const browsing = list.length > 1 && position >= 0;
    els.cardViewerPrev.hidden = !browsing;
    els.cardViewerNext.hidden = !browsing;
    els.cardViewerCount.hidden = !browsing;
    els.cardViewerPrev.disabled = position <= 0;
    els.cardViewerNext.disabled = position >= list.length - 1;
    els.cardViewerCount.textContent = browsing ? `${position + 1} / ${list.length}` : '';
  }

  // Bild, Name und Angaben einer Karte
  /** @param {CollectionEntry} e */
  async function show(e) {
    const request = ++showing;
    const own = await PhotoDB.get(e.id).catch(() => null);
    const id = officialImageId(e);
    const official = id != null ? await cardImage(id) : null;
    if (request !== showing) return; // inzwischen wurde schon weitergeblättert
    entry = e;
    pictures = { official, own: isPhoto(own) ? own : null, showing: null };
    const preferred = cardImageMode() === 'own' ? (pictures.own ?? official) : (official ?? pictures.own);
    els.cardViewerEmpty.textContent = e.name;
    showPicture(preferred);
    els.cardViewerCard.dataset.foil = foilOf(e.rarity);
    els.cardViewerName.textContent = e.name;
    els.cardViewerMeta.textContent = [e.code, e.rarity, e.quantity > 1 ? `${e.quantity}×` : '', e.price ? priceText(e.price, e.priceKind) : '']
      .filter(Boolean).join(' · ');
  }

  /** @param {number} step  -1 = vorherige, 1 = nächste Karte */
  function browse(step) {
    const next = list[position + step];
    if (!next || !els.cardViewer.open) return;
    position += step;
    updateBrowsing();
    show(next);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.cardViewerCard.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    }
  }

  function markStrength() {
    shine = FOIL_STRENGTHS[foilStrength()].shine;
    $$('button[data-strength]', els.cardViewerStrength).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.strength === foilStrength())));
  }

  /**
   * @param {CollectionEntry} e
   * @param {{ list?: CollectionEntry[], onLeave?: (e: CollectionEntry) => void, sleeve?: string }} [options]
   *   list: Karten zum Blättern (z. B. der Ordner), onLeave: beim Schließen mit der zuletzt gezeigten Karte,
   *   sleeve: Hülle aus dem Ordner, die die Karte auch groß trägt
   */
  async function open(e, options = {}) {
    list = options.list ?? [];
    onLeave = options.onLeave ?? null;
    els.cardViewerSleeve.className = `cv-sleeve sleeve-host${options.sleeve ? ` sleeve-${options.sleeve}` : ''}`;
    els.cardViewerSleeve.hidden = !options.sleeve;
    position = list.findIndex((x) => x.id === e.id);
    updateBrowsing();
    await show(e);
    target = { x: -4, y: 7 };
    cur = { x: 0, y: 0 };
    base = null;
    sensor = false;
    els.cardViewerHint.textContent = _t('Neige dein Handy – oder ziehe mit dem Finger über die Karte.');
    if (typeof els.cardViewer.showModal === 'function') els.cardViewer.showModal();
    else els.cardViewer.setAttribute('open', '');
    setTimeout(() => { if (!sensor && !dragging) target = { x: 0, y: 0 }; }, 450);
    // iPhone fragt vor Bewegungsdaten nach Erlaubnis, Android liefert die Lage direkt
    const orientation = /** @type {any} */ (window.DeviceOrientationEvent);
    if (typeof orientation?.requestPermission === 'function') orientation.requestPermission().catch(() => {});
    window.addEventListener('deviceorientation', onOrientation);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(apply);
  }

  function close() {
    window.removeEventListener('deviceorientation', onOrientation);
    cancelAnimationFrame(frame);
    frame = 0;
    if (els.cardViewer.open) els.cardViewer.close();
  }

  function init() {
    els.binderPhoto.addEventListener('change', handleBinderPhoto);
    // Hülle wächst mit der Karte (deren Größe hängt vom Bildschirm ab, z. B. beim Drehen)
    new ResizeObserver(() => {
      els.cardViewerCard.style.setProperty('--sleeve-scale', String(els.cardViewerCard.clientWidth / 100));
    }).observe(els.cardViewerCard);
    els.cardViewerClose.addEventListener('click', close);
    els.cardViewer.addEventListener('close', () => {
      window.removeEventListener('deviceorientation', onOrientation);
      cancelAnimationFrame(frame);
      if (entry && onLeave) onLeave(entry);
      onLeave = null;
    });
    markStrength();
    els.cardViewerPrev.addEventListener('click', () => browse(-1));
    els.cardViewerNext.addEventListener('click', () => browse(1));
    els.cardViewer.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') browse(-1);
      else if (event.key === 'ArrowRight') browse(1);
    });
    els.cardViewerStrength.addEventListener('click', (event) => {
      const button = targetClosest(event, 'button[data-strength]');
      if (!button) return;
      setFoilStrength(button.dataset.strength ?? 'medium');
      markStrength();
    });
    // Tippen neben die Karte schließt
    els.cardViewer.addEventListener('click', (event) => { if (event.target === els.cardViewer) close(); });
    const stage = els.cardViewerStage;
    stage.addEventListener('pointerdown', (event) => {
      dragging = true;
      stage.setPointerCapture?.(event.pointerId);
      onPointer(event);
    });
    stage.addEventListener('pointermove', onPointer);
    const release = () => {
      dragging = false;
      base = null; // Lagesensor: aktuelle Haltung wird neue Mitte
      if (!sensor) target = { x: 0, y: 0 };
    };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    els.cardViewerSwitch.addEventListener('click', () => {
      showPicture(pictures.showing === pictures.own ? pictures.official : pictures.own);
    });
    els.cardViewerPhoto.addEventListener('click', () => {
      if (!entry) return;
      close();
      startBinderPhoto(entry.id);
    });
  }

  return { open, close, init, get entry() { return entry; } };
})();

/** @type {string | null} Karte, für die gerade ein eigenes Foto ausgewählt wird */
let photoTarget = null;

/** @param {string} id */
export function startBinderPhoto(id) {
  photoTarget = id;
  els.binderPhoto.click();
}

/** @param {Event} event */
async function handleBinderPhoto(event) {
  const file = takeFile(event);
  if (!file || !photoTarget || !file.type.startsWith('image/')) return;
  const img = await loadImage(file);
  await PhotoDB.set(photoTarget, enhanceCardPhoto(img));
  photoTarget = null;
  if (cardImageMode() === 'official') {
    save(CARD_IMAGE_MODE_KEY, 'own'); // eigenes Foto soll man sofort sehen
    renderCardImageSwitch();
  }
  Events.emit('looks:changed');
  showToast(_t('Foto gespeichert.'));
}
