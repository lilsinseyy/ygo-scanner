import { $$, els, IS_NATIVE, nativePlugin, targetClosest } from './core.js';
import { isPhoto, PhotoDB } from './photos.js';
import { Events } from './events.js';
import { idbKV, load, save } from './store.js';

/** @param {number} id */
const CARD_IMAGE_URL = (id) => `https://images.ygoprodeck.com/images/cards/${id}.jpg`;
export const CARD_IMAGE_MODE_KEY = 'ygo.binderImages'; // 'official' | 'own'

const IDB_NAME = 'ygo-cardimages';
const MOVED_KEY = 'ygo.cardImagesInCache';

/**
 * Android: Kartenbilder als Dateien im Cache-Ordner der App. Den nimmt die Android-Sicherung nicht mit –
 * sie hat höchstens 25 MB, und schon gut 200 Kartenbilder füllen das. Die Bilder lassen sich jederzeit neu laden.
 * @param {any} fs Capacitor-Filesystem
 */
function cacheFolderStore(fs) {
  const where = (/** @type {IDBValidKey} */ id) => ({ path: `card-images/${id}.txt`, directory: 'CACHE', encoding: 'utf8' });
  return {
    /** @param {IDBValidKey} id */
    get: (id) => fs.readFile(where(id)).then((/** @type {{ data: unknown }} */ r) => r.data).catch(() => null),
    /** @param {IDBValidKey} id @param {string} dataUrl */
    set: (id, dataUrl) => fs.writeFile({ ...where(id), data: dataUrl, recursive: true }).catch(() => null),
  };
}

const nativeFs = IS_NATIVE ? nativePlugin('Filesystem') : null;
export const CardImageDB = nativeFs?.readFile && nativeFs?.writeFile ? cacheFolderStore(nativeFs) : idbKV(IDB_NAME, 'img');

// Einmalig: Bilder aus älteren App-Versionen (noch in der Datenbank, also in der Sicherung) in den Cache-Ordner
export async function moveOldCardImages() {
  if (!nativeFs?.readFile || !nativeFs?.writeFile || load(MOVED_KEY, false)) return;
  const old = idbKV(IDB_NAME, 'img');
  for (const id of await old.keys()) {
    const dataUrl = await old.get(id);
    if (isPhoto(dataUrl)) await CardImageDB.set(id, /** @type {string} */ (dataUrl));
  }
  (await old.db().catch(() => null))?.close();
  await new Promise((done) => {
    const r = indexedDB.deleteDatabase(IDB_NAME);
    r.onsuccess = r.onerror = r.onblocked = done;
  });
  save(MOVED_KEY, true);
}

export function cardImageMode() {
  return load(CARD_IMAGE_MODE_KEY, 'official') === 'own' ? 'own' : 'official';
}

/** @param {Blob} blob @returns {Promise<string>} */
const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** @param {number} id @returns {Promise<string>} */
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
/** @type {{ id: number, resolve: (src: string | null) => void }[]} */
const cardImageQueue = [];
/** @type {Map<number, Promise<string | null>>} */
const cardImageWaiting = new Map();
/** @type {Map<number, number>} Zeitpunkt des Fehlschlags (nicht ständig neu versuchen) */
const cardImageFailed = new Map();
let cardImageActive = 0;

function pumpCardImages() {
  while (cardImageActive < 2 && cardImageQueue.length) {
    const job = cardImageQueue.shift();
    if (!job) break;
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
/** @param {number | null | undefined} id @param {{ download?: boolean }} [options] @returns {Promise<string | null>} */
export async function cardImage(id, { download = true } = {}) {
  if (typeof id !== 'number' || !Number.isInteger(id)) return null;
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
  return cardImageWaiting.get(id) ?? null;
}

/* Bestes Bild für einen Sammlungseintrag – je nach Einstellung.
   Gibt sofort zurück, was da ist; fehlende offizielle Bilder werden im
   Hintergrund geladen und melden sich über onLoaded. */
// Bild-ID des offiziellen Bildes: das gewählte Artwork, sonst das Standard-Artwork (= Karten-ID)
/** @param {{ cardId?: number | null, imageId?: number | null }} entry */
export function officialImageId(entry) {
  if (Number.isInteger(entry.imageId)) return /** @type {number} */ (entry.imageId);
  return Number.isInteger(entry.cardId) ? /** @type {number} */ (entry.cardId) : null;
}

/** @param {{ cardId?: number | null, imageId?: number | null, kind?: string }} entry @param {unknown} ownPhoto @param {(src: string) => void} [onLoaded] */
export async function entryPicture(entry, ownPhoto, onLoaded) {
  const own = isPhoto(ownPhoto) ? ownPhoto : null;
  const id = officialImageId(entry);
  const official = id != null ? await cardImage(id, { download: false }) : null;
  if (id != null && !official && entry.kind !== 'sealed') {
    cardImage(id).then((img) => { if (img && onLoaded) onLoaded(img); });
  }
  if (cardImageMode() === 'official') return { src: official ?? own, official: Boolean(official) };
  return { src: own ?? official, official: !own && Boolean(official) };
}

// Nur die Bildquelle eines Eintrags (eigenes Foto wird dafür aus der Datenbank geholt)
/** @param {CollectionEntry} entry */
export async function entryPictureSrc(entry) {
  const own = await PhotoDB.get(entry.id).catch(() => null);
  return (await entryPicture(entry, own)).src;
}

export function renderCardImageSwitch() {
  if (!els.binderImageSwitch) return;
  const mode = cardImageMode();
  $$('button[data-img]', els.binderImageSwitch).forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.img === mode));
  });
}

export function initCardImages() {
  setTimeout(() => moveOldCardImages().catch(() => {}), 20_000); // nach dem Start, wenn es ruhig ist
  if (!els.binderImageSwitch) return;
  els.binderImageSwitch.addEventListener('click', (event) => {
    const button = targetClosest(event, 'button[data-img]');
    if (!button) return;
    save(CARD_IMAGE_MODE_KEY, button.dataset.img);
    renderCardImageSwitch();
    Events.emit('looks:changed');
  });
  renderCardImageSwitch();
}
