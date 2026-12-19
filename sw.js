'use strict';

/* =========================================================
   YGO Scanner – Service Worker
   App-Dateien: Cache zuerst (offline nutzbar)
   Preis-API:   immer live (keine veralteten Preise)
   OCR (CDN):   nach erstem Laden gecacht
   ========================================================= */

const VERSION = 'v2.48.0';            // bei jeder Änderung der App-Dateien erhöhen
const APP_CACHE = `ygo-app-${VERSION}`;
const RUNTIME_CACHE = 'ygo-runtime';

const APP_FILES = [
  './',
  './index.html',
  './fonts/cinzel-latin.woff2',
  './fonts/cinzel-latin-ext.woff2',
  './css/01-grundlagen.css',
  './css/02-scannen.css',
  './css/03-preis-pruefen.css',
  './css/04-sammlung.css',
  './css/05-ordner.css',
  './css/06-decks.css',
  './css/07-tausch-duell-daten.css',
  './css/08-spiel.css',
  './css/09-vitrine-rueckblick.css',
  './css/10-startanimation.css',
  './css/11-karte-in-der-hand.css',
  './js/i18n.js',
  './js/lang-en.js',
  './js/lang-fr.js',
  './js/lang-it.js',
  './js/lang-es.js',
  './js/lang-pt.js',
  './js/core.js',
  './js/decks-data.js',
  './js/files.js',
  './js/goals-data.js',
  './js/openings.js',
  './js/profile.js',
  './js/sales.js',
  './js/sets.js',
  './js/stats.js',
  './js/subviews.js',
  './js/toast.js',
  './js/store.js',
  './js/events.js',
  './js/errorlog.js',
  './js/intro.js',
  './js/icons.js',
  './js/camera.js',
  './js/exposure.js',
  './js/recognition.js',
  './js/photocheck.js',
  './js/cardapi.js',
  './js/card-meta.js',
  './js/artwork.js',
  './js/ocr.js',
  './js/cardtext.js',
  './js/scan.js',
  './js/scanreport.js',
  './js/price.js',
  './js/history.js',
  './js/collection.js',
  './js/collection-list.js',
  './js/collection-dialog.js',
  './js/collection-io.js',
  './js/auth.js',
  './js/ui.js',
  './js/decks.js',
  './js/deck-io.js',
  './js/banlist.js',
  './js/deck-odds.js',
  './js/deckmath.js',
  './js/deckbuilder.js',
  './js/banwatch.js',
  './js/backup.js',
  './js/photos.js',
  './js/cardimages.js',
  './js/cardview.js',
  './js/foil.js',
  './js/grading.js',
  './js/centering.js',
  './js/binder-lid.js',
  './js/fit-text.js',
  './js/entry-thumbs.js',
  './js/binder.js',
  './js/goals.js',
  './js/collector.js',
  './js/values.js',
  './js/bgalarm.js',
  './js/weekly.js',
  './js/trade.js',
  './js/shopping.js',
  './js/spares.js',
  './js/duel.js',
  './js/tournament.js',
  './js/pagescan.js',
  './js/game.js',
  './js/game-view.js',
  './js/game-rules.js',
  './js/quiz.js',
  './js/medals.js',
  './js/ranks.js',
  './js/missions.js',
  './js/rewards.js',
  './js/sleeves.js',
  './js/recap.js',
  './js/showcase.js',
  './js/showcase-case.js',
  './js/showcase-draw.js',
  './js/cloud.js',
  './js/market.js',
  './js/boosters.js',
  './js/qr.js',
  './js/share.js',
  './js/health.js',
  './js/tour.js',
  './js/widget.js',
  './js/sounds.js',
  './js/sync.js',
  './js/merge.js',
  './js/menu.js',
  './js/nav.js',
  './js/main.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
];

// Diese Hosts liefern OCR-Skripte und Sprachdaten – lohnt sich zu cachen
const RUNTIME_HOSTS = ['cdn.jsdelivr.net', 'tessdata.projectnaptha.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('ygo-app-') && key !== APP_CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Preis-API nie cachen
  if (url.hostname === 'db.ygoprodeck.com') return;

  // Bild-Datenbank: sofort aus dem Cache, im Hintergrund aktualisieren (wöchentliche Updates)
  if (url.origin === self.location.origin && url.pathname.includes('/data/')) {
    event.respondWith(staleWhileRevalidate(event, request, RUNTIME_CACHE));
    return;
  }

  // Eigene App-Dateien: Cache zuerst, sonst Netz
  if (url.origin === self.location.origin) {
    event.respondWith(cacheFirst(request, APP_CACHE));
    return;
  }

  // OCR-Bibliothek & Sprachdaten: Cache zuerst, nach erstem Abruf offline verfügbar
  if (RUNTIME_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(request, RUNTIME_CACHE));
  }
});

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request, { ignoreSearch: request.mode === 'navigate' });
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    // Offline und nicht im Cache: bei Seitenaufruf die Startseite liefern
    if (request.mode === 'navigate') {
      const fallback = await caches.match('./index.html');
      if (fallback) return fallback;
    }
    throw err;
  }
}

async function staleWhileRevalidate(event, request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const update = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(update); // Update fertig laden, auch wenn die Seite schon weiter ist
    return cached;
  }
  const fresh = await update;
  return fresh ?? new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } });
}
