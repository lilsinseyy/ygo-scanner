import { _t } from './i18n.js';
import { APK_URL, APP_VERSION, CONFIG, el, els, errorText, IS_NATIVE, newId, RELEASE_API, session } from './core.js';
import {
  collectionName, defaultTarget, getCollection, mergeKey, newEntry, removeFromWishlist,
  saveCollection, WISHLIST,
} from './collection.js';
import { authSummary } from './auth.js';
import { addPhotoIfMissing, isPhoto } from './photos.js';
import { SHOP_TARGET, shopSeriesAdd } from './shopping.js';
import { markNews } from './nav.js';
import { logError } from './errorlog.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { showToast } from './toast.js';

/** @param {string} a @param {string} b  Versionen wie 2.1.0 */
function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

async function checkForUpdate() {
  if (!IS_NATIVE) return; // die Web-Version aktualisiert sich selbst
  try {
    const res = await fetch(RELEASE_API, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout?.(8000),
    });
    if (!res.ok) return;
    const latest = /v(\d+(?:\.\d+)+)/.exec((await res.json()).name ?? '')?.[1];
    if (!latest || compareVersions(latest, APP_VERSION) <= 0) return;
    if (load(CONFIG.storage.updateDismissed, null) === latest) return;
    els.updateText.textContent = _t('Neue Version {0} verfügbar (du hast {1})', latest, APP_VERSION);
    els.updateLink.href = APK_URL;
    els.updateBanner.hidden = false;
    els.updateDismiss.onclick = () => {
      save(CONFIG.storage.updateDismissed, latest);
      els.updateBanner.hidden = true;
    };
  } catch {
    /* offline o. Ä. – beim nächsten Start wieder */
  }
}

let seriesCount = 0;

export function seriesOn() {
  return els.seriesMode.checked;
}

function updateSeriesInfo() {
  els.seriesInfo.hidden = !seriesOn();
  els.seriesCount.textContent = String(seriesCount);
}

// Fügt eine Karte hinzu bzw. erhöht die Anzahl; liefert eine Rückgängig-Funktion
/** @param {import('./core.js').Lookup & { collectionId?: string, auth?: CollectionEntry['auth'] }} prefill */
export function addToCollection(prefill) {
  const data = newEntry({
    id: newId(),
    name: prefill.name,
    code: prefill.code,
    rarity: prefill.rarity,
    language: prefill.language,
    condition: 'NM',
    edition: prefill.edition,
    quantity: 1,
    price: prefill.price,
    priceManual: false,
    priceKind: prefill.priceKind,
    priceUpdated: prefill.price != null ? new Date().toISOString() : null,
    auth: prefill.auth ?? null,
    cardId: prefill.cardId ?? null,
    imageId: prefill.imageId ?? null,
    archetype: prefill.archetype ?? '',
    grading: prefill.grading ?? null,
    collectionId: prefill.collectionId ?? els.seriesTarget.value ?? defaultTarget(),
  });
  let collection = getCollection();
  if (data.collectionId !== WISHLIST) collection = removeFromWishlist(collection, data, 1).list;
  const existing = collection.find((e) => mergeKey(e) === mergeKey(data));
  let undo;
  let total;
  if (existing) {
    existing.quantity = Math.min(999, existing.quantity + 1);
    total = existing.quantity;
    undo = () => {
      const list = getCollection();
      const entry = list.find((e) => e.id === existing.id);
      if (!entry) return;
      if (entry.quantity > 1) entry.quantity -= 1;
      else list.splice(list.indexOf(entry), 1);
      saveCollection(list);
    };
  } else {
    collection.unshift(data);
    total = 1;
    undo = () => saveCollection(getCollection().filter((e) => e.id !== data.id));
  }
  saveCollection(collection);
  Events.emit('card:added', { entry: data, qty: 1 });
  const entryId = existing ? existing.id : data.id;
  if (isPhoto(prefill.photo)) addPhotoIfMissing(entryId, prefill.photo);
  return { undo, total, entryId };
}

export function seriesAdd() {
  if (!session.seriesArmed || !session.lastLookup) return;
  session.seriesArmed = false;
  const toShop = els.seriesTarget.value === SHOP_TARGET;
  const { undo, total } = toShop ? { undo: shopSeriesAdd(session.lastLookup), total: 1 } : addToCollection({ ...session.lastLookup, auth: authSummary() });
  seriesCount += 1;
  updateSeriesInfo();
  if (!toShop) markNews('sammlung');
  navigator.vibrate?.([30, 40, 30]);
  const where = toShop ? _t('Einkaufsliste') : collectionName(els.seriesTarget.value);
  showToast(`✓ ${session.lastLookup.name} → ${where}${total > 1 ? _t(' (jetzt {0}×)', total) : ''}`, {
    undo: () => {
      undo();
      seriesCount = Math.max(0, seriesCount - 1);
      updateSeriesInfo();
    },
  });
}

/** @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Bild laden; bei Fehler null statt Ausnahme
/** @param {string | null | undefined} src @returns {Promise<HTMLImageElement | null>} */
export const loadPicture = (src) => new Promise((resolve) => {
  if (!src) {
    resolve(null);
    return;
  }
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});

// Canvas als PNG teilen: in der App über das Teilen-Menü, im Browser per Web-Share oder Download
/** @param {HTMLCanvasElement} canvas @param {string} name  Dateiname @param {string} title */
export async function shareCanvas(canvas, name, title, dialogTitle = title) {
  try {
    if (IS_NATIVE) {
      const { Filesystem, Share } = window.Capacitor.Plugins;
      const data = canvas.toDataURL('image/png').split(',')[1];
      const file = await Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
      await Share.share({ title, files: [file.uri], dialogTitle });
      return;
    }
    /** @type {Blob | null} */
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Bild konnte nicht erzeugt werden');
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title });
    } else {
      const url = URL.createObjectURL(blob);
      const link = el('a', null, { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch (error) {
    if (!/cancel|abort/i.test(errorText(error))) {
      logError(`Bild teilen: ${name}`, error);
      showToast(_t('Teilen hat nicht geklappt.'));
    }
  }
}

export function initSeries() {
  els.seriesMode.checked = Boolean(load(CONFIG.storage.series, false));
  updateSeriesInfo();
  els.seriesMode.addEventListener('change', () => {
    save(CONFIG.storage.series, seriesOn());
    seriesCount = 0;
    updateSeriesInfo();
  });
}

export function initUpdate() {
  if (!IS_NATIVE && /Android/i.test(navigator.userAgent)) {
    els.appDownload.href = APK_URL;
    els.appDownload.hidden = false;
  }
  checkForUpdate();
}
