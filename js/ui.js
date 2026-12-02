'use strict';

/* =========================================================
   YGO Scanner – js/ui.js
   Update-Hinweis, Hinweise unten, Serien-Scan
   Alle Dateien teilen sich einen gemeinsamen Bereich und werden
   in fester Reihenfolge geladen (siehe index.html).
   ========================================================= */

/* ---------- Update-Hinweis (nur Android-App) ---------- */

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
    if (load(CONFIG.storage.updateDismissed, null) === latest) return; // für diese Version weggeklickt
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

/* ---------- Hinweis unten mit "Rückgängig" ---------- */

let toastTimer = null;

function showToast(text, undo = null) {
  els.toastText.textContent = text;
  els.toastUndo.hidden = !undo;
  els.toastUndo.onclick = () => {
    undo?.();
    els.toast.hidden = true;
  };
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 6000);
}

/* ---------- Serien-Scan ---------- */

let seriesArmed = false; // der laufende Scan darf automatisch hinzufügen
let seriesCount = 0;

function seriesOn() {
  return els.seriesMode.checked;
}

function updateSeriesInfo() {
  els.seriesInfo.hidden = !seriesOn();
  els.seriesCount.textContent = seriesCount;
}

// Fügt eine Karte hinzu bzw. erhöht die Anzahl; liefert eine Rückgängig-Funktion
function addToCollection(prefill) {
  const data = sanitizeEntry({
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
    priceUpdated: prefill.price != null ? new Date().toISOString() : null,
    auth: prefill.auth ?? null,
    cardId: prefill.cardId ?? null,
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
  if (isPhoto(prefill.photo)) PhotoDB.set(entryId, prefill.photo);
  return { undo, total, entryId };
}

function seriesAdd() {
  if (!seriesArmed || !lastLookup) return;
  seriesArmed = false;
  const { undo, total } = addToCollection({ ...lastLookup, auth: authSummary() });
  seriesCount += 1;
  updateSeriesInfo();
  markNews('sammlung');
  navigator.vibrate?.([30, 40, 30]);
  showToast(`✓ ${lastLookup.name} → ${collectionName(els.seriesTarget.value)}${total > 1 ? _t(' (jetzt {0}×)', total) : ''}`, () => {
    undo();
    seriesCount = Math.max(0, seriesCount - 1);
    updateSeriesInfo();
  });
}
