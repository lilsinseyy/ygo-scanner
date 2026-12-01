'use strict';

/* =========================================================
   YGO Scanner – js/photos.js
   Eigene Kartenfotos (für den Sammelordner) in IndexedDB –
   dort ist viel mehr Platz als im normalen Browser-Speicher.
   Alle Dateien teilen sich einen gemeinsamen Bereich und werden
   in fester Reihenfolge geladen (siehe index.html).
   ========================================================= */

const PhotoDB = (() => {
  let dbPromise = null;

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open('ygo-photos', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('photos');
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
      const tx = db.transaction('photos', mode);
      const request = action(tx.objectStore('photos'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  return {
    get: (id) => run('readonly', (s) => s.get(id)).catch(() => null),
    set: (id, dataUrl) => run('readwrite', (s) => s.put(dataUrl, id)).catch(() => null),
    remove: (id) => run('readwrite', (s) => s.delete(id)).catch(() => null),
    keys: () => run('readonly', (s) => s.getAllKeys()).catch(() => []),
    // Alle Fotos als { id: dataUrl } – für das Backup
    async all() {
      try {
        const db = await open();
        return await new Promise((resolve, reject) => {
          const out = {};
          const tx = db.transaction('photos', 'readonly');
          tx.objectStore('photos').openCursor().onsuccess = (event) => {
            const cursor = event.target.result;
            if (cursor) {
              out[cursor.key] = cursor.value;
              cursor.continue();
            }
          };
          tx.oncomplete = () => resolve(out);
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        return {};
      }
    },
  };
})();

const isPhoto = (v) => typeof v === 'string' && v.startsWith('data:image/') && v.length < 12_000_000;

/* Fotoqualität (längste Seite in Pixeln) – einstellbar unter Mehr → Daten */
const PHOTO_QUALITY = {
  standard: { side: 720, q: 0.82, label: 'Standard – 720 px, ca. 80 KB je Foto' },
  high: { side: 1600, q: 0.88, label: 'Hoch – 1600 px, ca. 400 KB je Foto' },
  max: { side: 3840, q: 0.9, label: '4K – bis 3840 px, ca. 2 MB je Foto' },
};
const PHOTO_QUALITY_KEY = 'ygo.photoQuality';
const BACKUP_PHOTO_SIDE = 1600; // Fotos in Backups höchstens so groß (sonst werden Dateien riesig)
const INTERNAL_PHOTO_SIDE = 600; // Android-Sicherung hat max. 25 MB

function photoQuality() {
  const id = load(PHOTO_QUALITY_KEY, 'high');
  return PHOTO_QUALITY[id] ? { id, ...PHOTO_QUALITY[id] } : { id: 'high', ...PHOTO_QUALITY.high };
}

// Bild (Canvas, Image, ImageBitmap) – optional ein Ausschnitt – als JPEG in der eingestellten Qualität
function encodePhoto(source, crop = null, quality = photoQuality()) {
  const sw = crop?.sw ?? (source.naturalWidth || source.width);
  const sh = crop?.sh ?? (source.naturalHeight || source.height);
  const scale = Math.min(1, quality.side / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (crop) ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, c.width, c.height);
  else ctx.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality.q);
}

// Foto verkleinern (für Backups); kleinere Fotos bleiben unverändert
function shrinkPhoto(dataUrl, maxSide, q = 0.85) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (Math.max(img.naturalWidth, img.naturalHeight) <= maxSide) resolve(dataUrl);
      else resolve(encodePhoto(img, null, { side: maxSide, q }));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// Belegter Speicher der App (Fotos, Daten) – soweit der Browser es verrät
async function storageUsage() {
  try {
    const { usage } = await navigator.storage.estimate();
    return usage ?? null;
  } catch {
    return null;
  }
}

// Fotos von Einträgen entfernen, die es nicht mehr gibt
async function cleanupPhotos() {
  const collection = getCollection();
  // Leere Sammlung (z. B. direkt nach Neuinstallation, vor dem Wiederherstellen): nichts löschen
  if (!collection.length) return;
  const ids = new Set(collection.map((e) => e.id));
  const keys = await PhotoDB.keys();
  await Promise.all(keys.filter((k) => !ids.has(k)).map((k) => PhotoDB.remove(k)));
}

/* Einstellung unter Mehr → Daten */
async function renderPhotoQuality() {
  if (!els.photoQuality) return;
  const current = photoQuality().id;
  els.photoQuality.replaceChildren(...Object.entries(PHOTO_QUALITY).map(([id, q]) => el('option', q.label, { value: id })));
  els.photoQuality.value = current;
  const usage = await storageUsage();
  const count = (await PhotoDB.keys()).length;
  els.photoQualityInfo.textContent = `Gilt für neue Fotos (Scan, Ordner, Ordnerseite). ${pl(count, 'Foto', 'Fotos')} gespeichert`
    + (usage != null ? `, App belegt ca. ${(usage / 1024 / 1024).toFixed(0)} MB.` : '.')
    + ` In Backups werden Fotos auf höchstens ${BACKUP_PHOTO_SIDE} px verkleinert, damit die Dateien handlich bleiben.`;
}

function initPhotoQuality() {
  els.photoQuality.addEventListener('change', () => {
    save(PHOTO_QUALITY_KEY, els.photoQuality.value);
    renderPhotoQuality();
    showToast(`Fotoqualität: ${PHOTO_QUALITY[els.photoQuality.value].label.split(' –')[0]}`);
  });
  renderPhotoQuality();
}
