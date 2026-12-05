import { _t } from './i18n.js';
import { clamp, els, priceText, takeFile } from './core.js';
import { setIconText } from './icons.js';
import { loadImage } from './camera.js';
import { enhanceCardPhoto, isPhoto, PhotoDB } from './photos.js';
import { CARD_IMAGE_MODE_KEY, cardImage, cardImageMode, officialImageId, renderCardImageSwitch } from './cardimages.js';
import { Events } from './events.js';
import { save } from './store.js';
import { foilOf } from './cardtext.js';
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
    els.cardViewerHolo.style.opacity = (0.2 + tilt * 0.6).toFixed(3);
    els.cardViewerGlare.style.transform = `translate3d(${(-y * 2.4).toFixed(1)}%, ${(x * 2.4).toFixed(1)}%, 0)`;
    els.cardViewerGlare.style.opacity = (0.25 + tilt * 0.45).toFixed(3);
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

  /** @param {CollectionEntry} e */
  async function open(e) {
    entry = e;
    const own = await PhotoDB.get(e.id).catch(() => null);
    const id = officialImageId(e);
    const official = id != null ? await cardImage(id) : null;
    pictures = { official, own: isPhoto(own) ? own : null, showing: null };
    const preferred = cardImageMode() === 'own' ? (pictures.own ?? official) : (official ?? pictures.own);
    els.cardViewerEmpty.textContent = e.name;
    showPicture(preferred);
    els.cardViewerCard.dataset.foil = foilOf(e.rarity);
    els.cardViewerName.textContent = e.name;
    els.cardViewerMeta.textContent = [e.code, e.rarity, e.quantity > 1 ? `${e.quantity}×` : '', e.price ? priceText(e.price, e.priceKind) : '']
      .filter(Boolean).join(' · ');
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
    els.cardViewerClose.addEventListener('click', close);
    els.cardViewer.addEventListener('close', () => {
      window.removeEventListener('deviceorientation', onOrientation);
      cancelAnimationFrame(frame);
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
