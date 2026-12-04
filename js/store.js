/* Datenspeicher
   Alle Daten liegen in IndexedDB (großer Speicher, mehrere hundert MB möglich).
   Lesen bleibt synchron: Beim Start wird alles einmal in den Arbeitsspeicher
   geladen, Schreiben geht sofort in den Speicher und gesammelt in die Datenbank.
   Ältere Daten aus localStorage werden beim Start einmalig übernommen.
   Ohne IndexedDB arbeitet die App wie früher mit localStorage weiter. */

import { IS_NATIVE, loadOnce } from './core.js';
import { ERROR_LOG_KEY, logError } from './errorlog.js';
import { INTRO_COVER_KEY, INTRO_KEY } from './intro.js';

// bleiben bewusst in localStorage (klein, müssen auch vor dem Start funktionieren)
const LOCAL_ONLY_KEYS = new Set([ERROR_LOG_KEY, 'ygo.test', INTRO_KEY, INTRO_COVER_KEY]);

// Zählt jede Änderung der Daten, damit Zwischenspeicher wissen, wann sie neu rechnen müssen
let version = 0;

/**
 * Ergebnis merken, bis sich irgendwelche gespeicherten Daten ändern (z. B. Statistiken)
 * @template T
 * @param {() => T} compute
 * @returns {() => T}
 */
export function cachedUntilChange(compute) {
  let cachedAt = -1;
  /** @type {T} */
  let value;
  return () => {
    if (cachedAt !== version) {
      value = compute();
      cachedAt = version;
    }
    return value;
  };
}

/* IndexedDB-Baustein:
   Ein Schlüssel-Wert-Speicher je Datenbank. Genutzt für App-Daten (Store),
   eigene Fotos (PhotoDB) und offizielle Kartenbilder (CardImageDB). */

/** @returns {Promise<IDBDatabase>} */
function idbOpen(name, store) {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('kein IndexedDB')); return; }
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(store);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Datenbank blockiert'));
  });
}

// Eine Transaktion ausführen; action(objectStore) darf mehrere Anfragen stellen
function idbRun(db, store, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaktion abgebrochen'));
  });
}

// Einfacher Speicher: get/set/remove/keys/count/entries – Fehler ergeben null bzw. leere Werte
export function idbKV(name, store) {
  const db = loadOnce(() => idbOpen(name, store));
  const run = async (mode, action) => idbRun(await db(), store, mode, action);
  return {
    db,
    get: (key) => run('readonly', (s) => s.get(key)).catch(() => null),
    set: (key, value) => run('readwrite', (s) => s.put(value, key)).catch(() => null),
    remove: (key) => run('readwrite', (s) => s.delete(key)).catch(() => null),
    keys: () => run('readonly', (s) => s.getAllKeys()).catch(() => []),
    count: () => run('readonly', (s) => s.count()).catch(() => 0),
    // Alles als { schlüssel: wert }
    async entries() {
      try {
        const out = {};
        await run('readonly', (s) => {
          s.openCursor().onsuccess = (event) => {
            const cursor = event.target.result;
            if (cursor) {
              out[cursor.key] = cursor.value;
              cursor.continue();
            }
          };
        });
        return out;
      } catch {
        return {};
      }
    },
  };
}

