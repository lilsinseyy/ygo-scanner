import { _t, LANG, LOCALE } from './i18n.js';

/** @param {string} id */
export const $ = (id) => document.getElementById(id);
/** Alle passenden HTML-Elemente @param {string} selector @param {ParentNode} [root] */
export const $$ = (selector, root = document) => /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(selector));

// Läuft die App als installierte Android-App (Capacitor) statt im Browser?
export const IS_NATIVE = Boolean(window.Capacitor?.isNativePlatform?.());
export const APK_URL = 'https://github.com/lilsinseyy/ygo-scanner/releases/download/android-latest/ygo-scanner.apk';
export const RELEASE_API = 'https://api.github.com/repos/lilsinseyy/ygo-scanner/releases/tags/android-latest';
export const APP_VERSION = '2.48.0'; // immer zusammen mit VERSION in sw.js ändern

// els.scanButton → <… id="scanButton">, beim ersten Zugriff gesucht und gemerkt.
// Wirft, wenn es die id nicht gibt (tests/test_checks.py prüft alle ids vorab).
/** @type {import('../types/elements').Elements} */
export const els = /** @type {any} */ (new Proxy(/** @type {Record<string, HTMLElement>} */ ({}), {
  get(found, id) {
    if (typeof id !== 'string') return undefined;
    found[id] ??= byId(id);
    return found[id];
  },
}));

// Element, dessen id erst beim Aufruf feststeht (sonst els.…); wirft, wenn es fehlt
/** @param {string} id */
export function byId(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Element #${id} fehlt im HTML`);
  return node;
}

/**
 * Nächstes Element ab dem Klick-/Eingabeziel, das zum Selektor passt.
 * @param {Event} event
 * @param {string} selector
 * @returns {HTMLElement | null}
 */
export const targetClosest = (event, selector) => /** @type {Element} */ (event.target).closest(selector);

// Gewählte Datei eines Datei-Felds; leert das Feld, damit dieselbe Datei wieder wählbar ist
/** @param {Event} event */
export function takeFile(event) {
  const input = /** @type {HTMLInputElement} */ (event.target);
  const file = input.files?.[0];
  input.value = '';
  return file;
}

// Pixelgröße eines Bildes (bei Fotos die echte, nicht die angezeigte)
/** @param {Picture} source */
export const pixelSize = (source) => ({
  w: ('naturalWidth' in source && source.naturalWidth) || source.width,
  h: ('naturalHeight' in source && source.naturalHeight) || source.height,
});

// 2D-Zeichenfläche eines Canvas (getContext liefert sonst theoretisch null)
/** @param {HTMLCanvasElement} canvas @param {CanvasRenderingContext2DSettings} [options] */
export function ctx2d(canvas, options) {
  const ctx = canvas.getContext('2d', options);
  if (!ctx) throw new Error('Canvas 2D nicht verfügbar');
  return ctx;
}

export const CONFIG = {
  api: 'https://db.ygoprodeck.com/api/v7',
  // Feste Version: ein Update des CDN-Pakets kann die App nicht unbemerkt verändern
  tesseractUrl: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  fetchTimeout: 10000,
  maxMatches: 20,              // max. angezeigte Treffer
  cardIndexUrl: 'data/card-index.json', // Bild-Datenbank (wird per GitHub Actions gebaut)         // ms – hängende Anfragen abbrechen
  // Englisch + App-Sprache – jede weitere Sprache macht die Erkennung spürbar langsamer
  ocrLanguages: ['eng', { de: 'deu', fr: 'fra', it: 'ita', es: 'spa', pt: 'por' }[LANG]].filter(Boolean),
  cardRatio: 59 / 86,          // Kartenformat Breite/Höhe
  ratioTolerance: 0.05,
  maxImageSize: 1600,          // Uploads werden auf max. 1600 px verkleinert
  maxHistory: 50,
  storage: { history: 'ygo.history', theme: 'ygo.theme', collection: 'ygo.collection', camera: 'ygo.camera', exposure: 'ygo.exposure', series: 'ygo.series', updateDismissed: 'ygo.updateDismissed', decks: 'ygo.decks', banlist: 'ygo.banlist', collections: 'ygo.collections', activeCollection: 'ygo.activeCollection', target: 'ygo.target' },
};

