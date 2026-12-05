import { _t } from './i18n.js';
import { clamp, ctx2d, el, els, pl } from './core.js';
import { getCollection } from './collection.js';
import { Events } from './events.js';
import { idbKV, load, save } from './store.js';
import { detectQuad, warpQuad } from './centering.js';
import { showToast } from './toast.js';

export const PhotoDB = (() => {
  const kv = idbKV('ygo-photos', 'photos');
  return {
    get: kv.get,
    set: kv.set,
    remove: kv.remove,
    keys: kv.keys,
    all: kv.entries, // alle Fotos als { id: dataUrl } – für das Backup
  };
})();

/** @param {unknown} v @returns {v is string} */
export const isPhoto = (v) => typeof v === 'string' && v.startsWith('data:image/') && v.length < 12_000_000;

/** @type {Map<string, Promise<void>>} laufende Foto-Speicherungen je Eintrag */
const photoWrites = new Map();

// Scan-Foto zu einem Eintrag – ein vorhandenes Foto bleibt (sonst ersetzt der zweite Scan
// derselben Karte das Foto des ersten). Je Eintrag nacheinander: Kommen zwei Scans schnell
// hintereinander, sähen sonst beide „noch kein Foto“ und der zweite gewönne.
/** @param {string} id @param {string} photo @returns {Promise<void>} */
export function addPhotoIfMissing(id, photo) {
  const write = (photoWrites.get(id) ?? Promise.resolve()).then(async () => {
    if (!isPhoto(await PhotoDB.get(id).catch(() => null))) await PhotoDB.set(id, photo);
  });
  const queued = write.catch(() => {}).finally(() => {
    if (photoWrites.get(id) === queued) photoWrites.delete(id);
  });
  photoWrites.set(id, queued);
  return write;
}

/* Fotoqualität (längste Seite in Pixeln) – einstellbar in den Einstellungen */
/** @type {Record<string, { side: number, q: number, label: string }>} */
const PHOTO_QUALITY = {
  standard: { side: 720, q: 0.82, label: _t('Standard – 720 px, ca. 80 KB je Foto') },
  high: { side: 1600, q: 0.88, label: _t('Hoch – 1600 px, ca. 400 KB je Foto') },
  max: { side: 3840, q: 0.9, label: _t('4K – bis 3840 px, ca. 2 MB je Foto') },
};
export const PHOTO_QUALITY_KEY = 'ygo.photoQuality';
export const BACKUP_PHOTO_SIDE = 1600; // Fotos in Backups höchstens so groß (sonst werden Dateien riesig)
export const INTERNAL_PHOTO_SIDE = 600; // Android-Sicherung hat max. 25 MB

export function photoQuality() {
  const id = load(PHOTO_QUALITY_KEY, 'high');
  return PHOTO_QUALITY[id] ? { id, ...PHOTO_QUALITY[id] } : { id: 'high', ...PHOTO_QUALITY.high };
}

// Bild (Canvas, Image, ImageBitmap) – optional ein Ausschnitt – als JPEG in der eingestellten Qualität
/** @param {any} source @param {Crop | null} [crop] @param {{ side: number, q: number }} [quality] */
export function encodePhoto(source, crop = null, quality = photoQuality()) {
  const sw = crop?.sw ?? (source.naturalWidth || source.width);
  const sh = crop?.sh ?? (source.naturalHeight || source.height);
  const scale = Math.min(1, quality.side / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  const ctx = ctx2d(c);
  ctx.imageSmoothingQuality = 'high';
  if (crop) ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, c.width, c.height);
  else ctx.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality.q);
}

/* Kartenfoto verschönern (für Sammlung/Ordner):
   1. Karte im Bild finden, Tisch abschneiden und gerade rücken
   2. Zu dunkle oder flaue Fotos automatisch aufhellen (Tonwertkorrektur)
   Klappt etwas nicht, wird das Foto unverändert gespeichert. */
const CARD_ASPECT = 59 / 86;

