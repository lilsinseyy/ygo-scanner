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

const isPhoto = (v) => typeof v === 'string' && v.startsWith('data:image/') && v.length < 400_000;

// Fotos von Einträgen entfernen, die es nicht mehr gibt
async function cleanupPhotos() {
  const collection = getCollection();
  // Leere Sammlung (z. B. direkt nach Neuinstallation, vor dem Wiederherstellen): nichts löschen
  if (!collection.length) return;
  const ids = new Set(collection.map((e) => e.id));
  const keys = await PhotoDB.keys();
  await Promise.all(keys.filter((k) => !ids.has(k)).map((k) => PhotoDB.remove(k)));
}
