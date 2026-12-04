/* =========================================================
   YGO Scanner – js/cardimages.js
   Offizielle Kartenbilder für Ordner und Quartett-Spiel.
   Jedes Bild wird nur EINMAL aus der Kartendatenbank geladen
   und dann auf dem Handy gespeichert (danach auch offline).
   Eigene Fotos bleiben unberührt.
   ========================================================= */

import { els, idbKV, IS_NATIVE, load, save } from './core.js';
import { nativePlugin } from './recognition.js';
import { isPhoto, PhotoDB } from './photos.js';
import { renderBinder } from './binder.js';

const CARD_IMAGE_URL = (id) => `https://images.ygoprodeck.com/images/cards/${id}.jpg`;
export const CARD_IMAGE_MODE_KEY = 'ygo.binderImages'; // 'official' | 'own'

export const CardImageDB = idbKV('ygo-cardimages', 'img');

export function cardImageMode() {
  return load(CARD_IMAGE_MODE_KEY, 'official') === 'own' ? 'own' : 'official';
}

const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

async function downloadCardImage(id) {
  const url = CARD_IMAGE_URL(id);
  // In der App nativ laden (keine Browser-Sperren), im Browser normal
  const http = IS_NATIVE ? nativePlugin('CapacitorHttp') : null;
  if (http?.get) {
    try {
      const res = await http.get({ url, responseType: 'blob' });
      if (res?.status === 200 && typeof res.data === 'string' && res.data.length > 200) {
        return res.data.startsWith('data:') ? res.data : `data:image/jpeg;base64,${res.data}`;
      }
    } catch {
      /* weiter mit fetch */
    }
  }
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`Bild ${id}: ${res.status}`);
  const blob = await res.blob();
  if (!blob.type.startsWith('image/')) throw new Error(`Bild ${id}: kein Bild`);
  return blobToDataUrl(blob);
}

// Warteschlange: höchstens 2 gleichzeitig und mit Pause – schont die Kartendatenbank
const cardImageQueue = [];
const cardImageWaiting = new Map(); // id → Promise
const cardImageFailed = new Map();  // id → Zeitpunkt (nicht ständig neu versuchen)
let cardImageActive = 0;

function pumpCardImages() {
  while (cardImageActive < 2 && cardImageQueue.length) {
    const job = cardImageQueue.shift();
    cardImageActive++;
    downloadCardImage(job.id)
      .then(async (dataUrl) => {
        await CardImageDB.set(job.id, dataUrl);
        job.resolve(dataUrl);
      })
      .catch(() => {
        cardImageFailed.set(job.id, Date.now());
        job.resolve(null);
      })
      .finally(() => {
        cardImageWaiting.delete(job.id);
        setTimeout(() => {
          cardImageActive--;
          pumpCardImages();
        }, 250);
      });
  }
}

// Gespeichertes Bild sofort; sonst (wenn gewünscht) herunterladen
export async function cardImage(id, { download = true } = {}) {
  if (!Number.isInteger(id)) return null;
  const cached = await CardImageDB.get(id);
  if (isPhoto(cached)) return cached;
  if (!download || !navigator.onLine) return null;
  if (Date.now() - (cardImageFailed.get(id) ?? 0) < 10 * 60_000) return null;
  if (!cardImageWaiting.has(id)) {
    cardImageWaiting.set(id, new Promise((resolve) => {
      cardImageQueue.push({ id, resolve });
      pumpCardImages();
    }));
  }
  return cardImageWaiting.get(id);
}

/* Bestes Bild für einen Sammlungseintrag – je nach Einstellung.
   Gibt sofort zurück, was da ist; fehlende offizielle Bilder werden im
   Hintergrund geladen und melden sich über onLoaded. */
export async function entryPicture(entry, ownPhoto, onLoaded = null) {
  const own = isPhoto(ownPhoto) ? ownPhoto : null;
  const id = Number.isInteger(entry.cardId) ? entry.cardId : null;
  const official = id != null ? await cardImage(id, { download: false }) : null;
  if (id != null && !official && entry.kind !== 'sealed') {
    cardImage(id).then((img) => { if (img && onLoaded) onLoaded(img); });
  }
  if (cardImageMode() === 'official') return { src: official ?? own, official: Boolean(official) };
  return { src: own ?? official, official: !own && Boolean(official) };
}

// Nur die Bildquelle eines Eintrags (eigenes Foto wird dafür aus der Datenbank geholt)
export async function entryPictureSrc(entry) {
  const own = await PhotoDB.get(entry.id).catch(() => null);
  return (await entryPicture(entry, own)).src;
}

export function renderCardImageSwitch() {
  if (!els.binderImageSwitch) return;
  const mode = cardImageMode();
  els.binderImageSwitch.querySelectorAll('button[data-img]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.img === mode));
  });
}

export function initCardImages() {
  if (!els.binderImageSwitch) return;
  els.binderImageSwitch.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-img]');
    if (!button) return;
    save(CARD_IMAGE_MODE_KEY, button.dataset.img);
    renderCardImageSwitch();
    renderBinder();
  });
  renderCardImageSwitch();
}