/** @param {HTMLCanvasElement} canvas */
function autoLevels(canvas) {
  const ctx = ctx2d(canvas, { willReadFrequently: true });
  const { width: w, height: h } = canvas;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(256);
  let n = 0;
  let sum = 0;
  for (let i = 0; i < d.length; i += 16) { // jedes 4. Pixel reicht für die Statistik
    const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    hist[y]++;
    sum += y;
    n++;
  }
  if (!n) return false;
  /** @param {number} share */
  const pick = (share) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= share * n) return v;
    }
    return 255;
  };
  const lo = pick(0.005);
  const hi = Math.max(pick(0.995), lo + 1);
  const mean = sum / n;
  const gain = Math.min(2.4, 255 / Math.max(40, hi - lo));
  const meanAfter = clamp((mean - lo) * gain, 1, 254) / 255;
  // dunkle Bilder zusätzlich in den Mitteltönen anheben
  const gamma = meanAfter < 0.4 ? clamp(Math.log(0.42) / Math.log(meanAfter), 0.5, 1) : 1;
  if (gain < 1.08 && gamma === 1) return false; // schon gut belichtet
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = 255 * (clamp((v - lo) * gain, 0, 255) / 255) ** gamma;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[d[i]];
    d[i + 1] = lut[d[i + 1]];
    d[i + 2] = lut[d[i + 2]];
  }
  ctx.putImageData(img, 0, 0);
  return true;
}

/** @param {any} source @param {Crop | null} [crop] @param {{ side: number, q: number }} [quality] */
export function enhanceCardPhoto(source, crop = null, quality = photoQuality()) {
  try {
    const sw = crop?.sw ?? (source.naturalWidth || source.width);
    const sh = crop?.sh ?? (source.naturalHeight || source.height);
    const scale = Math.min(1, quality.side / Math.max(sw, sh));
    let canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = ctx2d(canvas, { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    if (crop) ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height);
    else ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

    const quad = detectQuad(canvas);
    // Karte füllt das Bild schon fast ganz aus → nichts abzuschneiden (vermeidet Verzerren)
    const area = quad ? Math.abs(quad.reduce((a, [x, y], i) => {
      const [nx, ny] = quad[(i + 1) % 4];
      return a + x * ny - nx * y;
    }, 0)) / 2 : 1;
    if (quad && area < 0.9) {
      /** @param {Point} a @param {Point} b */
      const dist = (a, b) => Math.hypot((a[0] - b[0]) * canvas.width, (a[1] - b[1]) * canvas.height);
      const cardH = Math.round(Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2])));
      const H = clamp(cardH, 200, quality.side);
      canvas = warpQuad(canvas, quad, Math.round(H * CARD_ASPECT), H, 0);
    }
    autoLevels(canvas);
    return canvas.toDataURL('image/jpeg', quality.q);
  } catch {
    return encodePhoto(source, crop, quality);
  }
}

// Foto verkleinern (für Backups); kleinere Fotos bleiben unverändert
/** @param {string} dataUrl @param {number} maxSide @returns {Promise<string>} */
export function shrinkPhoto(dataUrl, maxSide, q = 0.85) {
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
  await Promise.all(keys.filter((k) => !ids.has(String(k))).map((k) => PhotoDB.remove(k)));
}

/* Einstellung in den Einstellungen */
async function renderPhotoQuality() {
  if (!els.photoQuality) return;
  const current = photoQuality().id;
  els.photoQuality.replaceChildren(...Object.entries(PHOTO_QUALITY).map(([id, q]) => el('option', q.label, { value: id })));
  els.photoQuality.value = current;
  const usage = await storageUsage();
  const count = (await PhotoDB.keys()).length;
  els.photoQualityInfo.textContent = _t('Gilt für neue Fotos (Scan, Ordner, Ordnerseite). {0} gespeichert', pl(count, 'Foto', 'Fotos'))
    + (usage != null ? _t(', App belegt ca. {0} MB.', (usage / 1024 / 1024).toFixed(0)) : '.')
    + _t(' In Backups werden Fotos auf höchstens {0} px verkleinert, damit die Dateien handlich bleiben.', BACKUP_PHOTO_SIDE);
}

export function initPhotoQuality() {
  setTimeout(() => cleanupPhotos().catch(() => {}), 15000); // erst nach einem möglichen Wiederherstellen aufräumen
  Events.on('view:shown', ({ view }) => { if (view === 'einstellungen') renderPhotoQuality(); });
  els.photoQuality.addEventListener('change', () => {
    save(PHOTO_QUALITY_KEY, els.photoQuality.value);
    renderPhotoQuality();
    showToast(_t('Fotoqualität: {0}', PHOTO_QUALITY[els.photoQuality.value].label.split(' –')[0]));
  });
  renderPhotoQuality();
}
