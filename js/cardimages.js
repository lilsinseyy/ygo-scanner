'use strict';

/* =========================================================
   YGO Scanner – js/cardimages.js
   Offizielle Kartenbilder für Ordner und Quartett-Spiel.
   Jedes Bild wird nur EINMAL aus der Kartendatenbank geladen
   und dann auf dem Handy gespeichert (danach auch offline).
   Eigene Fotos bleiben unberührt.
   ========================================================= */

const CARD_IMAGE_URL = (id) => `https://images.ygoprodeck.com/images/cards/${id}.jpg`;
const CARD_IMAGE_MODE_KEY = 'ygo.binderImages'; // 'official' | 'own'

const CardImageDB = (() => {
  let dbPromise = null;
  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open('ygo-cardimages', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('img');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }).catch((err) => {
        dbPromise = null;
        throw err;
      });
    }
    return dbPromise;
  }
  async function run(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('img', mode);
      const request = action(tx.objectStore('img'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  return {
    get: (id) => run('readonly', (s) => s.get(id)).catch(() => null),
    set: (id, dataUrl) => run('readwrite', (s) => s.put(dataUrl, id)).catch(() => null),
    count: () => run('readonly', (s) => s.count()).catch(() => 0),
  };
})();

function cardImageMode() {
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
async function cardImage(id, { download = true } = {}) {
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
async function entryPicture(entry, ownPhoto, onLoaded = null) {
  const own = isPhoto(ownPhoto) ? ownPhoto : null;
  const id = Number.isInteger(entry.cardId) ? entry.cardId : null;
  const official = id != null ? await cardImage(id, { download: false }) : null;
  if (id != null && !official && entry.kind !== 'sealed') {
    cardImage(id).then((img) => { if (img && onLoaded) onLoaded(img); });
  }
  if (cardImageMode() === 'official') return { src: official ?? own, official: Boolean(official) };
  return { src: own ?? official, official: !own && Boolean(official) };
}

function renderCardImageSwitch() {
  if (!els.binderImageSwitch) return;
  const mode = cardImageMode();
  els.binderImageSwitch.querySelectorAll('button[data-img]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.img === mode));
  });
}

function initCardImages() {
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