/** @type {Record<string, string>} */
export const LANG_NAMES = { DE: _t('Deutsch'), EN: _t('Englisch'), FR: _t('Französisch'), IT: _t('Italienisch'), ES: _t('Spanisch'), PT: _t('Portugiesisch') };
// Auflage: 1st Edition, Unlimited oder Limited Edition (steht links unter dem Kartenbild)
/** @type {Record<string, string>} */
export const EDITIONS = { first: _t('1. Auflage'), unlimited: _t('Unlimited'), limited: _t('Limited Edition'), unknown: _t('Auflage unbekannt') };
/** Auflage als Zusatzangabe in Listen – „unbekannt“ ist keine Angabe @param {string} edition */
export const editionNote = (edition) => (edition === 'unknown' ? '' : EDITIONS[edition] ?? '');
/** @type {Record<string, string>} */
export const CONDITIONS = { MT: _t('Mint'), NM: _t('Near Mint'), EX: _t('Excellent'), GD: _t('Good'), LP: _t('Light Played'), PL: _t('Played'), PO: _t('Poor') };

// YGOPRODeck unterstützt diese Sprachen; EN ist Standard, ES wird nicht unterstützt.
/** @type {Record<string, string>} */
export const API_LANG = { DE: 'de', FR: 'fr', IT: 'it', PT: 'pt' };

// Sprachkürzel im Set-Code (z. B. LOB-DE001, alt: LOB-G001) → Auswahlwert
/** @type {Record<string, string>} */
export const CODE_LANG = {
  DE: 'DE', G: 'DE', EN: 'EN', E: 'EN', '': 'EN',
  FR: 'FR', F: 'FR', IT: 'IT', I: 'IT', SP: 'ES', S: 'ES', PT: 'PT', P: 'PT',
};

// Alle freischaltbaren Belohnungen, nach Gruppen. Die Liste liegt hier, weil sich
// mehrere Module schon beim Laden eintragen (rewards.js, sleeves.js, showcase.js).
/** @type {UnlockGroup[]} */
export const UNLOCK_GROUPS = [];

/**
 * @typedef {object} Lookup  letzte erfolgreiche Preisabfrage
 * @property {string} name
 * @property {string} code
 * @property {string} rarity
 * @property {string} language
 * @property {number | null} price
 * @property {PriceKind} priceKind
 * @property {string} edition
 * @property {number | null} cardId
 * @property {number | null} [imageId]  alternatives Artwork laut Bilderkennung
 * @property {string} archetype
 * @property {string | null} photo
 * @property {ReturnType<typeof import('./collection.js').sanitizeGrading>} grading
 *
 * @typedef {object} ScanHints  Zusatzinfos vom letzten Scan für die unscharfe Suche
 * @property {import('./recognition.js').CardGuess['partial']} partial
 * @property {string} extraText
 * @property {{ id: number, imageId?: number, name: string }[]} imageCandidates
 * @property {string | null} edition
 * @property {string | null} [photo]
 */

// Zustand der laufenden Sitzung, den mehrere Module lesen und ändern
export const session = {
  /** @type {ScanHints | null} */
  scanHints: null,
  lastCaptureInfo: '', // z. B. "Foto 1400×2040" – hilft bei der Fehlersuche
  busy: false,
  /** @type {import('./cardtext.js').SetCode | null} */
  lastSetCode: null,
  /** @type {Lookup | null} Vorlage für "Zur Sammlung" */
  lastLookup: null,
  /** @type {ReturnType<typeof import('./photocheck.js').evaluate> | null} Ergebnis der letzten Fotoanalyse */
  lastPhoto: null,
  /** @type {string | null} Vorschaubild des letzten Scans (für den Sammelordner) */
  lastScanPhoto: null,
  /** @type {Lookup['grading']} Grading-Ergebnis, das beim nächsten Hinzufügen mitgespeichert wird */
  pendingGrading: null,
  /** @type {string | null} letzter Scan in voller Auflösung (für den Grading-Check, nur im Speicher) */
  lastScanFull: null,
  /** @type {ApiCard | null} zuletzt angezeigte Karte (vollständige Daten, für Decks) */
  lastCard: null,
  seriesArmed: false, // der laufende Serien-Scan darf automatisch hinzufügen
  activeCollection: 'main', // angezeigte Sammlung (beim Start aus dem Speicher geladen)
};