export const Store = (() => {
  const DB_NAME = 'ygo-data';
  const OS = 'kv';
  const cache = new Map();   // Schlüssel → JSON-Text
  const pending = new Map(); // noch nicht geschrieben: Schlüssel → JSON-Text oder null (= löschen)
  /** @type {IDBDatabase | null} */
  let db = null;
  let mode = 'local';        // 'idb', sobald die Datenbank bereit ist
  /** @type {Promise<void> | null} */
  let flushing = null;
  let warned = false;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ygo-store') : null;

  const req = (r) => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

  function writeAll(entries) {
    return idbRun(db, OS, 'readwrite', (os) => {
      entries.forEach(([key, json]) => (json == null ? os.delete(key) : os.put(json, key)));
    });
  }

  async function start() {
    try {
      const opened = await idbOpen(DB_NAME, OS);
      db = opened;
      const tx = opened.transaction(OS, 'readonly');
      const [keys, values] = await Promise.all([req(tx.objectStore(OS).getAllKeys()), req(tx.objectStore(OS).getAll())]);
      keys.forEach((key, i) => cache.set(key, values[i]));
      // localStorage → Datenbank (erstes Update oder Daten, die von außen hineingelegt wurden)
      /** @type {[string, string | null][]} */
      const moved = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith('ygo.') && !LOCAL_ONLY_KEYS.has(key)) moved.push([key, localStorage.getItem(key)]);
      }
      if (moved.length) {
        await writeAll(moved);
        moved.forEach(([key, json]) => { cache.set(key, json); localStorage.removeItem(key); });
      }
      opened.onversionchange = () => opened.close();
      mode = 'idb';
    } catch (error) {
      cache.clear();
      db = null;
      mode = 'local';
      logError('Datenbank nicht verfügbar – nutze localStorage', error);
    }
    channel?.addEventListener('message', ({ data }) => {
      if (mode !== 'idb' || !data?.key) return;
      if (data.json == null) cache.delete(data.key); else cache.set(data.key, data.json);
      version++;
      window.dispatchEvent(new CustomEvent('ygo-store', { detail: { key: data.key } }));
    });
    if (navigator.storage?.persist && !IS_NATIVE) navigator.storage.persisted?.().then((p) => p || navigator.storage.persist()).catch(() => {});
  }

  function flush() {
    if (flushing || !pending.size || !db) return flushing ?? Promise.resolve();
    const batch = [...pending];
    pending.clear();
    flushing = writeAll(batch)
      .then(() => { warned = false; })
      .catch((error) => {
        // nicht verloren: beim nächsten Speichern erneut versuchen (neuere Werte gehen vor)
        batch.forEach(([key, json]) => { if (!pending.has(key)) pending.set(key, json); });
        saveFailed(error);
      })
      .finally(() => {
        flushing = null;
        if (pending.size) setTimeout(flush, 2000);
      });
    return flushing;
  }

  function saveFailed(error) {
    logError('Speichern fehlgeschlagen', error);
    if (warned) return;
    warned = true;
    window.dispatchEvent(new CustomEvent('ygo-save-failed'));
  }

  const ready = start();

  return {
    ready,
    get mode() { return mode; },
    get(key) {
      if (mode === 'idb' && !LOCAL_ONLY_KEYS.has(key)) return cache.get(key) ?? null;
      return localStorage.getItem(key);
    },
    set(key, json, { quiet = false } = {}) {
      version++;
      if (mode === 'idb' && !LOCAL_ONLY_KEYS.has(key)) {
        cache.set(key, json);
        pending.set(key, json);
        Promise.resolve().then(flush);
        channel?.postMessage({ key, json });
        return true;
      }
      try {
        localStorage.setItem(key, json);
        return true;
      } catch (error) {
        if (!quiet) saveFailed(error);
        return false;
      }
    },
    remove(key) {
      version++;
      if (mode === 'idb' && !LOCAL_ONLY_KEYS.has(key)) {
        cache.delete(key);
        pending.set(key, null);
        Promise.resolve().then(flush);
        channel?.postMessage({ key, json: null });
      } else {
        localStorage.removeItem(key);
      }
    },
    flush,
    // Größe der gespeicherten Daten (ohne Fotos) in Zeichen ≈ Bytes
    size() {
      let total = 0;
      if (mode === 'idb') cache.forEach((json, key) => { total += key.length + (json?.length ?? 0); });
      else for (let i = 0; i < localStorage.length; i++) total += (localStorage.getItem(localStorage.key(i) ?? '') ?? '').length;
      return total;
    },
    // Alles löschen (nur für Tests/Neuinstallation)
    async clear() {
      cache.clear();
      pending.clear();
      if (db) await idbRun(db, OS, 'readwrite', (os) => os.clear());
      Object.keys(localStorage).filter((k) => k.startsWith('ygo.')).forEach((k) => localStorage.removeItem(k));
    },
  };
})();

export function load(key, fallback) {
  try {
    const value = Store.get(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

// Gibt false zurück, wenn sofort klar ist, dass nicht gespeichert werden konnte
export function save(key, value, options) {
  let json;
  try {
    json = JSON.stringify(value);
  } catch (error) {
    logError(`Daten für ${key} nicht speicherbar`, error);
    return false;
  }
  return Store.set(key, json, options);
}

export function forget(key) {
  Store.remove(key);
}