export const localDay = (date = new Date()) => date.toLocaleDateString('sv');
/** @param {number} days */
export const daysAgo = (days) => localDay(new Date(Date.now() - days * 86_400_000));
export function weekKey(date = new Date()) {
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDay(monday);
}

// „3 Karten“ – Schlüssel mit §1/§n, weil z. B. „Booster“ im Englischen eine Mehrzahl braucht
/** @param {number} n @param {string} one @param {string} many */
export const pl = (n, one, many) => `${n} ${_t(n === 1 ? `${one}§1` : `${many}§n`)}`;

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string | number | null} [text]
 * @param {Record<string, string | number>} [attrs]
 */
export function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
  return node;
}

/** @param {HTMLElement} target @param {(string | Node | null | undefined | false)[]} lines */
export function setLines(target, lines) {
  target.replaceChildren();
  lines.forEach((line) => {
    if (!line) return;
    if (target.childNodes.length) target.append(el('br'));
    target.append(line);
  });
}

/**
 * Meldung im Bereich unter dem Scanner. Vor der ersten Meldung ist er ausgeblendet (sonst stünde dort
 * ein leeres Ergebnis); Ring und Überschrift „Analyseergebnis“ erst nach einem Scan (scanned).
 * @param {string} title @param {(string | Node | null | undefined | false)[]} lines
 */
export function setStatus(title, ...lines) {
  els.resultSection.hidden = false;
  els.statusText.textContent = title;
  setLines(els.details, lines);
}

// ab jetzt zeigt der Bereich ein Scan-Ergebnis (mit Ring und Überschrift), nicht nur Kamera-Meldungen
export function markScanned() {
  els.resultSection.classList.add('scanned');
}

/** @param {string} src */
export function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Skript konnte nicht geladen werden: ${src}`));
    document.head.append(script);
  });
}

/**
 * Lädt etwas nur einmal und merkt sich das Ergebnis; nach einem Fehler wird beim nächsten Aufruf neu geladen
 * @template T
 * @param {() => Promise<T>} create
 * @returns {() => Promise<T>}
 */
export function loadOnce(create) {
  /** @type {Promise<T> | null} */
  let promise = null;
  return () => {
    promise ??= create().catch((err) => {
      promise = null;
      throw err;
    });
    return promise;
  };
}

// Lesbarer Text zu einem abgefangenen Fehler (catch liefert nicht immer ein Error-Objekt)
/** @param {unknown} err */
export const errorText = (err) => (err instanceof Error ? err.message : String(err));

/** @param {number} ms @returns {Promise<void>} */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Liste aus gespeicherten/fremden Daten: alles, was kein Array ist, wird zur leeren Liste
/** @param {unknown} value @returns {any[]} */
export const asArray = (value) => (Array.isArray(value) ? value : []);

// Für .filter(present): wirft null/undefined raus, und TypeScript weiß das danach auch
/** @template T @param {T} value @returns {value is NonNullable<T>} */
export const present = (value) => value != null;

/** @param {number} value @param {number} min @param {number} max */
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const euro = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'EUR' });

// Preis mit Hinweis, wie sicher er ist: „≈ 12,00 €“ hochgerechnet, „ab 0,02 €“ nur Untergrenze
/** @param {number} price @param {PriceKind | undefined} [kind] */
export function priceText(price, kind = '') {
  const text = euro.format(price);
  if (kind === 'estimate') return `≈ ${text}`;
  return kind === 'min' ? _t('ab {0}', text) : text;
}

export function newId() {
  return window.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** @param {unknown} value */
export function toPrice(value) {
  const num = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

// Capacitor-Plugin der Android-App (null im Browser)
/** @param {string} name */
export function nativePlugin(name) {
  const cap = window.Capacitor;
  return cap?.Plugins?.[name] ?? (typeof cap?.registerPlugin === 'function' ? cap.registerPlugin(name) : null);
}

/** @param {number} owned @param {number} total */
export function progressBar(owned, total) {
  const pct = total ? Math.min(100, Math.round((100 * owned) / total)) : 0;
  const bar = el('div', null, { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(owned) });
  const fill = el('span');
  fill.style.width = `${pct}%`;
  bar.append(fill);
  if (pct === 100) bar.classList.add('complete');
  return bar;
}

/**
 * @template T
 * @param {T[]} list
 * @returns {T[]}
 */
export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
