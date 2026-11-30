'use strict';

/* =========================================================
   YGO Scanner – app.js
   Kamera/Upload → Bildanalyse → Texterkennung (OCR) →
   Preisabfrage (YGOPRODeck) → Historie
   ========================================================= */

const $ = (id) => document.getElementById(id);

// Läuft die App als installierte Android-App (Capacitor) statt im Browser?
const IS_NATIVE = Boolean(window.Capacitor?.isNativePlatform?.());
const APK_URL = 'https://github.com/lilsinseyy/ygo-scanner/releases/download/android-latest/ygo-scanner.apk';
const RELEASE_API = 'https://api.github.com/repos/lilsinseyy/ygo-scanner/releases/tags/android-latest';
const APP_VERSION = '1.19.0'; // immer zusammen mit VERSION in sw.js ändern

const els = {
  camera: $('camera'),
  cameraWrap: $('cameraWrap'),
  scanFrame: $('scanFrame'),
  torchButton: $('torchButton'),
  cameraSelect: $('cameraSelect'),
  exposureBox: $('exposureBox'),
  exposureSlider: $('exposureSlider'),
  exposureValue: $('exposureValue'),
  exposureAuto: $('exposureAuto'),
  canvas: $('canvas'),
  startCamera: $('startCamera'),
  scanButton: $('scanButton'),
  imageInput: $('imageInput'),
  scoreCircle: $('scoreCircle'),
  statusText: $('statusText'),
  details: $('details'),
  priceForm: $('priceForm'),
  cardName: $('cardName'),
  language: $('language'),
  priceButton: $('priceButton'),
  priceResult: $('priceResult'),
  history: $('history'),
  clearHistory: $('clearHistory'),
  themeButton: $('themeButton'),
  securityStatus: $('securityStatus'),
  appDownload: $('appDownload'),
  resultLinks: $('resultLinks'),
  addToDeck: $('addToDeck'),
  collectionSelect: $('collectionSelect'),
  collectionMenu: $('collectionMenu'),
  collectionMenuBox: $('collectionMenuBox'),
  collNew: $('collNew'),
  collRename: $('collRename'),
  collDelete: $('collDelete'),
  statValueLabel: $('statValueLabel'),
  filterMark: $('filterMark'),
  shareList: $('shareList'),
  fCollection: $('fCollection'),
  fMark: $('fMark'),
  seriesTarget: $('seriesTarget'),
  missingToWishlist: $('missingToWishlist'),
  collDialog: $('collDialog'),
  collForm: $('collForm'),
  collDialogTitle: $('collDialogTitle'),
  collName: $('collName'),
  collError: $('collError'),
  collCancel: $('collCancel'),
  moveDialog: $('moveDialog'),
  moveForm: $('moveForm'),
  moveCard: $('moveCard'),
  moveTarget: $('moveTarget'),
  moveQty: $('moveQty'),
  moveCancel: $('moveCancel'),
  viewDecks: $('viewDecks'),
  viewBanlist: $('viewBanlist'),
  deckListView: $('deckListView'),
  newDeck: $('newDeck'),
  importYdk: $('importYdk'),
  deckList: $('deckList'),
  deckListStatus: $('deckListStatus'),
  deckEditor: $('deckEditor'),
  deckBack: $('deckBack'),
  deckName: $('deckName'),
  deckStats: $('deckStats'),
  deckWarnings: $('deckWarnings'),
  deckSearchForm: $('deckSearchForm'),
  deckSearch: $('deckSearch'),
  deckSearchResults: $('deckSearchResults'),
  deckMain: $('deckMain'),
  deckExtra: $('deckExtra'),
  deckSide: $('deckSide'),
  countMain: $('countMain'),
  countExtra: $('countExtra'),
  countSide: $('countSide'),
  deckMissing: $('deckMissing'),
  exportYdk: $('exportYdk'),
  deleteDeck: $('deleteDeck'),
  banlistView: $('banlistView'),
  banlistInfo: $('banlistInfo'),
  banlistSearch: $('banlistSearch'),
  banlistGroups: $('banlistGroups'),
  deckPickDialog: $('deckPickDialog'),
  deckPickCard: $('deckPickCard'),
  deckPickList: $('deckPickList'),
  deckPickNew: $('deckPickNew'),
  deckPickCancel: $('deckPickCancel'),
  updateBanner: $('updateBanner'),
  updateText: $('updateText'),
  updateLink: $('updateLink'),
  updateDismiss: $('updateDismiss'),
  seriesMode: $('seriesMode'),
  seriesInfo: $('seriesInfo'),
  seriesCount: $('seriesCount'),
  toast: $('toast'),
  toastText: $('toastText'),
  toastUndo: $('toastUndo'),
  // Sammlung
  addFromPrice: $('addFromPrice'),
  addManual: $('addManual'),
  statCards: $('statCards'),
  statUnique: $('statUnique'),
  statValue: $('statValue'),
  collectionSearch: $('collectionSearch'),
  filterLanguage: $('filterLanguage'),
  sortCollection: $('sortCollection'),
  collectionList: $('collectionList'),
  updatePrices: $('updatePrices'),
  exportCsv: $('exportCsv'),
  exportBackup: $('exportBackup'),
  importBackup: $('importBackup'),
  collectionStatus: $('collectionStatus'),
  // Echtheits-Check
  authReference: $('authReference'),
  authList: $('authList'),
  authResult: $('authResult'),
  authReset: $('authReset'),
  // Dialog
  cardDialog: $('cardDialog'),
  cardForm: $('cardForm'),
  dialogTitle: $('dialogTitle'),
  fName: $('fName'),
  fCode: $('fCode'),
  fRarity: $('fRarity'),
  fLanguage: $('fLanguage'),
  fCondition: $('fCondition'),
  fQuantity: $('fQuantity'),
  fPrice: $('fPrice'),
  fEdition: $('fEdition'),
  filterEdition: $('filterEdition'),
  fNote: $('fNote'),
  formError: $('formError'),
  cancelDialog: $('cancelDialog'),
};

const CONFIG = {
  api: 'https://db.ygoprodeck.com/api/v7',
  // Feste Version: ein Update des CDN-Pakets kann die App nicht unbemerkt verändern
  tesseractUrl: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  fetchTimeout: 10000,
  maxMatches: 20,              // max. angezeigte Treffer
  cardIndexUrl: 'data/card-index.json', // Bild-Datenbank (wird per GitHub Actions gebaut)         // ms – hängende Anfragen abbrechen
  ocrLanguages: ['eng', 'deu'],  // jede weitere Sprache macht die Erkennung spürbar langsamer
  cardRatio: 59 / 86,          // Kartenformat Breite/Höhe
  ratioTolerance: 0.05,
  maxImageSize: 1600,          // Uploads werden auf max. 1600 px verkleinert
  maxHistory: 50,
  storage: { history: 'ygo.history', theme: 'ygo.theme', collection: 'ygo.collection', camera: 'ygo.camera', exposure: 'ygo.exposure', series: 'ygo.series', updateDismissed: 'ygo.updateDismissed', decks: 'ygo.decks', banlist: 'ygo.banlist', collections: 'ygo.collections', activeCollection: 'ygo.activeCollection', target: 'ygo.target' },
};

const LANG_NAMES = { DE: 'Deutsch', EN: 'Englisch', FR: 'Französisch', IT: 'Italienisch', ES: 'Spanisch', PT: 'Portugiesisch' };
// Auflage: 1st Edition, Unlimited oder Limited Edition (steht links unter dem Kartenbild)
const EDITIONS = { first: '1. Auflage', unlimited: 'Unlimited', limited: 'Limited Edition' };
const CONDITIONS = { MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' };

// YGOPRODeck unterstützt diese Sprachen; EN ist Standard, ES wird nicht unterstützt.
const API_LANG = { DE: 'de', FR: 'fr', IT: 'it', PT: 'pt' };

// Sprachkürzel im Set-Code (z. B. LOB-DE001, alt: LOB-G001) → Auswahlwert
const CODE_LANG = {
  DE: 'DE', G: 'DE', EN: 'EN', E: 'EN', '': 'EN',
  FR: 'FR', F: 'FR', IT: 'IT', I: 'IT', SP: 'ES', S: 'ES', PT: 'PT', P: 'PT',
};

let stream = null;
let torchOn = false;
let scanHints = null;      // Zusatzinfos vom letzten Scan für die unscharfe Suche
let lastCaptureInfo = '';  // z. B. "Foto 1400×2040" – hilft bei der Fehlersuche
let busy = false;
let lastSetCode = null;
let lastLookup = null;     // letzte erfolgreiche Preisabfrage – Vorlage für "Zur Sammlung"
let lastResults = null;    // alle Treffer der letzten Suche { cards, query, lang, code }
let lastPhoto = null;      // Ergebnis der letzten Fotoanalyse
let refCard = null;        // gewählte Karte als Vergleich für den Echtheits-Check
let authAnswers = {};      // Antworten der Checkliste { checkId: 'ok' | 'unsure' | 'bad' }
let dialogAuth = null;     // Check-Ergebnis, das mit dem Dialog gespeichert wird
let dialogCardId = null;   // Datenbank-ID der Karte im Dialog
let lastCard = null;       // zuletzt angezeigte Karte (vollständige Daten, für Decks)
let editingId = null;      // ID des Eintrags, der im Dialog bearbeitet wird
let dialogApiPrice = null; // vorbefüllter API-Preis, um manuelle Änderungen zu erkennen

/* ---------- Hilfsfunktionen ---------- */

function load(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Speicher voll oder gesperrt – App läuft trotzdem weiter */
  }
}

function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
}

function setLines(target, lines) {
  target.replaceChildren();
  lines.filter(Boolean).forEach((line, i) => {
    if (i > 0) target.append(el('br'));
    target.append(typeof line === 'string' ? document.createTextNode(line) : line);
  });
}

function setStatus(title, ...lines) {
  els.statusText.textContent = title;
  setLines(els.details, lines);
}

function setBusy(state) {
  busy = state;
  els.scanButton.disabled = state || !stream;
  els.priceButton.disabled = state;
  els.imageInput.disabled = state;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Script konnte nicht geladen werden: ${src}`));
    document.head.append(script);
  });
}

/* ---------- Kamera ---------- */

/* Kamera-Auswahl: Handys mit mehreren Rückkameras (z. B. Samsung Ultra) geben dem Browser
   oft zuerst eine Kamera ohne Blitz. Die App sucht dann einmalig die Rückkamera mit Licht
   und merkt sie sich. Über die Auswahl im Kamerabild lässt sich jede Kamera wählen. */

const CAMERA_SIZE = { width: { ideal: 1920 }, height: { ideal: 1080 } };

function openCamera(deviceId) {
  const video = deviceId
    ? { deviceId: { exact: deviceId }, ...CAMERA_SIZE }
    : { facingMode: { ideal: 'environment' }, ...CAMERA_SIZE };
  return navigator.mediaDevices.getUserMedia({ video, audio: false });
}

const streamDeviceId = (s) => s?.getVideoTracks()[0]?.getSettings?.().deviceId ?? null;
const streamHasTorch = (s) => Boolean(s?.getVideoTracks()[0]?.getCapabilities?.().torch);
const stopStream = (s) => s?.getTracks().forEach((t) => t.stop());

// Manche Kameras melden den Blitz erst kurz nach dem Start
async function waitForTorch(s) {
  for (const ms of [0, 300, 700]) {
    await sleep(ms);
    if (streamHasTorch(s)) return true;
  }
  return false;
}

async function backCameras() {
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const back = cams.filter((d) => /back|rear|rück|environment|facing back/i.test(d.label));
  return back.length ? back : cams;
}

// Probiert die anderen Rückkameras durch und liefert die erste mit Licht (oder null)
async function findTorchCamera(skipId) {
  for (const cam of await backCameras()) {
    if (cam.deviceId === skipId) continue;
    let candidate = null;
    try {
      candidate = await openCamera(cam.deviceId);
      if (await waitForTorch(candidate)) return candidate;
    } catch {
      /* Kamera nicht nutzbar – nächste probieren */
    }
    stopStream(candidate);
  }
  return null;
}

async function fillCameraSelect() {
  const cams = await backCameras().catch(() => []);
  els.cameraSelect.replaceChildren();
  cams.forEach((cam, i) => {
    const option = el('option', `Kamera ${i + 1}`, { value: cam.deviceId });
    els.cameraSelect.append(option);
  });
  els.cameraSelect.value = streamDeviceId(stream) ?? '';
  els.cameraSelect.hidden = cams.length < 2;
}

function attachStream(newStream) {
  stream = newStream;
  els.camera.srcObject = stream;
  els.cameraWrap.classList.add('active');
  els.startCamera.textContent = 'Kamera stoppen';
  els.scanButton.disabled = busy;
}

async function toggleCamera() {
  if (stream) {
    stopCamera();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus('Kamera nicht verfügbar',
      'Dein Browser unterstützt keinen Kamerazugriff oder die Seite läuft nicht über HTTPS.');
    return;
  }

  els.startCamera.disabled = true;
  warmUp();
  try {
    const saved = load(CONFIG.storage.camera, null);
    let current;
    try {
      current = await openCamera(saved);
    } catch {
      current = await openCamera(null); // gespeicherte Kamera gibt es nicht mehr
    }

    // Noch keine Kamera gespeichert und kein Licht → einmalig die passende suchen
    if (!saved && !(await waitForTorch(current))) {
      setStatus('Kamera wird eingerichtet…', 'Suche die Rückkamera mit Licht (nur beim ersten Mal).');
      const originalId = streamDeviceId(current);
      stopStream(current);
      const withTorch = await findTorchCamera(originalId);
      current = withTorch ?? await openCamera(originalId).catch(() => openCamera(null));
    }
    save(CONFIG.storage.camera, streamDeviceId(current));

    attachStream(current);
    await fillCameraSelect();
    setStatus('Kamera aktiv', 'Halte die Karte flach und gut beleuchtet ins Bild.');
  } catch (err) {
    const msg = err.name === 'NotAllowedError'
      ? 'Zugriff verweigert. Erlaube die Kamera in den Browser-Einstellungen.'
      : err.name === 'NotFoundError'
        ? 'Keine Kamera gefunden.'
        : 'Kamera konnte nicht gestartet werden.';
    setStatus('Kamerafehler', msg);
  } finally {
    els.startCamera.disabled = false;
  }
}

// Manuelle Auswahl im Kamerabild
async function switchCamera() {
  const deviceId = els.cameraSelect.value;
  if (!deviceId || deviceId === streamDeviceId(stream)) return;
  stopStream(stream);
  torchOn = false;
  try {
    attachStream(await openCamera(deviceId));
    save(CONFIG.storage.camera, deviceId);
    setStatus('Kamera gewechselt', streamHasTorch(stream) ? 'Diese Kamera hat Licht.' : 'Prüfe, ob „Licht an“ erscheint.');
  } catch {
    stopCamera();
    setStatus('Kamerafehler', 'Diese Kamera ließ sich nicht starten. Wähle eine andere.');
  }
}

function stopCamera() {
  stream?.getTracks().forEach((track) => track.stop()); // schaltet auch das Licht aus
  stream = null;
  els.camera.srcObject = null;
  els.cameraWrap.classList.remove('active');
  els.cameraSelect.hidden = true;
  els.exposureBox.hidden = true;
  torchOn = false;
  els.torchButton.hidden = true;
  updateTorchButton();
  els.startCamera.textContent = 'Kamera starten';
  els.scanButton.disabled = true;
}

/* Taschenlampe – nur wo der Browser sie anbietet (Chrome auf Android, nicht iPhone) */

function videoTrack() {
  return stream?.getVideoTracks()[0] ?? null;
}

function hasTorch() {
  return Boolean(videoTrack()?.getCapabilities?.().torch);
}

// Manche Handys melden den Blitz erst kurz nach dem Kamerastart → mehrmals nachsehen
/* Belichtung: dunkler stellen gegen Spiegelungen (Chrome auf Android, wenn die Kamera es anbietet) */

let exposureTimer = null;

// Reicht die Belichtungskorrektur der Kamera nicht, geht es mit manueller Belichtungszeit
// noch bis zu EXTRA_STOPS Stufen dunkler (jede Stufe = halbe Belichtungszeit).
const EXTRA_STOPS = 4;
let exposureState = null; // { ec: {min,max}|null, manual: {min,max,base,iso}|null }

function readExposureCaps() {
  const track = videoTrack();
  const caps = track?.getCapabilities?.() ?? {};
  const settings = track?.getSettings?.() ?? {};
  const range = caps.exposureCompensation;
  const ec = range && Number.isFinite(range.min) && Number.isFinite(range.max) && range.max > range.min ? range : null;

  let manual = null;
  const time = caps.exposureTime;
  if (caps.exposureMode?.includes?.('manual') && time && Number.isFinite(time.min) && Number.isFinite(time.max)) {
    // Aktuelle automatische Belichtungszeit als Ausgangspunkt (Einheit: 100 µs), sonst 1/60 s
    const base = clamp(Number.isFinite(settings.exposureTime) ? settings.exposureTime : 166.7, time.min, time.max);
    manual = { min: time.min, max: time.max, base, iso: Number.isFinite(settings.iso) ? settings.iso : null };
  }
  return ec || manual ? { ec, manual } : null;
}

// Untergrenze des normalen Bereichs (darunter beginnt "extra dunkel")
const ecMin = () => exposureState?.ec?.min ?? 0;

function formatExposure(value) {
  const v = Math.round(value * 10) / 10;
  if (v === 0) return '0 (Auto)';
  const text = `${v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString('de-DE')}`;
  return value < ecMin() - 0.01 ? `${text} extra` : text;
}

async function applyExposure(value) {
  const track = videoTrack();
  if (!track || !exposureState) return;
  try {
    if (value >= ecMin() - 0.01 || !exposureState.manual) {
      const constraint = { exposureMode: 'continuous' };
      if (exposureState.ec) constraint.exposureCompensation = clamp(value, exposureState.ec.min, exposureState.ec.max);
      await track.applyConstraints({ advanced: [constraint] });
    } else {
      // Manuell: Ausgangszeit um (Korrektur-Untergrenze + Zusatzstufen) halbieren
      const stops = -value; // gesamt dunkler als Auto, in Stufen
      const { min, max, base, iso } = exposureState.manual;
      const constraint = { exposureMode: 'manual', exposureTime: clamp(base / 2 ** stops, min, max) };
      if (iso != null) constraint.iso = iso; // ISO festhalten, sonst hellt die Kamera wieder auf
      await track.applyConstraints({ advanced: [constraint] });
    }
  } catch {
    setStatus('Belichtung', 'Die Kamera hat die Einstellung gerade abgelehnt.');
  }
}

async function setupExposure() {
  exposureState = readExposureCaps();
  els.exposureBox.hidden = !exposureState;
  if (!exposureState) return;
  const min = ecMin() - (exposureState.manual ? EXTRA_STOPS : 0);
  const max = exposureState.ec?.max ?? 0;
  els.exposureSlider.min = min;
  els.exposureSlider.max = max;
  els.exposureSlider.step = exposureState.ec?.step || 0.1;
  // Gespeicherten Wert wiederherstellen (pro Kamera)
  const saved = load(CONFIG.storage.exposure, {})[streamDeviceId(stream)] ?? 0;
  const value = clamp(saved, min, max);
  els.exposureSlider.value = value;
  els.exposureValue.textContent = formatExposure(value);
  if (value !== 0) await applyExposure(value);
}

function onExposureInput() {
  let value = Number(els.exposureSlider.value);
  if (Math.abs(value) < Number(els.exposureSlider.step) / 2) value = 0; // Raster-Rundung: exakt Auto
  els.exposureValue.textContent = formatExposure(value);
  clearTimeout(exposureTimer);
  exposureTimer = setTimeout(() => {
    applyExposure(value);
    const all = load(CONFIG.storage.exposure, {});
    all[streamDeviceId(stream)] = value;
    save(CONFIG.storage.exposure, all);
  }, 120); // nicht bei jeder Bewegung neu setzen
}

function resetExposure() {
  els.exposureSlider.value = 0;
  onExposureInput();
}

const exposureChanged = () => !els.exposureBox.hidden && Math.abs(Number(els.exposureSlider.value)) >= 0.05;

// Mittlere Helligkeit eines Bildausschnitts (für den Vergleich Foto ↔ Video)
function meanLuma(source, crop) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, 48, 48);
  const { data } = ctx.getImageData(0, 0, 48, 48);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return sum / (48 * 48);
}

function setupTorch() {
  setupExposure();
  torchOn = false;
  updateTorchButton();
  els.torchButton.hidden = !hasTorch();
  [500, 1500, 3000].forEach((ms) => setTimeout(() => {
    if (stream && hasTorch()) els.torchButton.hidden = false;
  }, ms));
}

function updateTorchButton() {
  els.torchButton.textContent = torchOn ? 'Licht aus' : 'Licht an';
  els.torchButton.setAttribute('aria-pressed', String(torchOn));
}

async function toggleTorch() {
  const track = videoTrack();
  if (!track) return;
  try {
    await track.applyConstraints({ advanced: [{ torch: !torchOn }] });
    torchOn = !torchOn;
    updateTorchButton();
  } catch {
    // Knopf nicht verstecken – oft klappt es beim nächsten Versuch
    setStatus('Licht nicht verfügbar', 'Das Licht ließ sich gerade nicht schalten. Versuche es nochmal oder starte die Kamera neu.');
  }
}

/* Aufnahme: nur den Bereich im Scan-Rahmen ausschneiden */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function frameCropRect(video) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const vr = video.getBoundingClientRect();
  const fr = els.scanFrame.getBoundingClientRect();
  if (!vr.width || !vr.height || !fr.width || !fr.height) return { sx: 0, sy: 0, sw: vw, sh: vh };

  // Video wird per object-fit: cover skaliert und mittig beschnitten → zurückrechnen
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const offsetX = (vr.width - vw * scale) / 2;
  const offsetY = (vr.height - vh * scale) / 2;

  const pad = 0.03; // etwas Rand, falls die Karte nicht ganz exakt im Rahmen liegt
  const fx = fr.left - vr.left - fr.width * pad;
  const fy = fr.top - vr.top - fr.height * pad;
  const fw = fr.width * (1 + 2 * pad);
  const fh = fr.height * (1 + 2 * pad);

  const sx = clamp((fx - offsetX) / scale, 0, vw - 1);
  const sy = clamp((fy - offsetY) / scale, 0, vh - 1);
  return {
    sx,
    sy,
    sw: clamp(fw / scale, 1, vw - sx),
    sh: clamp(fh / scale, 1, vh - sy),
  };
}

// Liefert den Bildausschnitt des Rahmens; nutzt ein echtes Foto (volle Kamera-Auflösung),
// wenn der Browser das kann (Chrome auf Android), sonst ein Standbild aus dem Video.
async function captureCard() {
  const video = els.camera;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const rect = frameCropRect(video);
  const norm = { x: rect.sx / vw, y: rect.sy / vh, w: rect.sw / vw, h: rect.sh / vh };

  // Rückmeldung: kurzes Vibrieren + Aufblitzen des Rahmens
  navigator.vibrate?.(40);
  els.cameraWrap.classList.remove('flash');
  void els.cameraWrap.offsetWidth; // Animation neu starten
  els.cameraWrap.classList.add('flash');

  let source = video;
  let crop = rect;
  let mode = 'Video';

  const photo = await takeFullPhoto();
  if (photo) {
    const mapped = mapToPhoto(norm, vw, vh, photo.width, photo.height);
    // Manche Handys ignorieren beim Foto die eingestellte Belichtung → dann ist das Foto
    // deutlich heller als die Vorschau, und das (dunklere) Videobild ist die bessere Wahl
    const ignoresExposure = mapped && exposureChanged()
      && meanLuma(photo, mapped) > meanLuma(video, rect) * 1.15 + 5;
    // Nur verwenden, wenn das Foto wirklich mehr Pixel hat und das Format passt
    if (mapped && mapped.sw > rect.sw * 1.2 && !ignoresExposure) {
      source = photo;
      crop = mapped;
      mode = 'Foto';
    }
  }

  // Auf max. 2000 px Höhe begrenzen (reicht für kleine Schrift, schont den Speicher)
  const scale = Math.min(1, 2000 / crop.sh);
  const canvas = els.canvas;
  canvas.width = Math.round(crop.sw * scale);
  canvas.height = Math.round(crop.sh * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height);
  photo?.close?.();

  lastCaptureInfo = `${mode} ${canvas.width}×${canvas.height}`;
  return canvas;
}

async function takeFullPhoto() {
  const track = videoTrack();
  if (!track || !('ImageCapture' in window)) return null;
  try {
    const capture = new ImageCapture(track);
    // Automatischen Blitz beim Foto verhindern – er spiegelt auf Foil-Karten extrem
    const photoCaps = await capture.getPhotoCapabilities?.().catch(() => null);
    const settings = photoCaps?.fillLightMode?.includes('off') ? { fillLightMode: 'off' } : undefined;
    const blob = await capture.takePhoto(settings);
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    // Manche Geräte schalten beim Foto das Licht aus → wieder einschalten
    if (torchOn) track.applyConstraints({ advanced: [{ torch: true }] }).catch(() => {});
    return bitmap;
  } catch (err) {
    console.warn('Foto nicht möglich, nutze Video-Standbild', err);
    return null;
  }
}

// Rechnet den Rahmen (relativ zum Videobild) auf das Foto um.
// Annahme: das Video ist ein mittiger Ausschnitt des Fotos (typisch bei Handykameras).
function mapToPhoto(norm, vw, vh, pw, ph) {
  const videoAspect = vw / vh;
  const photoAspect = pw / ph;
  if ((videoAspect > 1) !== (photoAspect > 1)) return null; // Hoch-/Querformat passt nicht
  let cw = pw;
  let ch = ph;
  if (photoAspect > videoAspect) cw = ph * videoAspect;
  else ch = pw / videoAspect;
  const cx = (pw - cw) / 2;
  const cy = (ph - ch) / 2;
  return { sx: cx + norm.x * cw, sy: cy + norm.y * ch, sw: norm.w * cw, sh: norm.h * ch };
}

/* ---------- Upload ---------- */

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild konnte nicht geladen werden.')); };
    img.src = url;
  });
}

async function handleUpload(event) {
  const file = event.target.files?.[0];
  event.target.value = ''; // dieselbe Datei erneut wählbar machen
  if (!file || busy) return;

  if (!file.type.startsWith('image/')) {
    setStatus('Ungültige Datei', 'Bitte wähle ein Bild aus.');
    return;
  }

  try {
    const img = await loadImage(file);
    const scale = Math.min(1, CONFIG.maxImageSize / Math.max(img.width, img.height));
    const canvas = els.canvas;
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    lastCaptureInfo = `Upload ${canvas.width}×${canvas.height}`;
    await processCanvas(canvas, 'Upload');
  } catch (err) {
    setStatus('Fehler', err.message);
  }
}

async function handleScan() {
  if (busy) return;
  setBusy(true);
  setStatus('Aufnahme…', 'Karte ruhig halten.');
  let canvas = null;
  try {
    canvas = await captureCard();
  } finally {
    setBusy(false);
  }
  if (!canvas) {
    setStatus('Kein Bild', 'Die Kamera liefert noch kein Bild. Versuche es gleich noch einmal.');
    return;
  }
  await processCanvas(canvas, 'Kamera');
}

/* ---------- Bildanalyse ---------- */

function analyzeImage(source) {
  // Für die Analyse auf max. 400 px verkleinern (schnell genug fürs Handy)
  const scale = Math.min(1, 400 / Math.max(source.width, source.height));
  const w = Math.max(3, Math.round(source.width * scale));
  const h = Math.max(3, Math.round(source.height * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const gray = new Float32Array(w * h);
  let sumLum = 0;
  let sumSat = 0;
  let clipped = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[p] = lum;
    sumLum += lum;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    sumSat += max === 0 ? 0 : (max - min) / max;
    if (lum < 8 || lum > 247) clipped++;
  }

  // Schärfe = Varianz des Laplace-Filters
  let sum = 0, sumSq = 0, count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const lap = 4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - w] - gray[p + w];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  const mean = sum / count;

  const n = w * h;
  return {
    sharpness: sumSq / count - mean * mean,
    brightness: sumLum / n,
    saturation: sumSat / n,
    clipRatio: clipped / n,
    ratio: Math.min(source.width, source.height) / Math.max(source.width, source.height),
  };
}

function evaluate(m) {
  const quality = [];     // Probleme mit dem Foto
  const suspicious = [];  // mögliche Hinweise auf die Karte selbst
  const info = [];
  let score = 100;

  if (m.sharpness < 60) {
    score -= 35;
    quality.push('Bild unscharf – Schrift und Kanten sind nicht beurteilbar.');
  } else if (m.sharpness < 150) {
    score -= 10;
    quality.push('Bild leicht unscharf.');
  }

  if (m.brightness < 60) {
    score -= 20;
    quality.push('Bild zu dunkel.');
  } else if (m.brightness > 200) {
    score -= 20;
    quality.push('Bild überbelichtet.');
  }

  if (m.clipRatio > 0.15) {
    score -= 10;
    quality.push('Starke Spiegelungen oder Schatten.');
  }

  if (m.saturation > 0.65) {
    score -= 15;
    suspicious.push('Ungewöhnlich kräftige Farben – bei Fälschungen häufig, kann aber auch am Licht liegen.');
  } else if (m.saturation < 0.12) {
    score -= 15;
    suspicious.push('Sehr blasse Farben – kann auf schwachen Druck oder schlechtes Licht hindeuten.');
  }

  const isCropped = Math.abs(m.ratio - CONFIG.cardRatio) <= CONFIG.ratioTolerance;
  if (!isCropped) info.push('Bild ist nicht auf die Karte zugeschnitten – Format nicht prüfbar.');

  score = Math.max(0, Math.min(100, Math.round(score)));

  const badQuality = m.sharpness < 60 || m.brightness < 60 || m.brightness > 200;
  let status, level;
  if (badQuality) {
    status = 'Bild ungeeignet – bitte neu scannen';
    level = 'bad';
  } else if (suspicious.length) {
    status = 'Genauer prüfen';
    level = 'warn';
  } else {
    status = 'Keine Auffälligkeiten';
    level = 'good';
  }

  return { score, status, level, findings: [...quality, ...suspicious, ...info], suspicious, isCropped };
}

function showResult(result, extraLines = []) {
  els.scoreCircle.textContent = result.score;
  els.scoreCircle.dataset.level = result.level;
  setStatus(
    result.status,
    ...result.findings,
    ...extraLines,
    'Hinweis: Eine Fotoanalyse ersetzt keine echte Prüfung (Lupe, Lichttest, Hologramm, Rückseite).',
  );
}

/* ---------- Texterkennung (OCR) ---------- */

let workerPromise = null;

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      if (!window.Tesseract) await loadScript(CONFIG.tesseractUrl);
      return window.Tesseract.createWorker(CONFIG.ocrLanguages);
    })().catch((err) => {
      workerPromise = null; // beim nächsten Scan erneut versuchen
      throw err;
    });
  }
  return workerPromise;
}

// Typische OCR-Verwechslungen im Zahlenteil des Set-Codes korrigieren
const DIGIT_FIX = { O: '0', D: '0', Q: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6' };

const fixDigits = (text) => text.replace(/[ODQILZSBG]/g, (c) => DIGIT_FIX[c]);

function extractSetCode(text) {
  const t = text.toUpperCase().replace(/[–—_~]/g, '-');
  // Normalfall mit Bindestrich: MAMS-EN122, LOB-DE005, LOB-005
  let match = t.match(/\b([A-Z0-9]{2,5}) ?- ?([A-Z]{0,2})([0-9ODQILZSBG]{3})\b/);
  // OCR hat den Bindestrich verschluckt, aber ein Sprachkürzel ist da: MAMSEN122
  if (!match) match = t.match(/\b([A-Z0-9]{3,4})(EN|DE|FR|IT|SP|PT)([0-9ODQILZSBG]{3})\b/);
  if (!match) return null;
  const [, set, lang] = match;
  const num = fixDigits(match[3]);
  return { full: `${set}-${lang}${num}`, set, lang, num };
}

// Kartennummer (Passcode): 8 Ziffern unten links auf der Karte, eindeutig pro Karte
function extractPasscodes(text) {
  const tokens = text.toUpperCase().match(/(?<![0-9A-Z])[0-9ODQILZSBG]{8}(?![0-9A-Z])/g) ?? [];
  const codes = tokens
    .filter((tok) => tok.replace(/\D/g, '').length >= 6) // überwiegend echte Ziffern
    .map(fixDigits);
  return [...new Set(codes)];
}

function cleanName(text) {
  return text
    .replace(/[^A-Za-zÀ-ÿß0-9 '\-&.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function guessName(text) {
  return text
    .split('\n')
    .map(cleanName)
    .find((line) => line.replace(/[^A-Za-zÀ-ÿß]/g, '').length >= 4) ?? '';
}

/* Bildvorverarbeitung für OCR: glänzende (Foil-)Schrift lesbarer machen */

function otsuThreshold(values) {
  const hist = new Array(256).fill(0);
  values.forEach((v) => hist[v]++);
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, threshold = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; threshold = t; }
  }
  return threshold;
}

// Lokale (adaptive) Schwelle: vergleicht jeden Pixel mit seiner Umgebung –
// robust gegen Spiegelungen, die nur Teile der Schrift aufhellen
function adaptiveThreshold(values, w, h, radius, offset = 10) {
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += values[y * w + x];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1);
      const sum = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1]
        - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = values[y * w + x] > mean - offset ? 255 : 0;
    }
  }
  return out;
}

// Schneidet einen Bereich aus, bringt die Schrift auf eine gut lesbare Höhe und erzeugt
// die in zone.variants gewünschten Varianten: gray, adaptive, binary, inverted, blue
function ocrVariants(source, zone) {
  const sx = Math.round(source.width * zone.left);
  const sy = Math.round(source.height * zone.top);
  const sw = Math.max(1, Math.round(source.width * zone.width));
  const sh = Math.max(1, Math.round(source.height * zone.height));
  const linePx = source.height * zone.line; // erwartete Schrifthöhe im Original
  const cache = new Map();

  const prepare = (lineHeight) => {
    if (cache.has(lineHeight)) return cache.get(lineHeight);
    let scale = clamp(lineHeight / linePx, 0.5, 4);
    scale = Math.min(scale, Math.sqrt(2_500_000 / (sw * sh))); // Speicher schonen
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const base = document.createElement('canvas');
    base.width = w;
    base.height = h;
    const ctx = base.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const lum = new Uint8ClampedArray(w * h);
    const blue = new Uint8ClampedArray(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      lum[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      blue[p] = data[i + 2];
    }
    const prepared = { w, h, lum, blue, lineHeight };
    cache.set(lineHeight, prepared);
    return prepared;
  };

  // Kontrast strecken: 2. bis 98. Perzentil auf 0–255
  const stretch = (values) => {
    const hist = new Uint32Array(256);
    values.forEach((v) => hist[v]++);
    const pick = (q) => {
      let acc = 0;
      for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= values.length * q) return i; }
      return 255;
    };
    const lo = pick(0.02);
    const range = Math.max(1, pick(0.98) - lo);
    return values.map((v) => ((v - lo) * 255) / range);
  };
  const binarize = (values) => {
    const t = otsuThreshold(values);
    return values.map((v) => (v > t ? 255 : 0));
  };

  const toCanvas = ({ w, h }, values) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cctx = c.getContext('2d');
    const img = cctx.createImageData(w, h);
    for (let p = 0, i = 0; p < values.length; p++, i += 4) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = values[p];
      img.data[i + 3] = 255;
    }
    cctx.putImageData(img, 0, 0);
    return c;
  };

  const make = {
    gray: (p) => stretch(p.lum),
    adaptive: (p) => adaptiveThreshold(stretch(p.lum), p.w, p.h, Math.max(8, Math.round(p.lineHeight * 0.75))),
    binary: (p) => binarize(stretch(p.lum)),
    inverted: (p) => binarize(stretch(p.lum)).map((v) => 255 - v),
    blue: (p) => binarize(stretch(p.blue)),
  };

  // Varianten erst bei Bedarf erzeugen (spart Zeit, wenn früh ein gutes Ergebnis kommt)
  return zone.variants.map(([kind, lineHeight]) => () => {
    const prepared = prepare(lineHeight);
    return toCanvas(prepared, make[kind](prepared));
  });
}

// Liest einen Bereich in allen Varianten; stopWhen(ergebnisse) kann früh abbrechen
async function recognizeAll(worker, source, zone, stopWhen = () => false) {
  await worker.setParameters({
    tessedit_pageseg_mode: zone.psm,
    tessedit_char_whitelist: zone.whitelist ?? '',
  });
  const results = [];
  try {
    for (const makeVariant of ocrVariants(source, zone)) {
      const { data } = await worker.recognize(makeVariant());
      results.push({ text: data.text.trim(), confidence: data.confidence });
      if (stopWhen(results)) break;
    }
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: '3', tessedit_char_whitelist: '' });
  }
  return results;
}

// Teil-Code ohne Set-Kürzel, z. B. "EN122" – hilft bei der Auswahl ähnlicher Karten
function extractPartialCode(text) {
  const match = text.toUpperCase().match(/(EN|DE|FR|IT|SP|PT)([0-9ODQILZSBG]{3})(?![0-9A-Z])/);
  return match ? { lang: match[1], num: fixDigits(match[2]) } : null;
}

function plausibleName(text) {
  const name = cleanName(text);
  const letters = name.replace(/[^A-Za-zÀ-ÿß]/g, '').length;
  return name.length >= 3 && letters / name.length >= 0.6;
}

// Bereiche auf einer zugeschnittenen Karte (Anteile von Breite/Höhe).
// line = erwartete Schrifthöhe · psm 6 = Textblock, 11 = verstreuter Text
// variants = [Aufbereitung, Ziel-Schrifthöhe in px] – Reihenfolge nach Erfolgsquote in Tests
const OCR_ZONES = {
  name: {
    left: 0.05, top: 0.025, width: 0.78, height: 0.085, line: 0.045, psm: '6',
    variants: [['gray', 64], ['gray', 40], ['binary', 64], ['inverted', 64]],
  },
  code: {
    left: 0.5, top: 0.69, width: 0.48, height: 0.08, line: 0.02, psm: '11',
    whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-',
    variants: [['gray', 40], ['binary', 40], ['gray', 64]],
  },
  passcode: {
    left: 0.02, top: 0.925, width: 0.5, height: 0.06, line: 0.02, psm: '6',
    variants: [['gray', 40], ['gray', 64], ['binary', 48]],
  },
};

function setLanguageFromCode(code) {
  const lang = CODE_LANG[code?.lang];
  if (lang && [...els.language.options].some((o) => o.value === lang)) els.language.value = lang;
}

/* Google-Texterkennung (ML Kit) – nur in der Android-App, deutlich besser bei kleiner Schrift */

function nativePlugin(name) {
  const cap = window.Capacitor;
  return cap?.Plugins?.[name] ?? (typeof cap?.registerPlugin === 'function' ? cap.registerPlugin(name) : null);
}

const FIRST_EDITION = /1\.\s*Auflage|1st\s*Edition|1(?:re|ère)\s*[ÉE]dition|1a\s*Edizione|1\.?\s*Edici[oó]n/i;
const LIMITED_EDITION = /Limited\s*Edition|Limitierte\s*Auflage|[ÉE]dition\s*Limit[ée]e|Edizione\s*Limitata|Edici[oó]n\s*Limitada/i;

// Ohne Schriftzug ist die Karte Unlimited
function detectEdition(text) {
  if (FIRST_EDITION.test(text)) return 'first';
  if (LIMITED_EDITION.test(text)) return 'limited';
  return 'unlimited';
}

async function identifyCardNative(canvas, isCropped, art, onStep) {
  const plugin = nativePlugin('CardOcr');
  if (!plugin?.recognize) throw new Error('CardOcr nicht verfügbar');
  onStep('Text wird gelesen…');
  const image = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  const res = await plugin.recognize({ image });
  const lines = Array.isArray(res?.lines) ? res.lines : [];
  const H = res?.height || canvas.height;
  const W = res?.width || canvas.width;
  const allText = res?.text ?? lines.map((l) => l.text).join('\n');
  const lang = () => els.language.value;

  // Set-Codes (je Zeile, dann Gesamttext), Kartennummern (untere Zeilen zuerst)
  const codes = [];
  [...lines.map((l) => l.text), allText].forEach((t) => {
    const c = extractSetCode(t);
    if (c && !codes.some((x) => x.full === c.full)) codes.push(c);
  });
  const byBottom = [...lines].sort((a, b) => (b.y ?? 0) - (a.y ?? 0));
  const passcodes = [...new Set([...byBottom.flatMap((l) => extractPasscodes(l.text)), ...extractPasscodes(allText)])];
  const partial = lines.map((l) => extractPartialCode(l.text)).find(Boolean) ?? null;

  // Name: bei zugeschnittenen Karten die Zeile oben in der Namensleiste
  let name = '';
  if (isCropped) {
    const top = lines
      .filter((l) => l.y != null && l.y + l.h / 2 < H * 0.13 && l.x < W * 0.8 && plausibleName(l.text))
      .sort((a, b) => b.text.length - a.text.length)[0];
    if (top) name = cleanName(top.text);
  }
  if (name.length < 3) name = guessName(allText);

  const out = {
    name: '', nameSource: '', code: codes[0] ?? null, passcodes, partial,
    extraText: allText.replace(/\n/g, ' '), edition: detectEdition(allText),
  };

  for (const code of codes.slice(0, 3)) {
    setLanguageFromCode(code);
    const resolved = await nameFromSetCode(code, lang()).catch(() => '');
    if (resolved) return { ...out, name: resolved, nameSource: 'Set-Code', code };
  }
  if (art.status === 'strong') {
    const resolved = await nameFromPasscode([String(art.best.id)], lang()).catch(() => '') || art.best.name;
    return { ...out, name: resolved, nameSource: 'Bilderkennung' };
  }
  if (passcodes.length) {
    const resolved = await nameFromPasscode(passcodes, lang()).catch(() => '');
    if (resolved) return { ...out, name: resolved, nameSource: 'Kartennummer' };
  }
  return { ...out, name, nameSource: name ? 'Texterkennung, unsicher' : '' };
}

// Erkennt die Karte Schritt für Schritt und hört auf, sobald sie sicher feststeht.
// Reihenfolge nach Tempo und Zuverlässigkeit: Set-Code → Kartennummer → Bild → Name.
async function identifyCard(canvas, isCropped, art, onStep) {
  // In der Android-App zuerst die Google-Texterkennung, bei Problemen Tesseract
  if (IS_NATIVE) {
    try {
      return await identifyCardNative(canvas, isCropped, art, onStep);
    } catch (err) {
      console.warn('Google-Texterkennung nicht verfügbar, nutze Tesseract', err);
    }
  }
  const worker = await getWorker();
  const out = { name: '', nameSource: '', code: null, passcodes: [], partial: null, extraText: '' };
  const lang = () => els.language.value;

  if (!isCropped) {
    // Unbeschnittenes Foto: ganzes Bild lesen (langsamer, nur hier nötig)
    onStep('Text wird gelesen…');
    const text = (await worker.recognize(canvas)).data.text;
    out.code = extractSetCode(text);
    out.passcodes = extractPasscodes(text);
    out.name = guessName(text);
  } else {
    // 1. Set-Code: legt Sprache und Ausgabe fest und liefert oft schon den Namen
    onStep('Set-Code wird gelesen…');
    const codeTexts = (await recognizeAll(worker, canvas, OCR_ZONES.code,
      (r) => Boolean(extractSetCode(r.at(-1).text)))).map((r) => r.text);
    const codes = [];
    codeTexts.forEach((t) => {
      const c = extractSetCode(t);
      if (c && !codes.some((x) => x.full === c.full)) codes.push(c);
    });
    out.partial = codeTexts.map(extractPartialCode).find(Boolean) ?? null;
    for (const code of codes.slice(0, 3)) {
      setLanguageFromCode(code);
      const name = await nameFromSetCode(code, lang()).catch(() => '');
      if (name) return { ...out, name, nameSource: 'Set-Code', code };
    }
    out.code = codes[0] ?? null;

    // 2. Bilderkennung sicher → fertig (Kartennummer und Name nicht mehr nötig)
    if (art.status === 'strong') {
      const name = await nameFromPasscode([String(art.best.id)], lang()).catch(() => '') || art.best.name;
      return { ...out, name, nameSource: 'Bilderkennung' };
    }

    // 3. Kartennummer
    onStep('Kartennummer wird gelesen…');
    const passTexts = (await recognizeAll(worker, canvas, OCR_ZONES.passcode,
      (r) => extractPasscodes(r.at(-1).text).length > 0)).map((r) => r.text);
    out.passcodes = [...new Set(passTexts.flatMap(extractPasscodes))];
    if (out.passcodes.length) {
      const name = await nameFromPasscode(out.passcodes, lang()).catch(() => '');
      if (name) return { ...out, name, nameSource: 'Kartennummer' };
    }

    // 4. Name (am unzuverlässigsten bei glänzender Schrift)
    onStep('Name wird gelesen…');
    const names = await recognizeAll(worker, canvas, OCR_ZONES.name,
      (r) => r.at(-1).confidence >= 85 && plausibleName(r.at(-1).text));
    out.extraText = names.map((r) => r.text).join(' ');
    const best = names.filter((r) => plausibleName(r.text)).sort((a, b) => b.confidence - a.confidence)[0];
    if (best && best.confidence >= 40) out.name = cleanName(best.text);
  }

  // Unbeschnittenes Foto: gefundene Codes noch prüfen
  if (!isCropped) {
    if (out.code) {
      setLanguageFromCode(out.code);
      const name = await nameFromSetCode(out.code, lang()).catch(() => '');
      if (name) return { ...out, name, nameSource: 'Set-Code' };
    }
    if (out.passcodes.length) {
      const name = await nameFromPasscode(out.passcodes, lang()).catch(() => '');
      if (name) return { ...out, name, nameSource: 'Kartennummer' };
    }
  }
  if (out.name) out.nameSource = 'Texterkennung, unsicher';
  return out;
}

// Lädt Texterkennung und Bild-Datenbank vorab, damit der erste Scan nicht warten muss
function warmUp() {
  if (!IS_NATIVE) getWorker().catch(() => {}); // die Android-App nutzt die Google-Texterkennung
  loadCardIndex().catch(() => {});
}

/* ---------- Bilderkennung (Artwork-Fingerabdruck) ----------
   WICHTIG: muss exakt tools/fingerprint.py entsprechen (gleiche FP-Version). */

const FP = { version: 2, inset: 0.06, grid: 32, freq: 10, phashBytes: 16, colorGrid: 4, maxSide: 320 };
const FP_BITS = FP.freq * FP.freq - 1; // 99 genutzte Bits (ohne Gleichanteil)
// Lage des Kartenbilds auf einer normalen Karte (Anteile von Breite/Höhe)
const ART_ZONE = { left: 0.119, top: 0.181, width: 0.762, height: 0.523 };
// Abstand = Anteil abweichender Bits (0–1) + kleiner Farbanteil. Kalibriert an der echten
// Datenbank (14.653 Bilder): der ähnlichste FREMDE Nachbar liegt im Median bei 0,30,
// bei 5 % unter 0,26. Darüber wären Vorschläge meist Zufall → strenge Schwellen.
const MATCH = { strong: 0.20, strongGap: 0.05, candidate: 0.25, maxCandidates: 6, colorWeight: 0.006 };
// Versatz-Suche: Karte liegt selten exakt im Rahmen → Bildfeld leicht verschoben mitprüfen
const ART_OFFSETS = [-0.03, 0, 0.03];

const FP_COS = Array.from({ length: FP.freq }, (_, u) =>
  Float64Array.from({ length: FP.grid }, (__, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * FP.grid))));

// Mittelwert über Blöcke mit festen Grenzen – identisch zu _area_resize in Python
function areaResize(values, w, h, channels, size) {
  const out = new Float64Array(size * size * channels);
  for (let i = 0; i < size; i++) {
    const y0 = Math.floor((i * h) / size);
    const y1 = Math.max(y0 + 1, Math.floor(((i + 1) * h) / size));
    for (let j = 0; j < size; j++) {
      const x0 = Math.floor((j * w) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((j + 1) * w) / size));
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) sum += values[(y * w + x) * channels + c];
        }
        out[(i * size + j) * channels + c] = sum / ((y1 - y0) * (x1 - x0));
      }
    }
  }
  return out;
}

// Fingerabdruck eines Bildausschnitts (zone in Anteilen der Quelle)
function artFingerprint(source, zone = { left: 0, top: 0, width: 1, height: 1 }) {
  const zx = Math.round(source.width * zone.left);
  const zy = Math.round(source.height * zone.top);
  const zw = Math.round(source.width * zone.width);
  const zh = Math.round(source.height * zone.height);
  const dx = Math.floor(zw * FP.inset);
  const dy = Math.floor(zh * FP.inset);
  const w = zw - 2 * dx;
  const h = zh - 2 * dy;
  if (w < FP.grid || h < FP.grid) return null;

  // Große Ausschnitte vorher verkleinern: spart ~90 % Rechenzeit, Ergebnis praktisch gleich
  const s = Math.min(1, FP.maxSide / Math.max(w, h));
  const cw = Math.max(FP.grid, Math.round(w * s));
  const ch = Math.max(FP.grid, Math.round(h * s));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, zx + dx, zy + dy, w, h, 0, 0, cw, ch);
  const { data } = ctx.getImageData(0, 0, cw, ch);

  const rgb = new Float64Array(cw * ch * 3);
  const gray = new Float64Array(cw * ch);
  for (let i = 0, p = 0; p < cw * ch; i += 4, p++) {
    rgb[p * 3] = data[i];
    rgb[p * 3 + 1] = data[i + 1];
    rgb[p * 3 + 2] = data[i + 2];
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }

  // pHash: DCT-II der 32×32-Verkleinerung, 10×10 niedrigste Frequenzen gegen Median
  const small = areaResize(gray, cw, ch, 1, FP.grid);
  const n = FP.freq * FP.freq;
  const coeffs = new Float64Array(n);
  for (let v = 0; v < FP.freq; v++) {
    for (let u = 0; u < FP.freq; u++) {
      let sum = 0;
      for (let y = 0; y < FP.grid; y++) {
        let row = 0;
        for (let x = 0; x < FP.grid; x++) row += small[y * FP.grid + x] * FP_COS[u][x];
        sum += row * FP_COS[v][y];
      }
      coeffs[v * FP.freq + u] = sum;
    }
  }
  const sorted = Array.from(coeffs.slice(1)).sort((a, b) => a - b);
  const med = sorted[(sorted.length - 1) / 2]; // Median von 99 Werten (wie numpy.median)
  const phash = new Uint8Array(FP.phashBytes);
  for (let k = 1; k < n; k++) {
    if (coeffs[k] > med) phash[k >> 3] |= 1 << (k & 7);
  }

  // Farbraster 4×4, je Kanal normalisiert (unabhängig von Helligkeit/Kontrast)
  const cells = FP.colorGrid * FP.colorGrid;
  const grid = areaResize(rgb, cw, ch, 3, FP.colorGrid);
  const color = new Uint8Array(cells * 3);
  for (let ch = 0; ch < 3; ch++) {
    let mean = 0;
    for (let i = 0; i < cells; i++) mean += grid[i * 3 + ch];
    mean /= cells;
    let variance = 0;
    for (let i = 0; i < cells; i++) variance += (grid[i * 3 + ch] - mean) ** 2;
    const std = Math.sqrt(variance / cells);
    for (let i = 0; i < cells; i++) {
      const z = std < 1e-6 ? 0 : (grid[i * 3 + ch] - mean) / std;
      color[i * 3 + ch] = clamp(Math.floor(z * 40 + 0.5), -127, 127) + 128;
    }
  }
  return { phash, color };
}

const popcount = (n) => {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

let cardIndexPromise = null;

function base64Bytes(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Lädt die Bild-Datenbank einmal (danach vom Service Worker gecacht)
function loadCardIndex() {
  if (!cardIndexPromise) {
    cardIndexPromise = (async () => {
      const res = await fetch(CONFIG.cardIndexUrl, { credentials: 'omit' });
      if (!res.ok) return null;
      const json = await res.json();
      if (json.fpVersion !== FP.version) return null;
      const phashBytes = base64Bytes(json.phash);
      return {
        count: json.count,
        ids: json.ids,
        names: json.names,
        generated: json.generated,
        phash: new Uint32Array(phashBytes.buffer, phashBytes.byteOffset, phashBytes.length / 4),
        color: base64Bytes(json.color),
      };
    })().catch((err) => {
      console.warn('Bild-Datenbank nicht verfügbar', err);
      cardIndexPromise = null;
      return null;
    });
  }
  return cardIndexPromise;
}

// Sucht die ähnlichsten Kartenbilder für mehrere (versetzte) Fingerabdrücke.
// Ergebnis: [{ id, name, distance }] – kleiner = ähnlicher
function matchArtwork(fps, index) {
  const words = FP.phashBytes / 4;
  const queries = fps.map((fp) => new Uint32Array(fp.phash.buffer));
  const limit = Math.ceil((MATCH.candidate + 0.06) * FP_BITS);
  const top = [];
  for (let i = 0; i < index.count; i++) {
    let best = Infinity;
    let bestQ = 0;
    for (let q = 0; q < queries.length; q++) {
      let d = 0;
      for (let w = 0; w < words; w++) d += popcount(queries[q][w] ^ index.phash[i * words + w]);
      if (d < best) { best = d; bestQ = q; }
    }
    if (best <= limit) top.push({ i, d: best, q: bestQ });
  }
  top.sort((x, y) => x.d - y.d);

  // Farben als Feinabstimmung
  const results = top.slice(0, 80).map(({ i, d, q }) => {
    let colorDiff = 0;
    const color = fps[q].color;
    for (let k = 0; k < 48; k++) colorDiff += Math.abs(color[k] - index.color[i * 48 + k]);
    return { id: index.ids[i], distance: d / FP_BITS + (colorDiff / 192) * MATCH.colorWeight };
  }).sort((x, y) => x.distance - y.distance);

  // Pro Karte nur das beste Artwork
  const seen = new Set();
  return results.filter((r) => !seen.has(r.id) && seen.add(r.id))
    .slice(0, MATCH.maxCandidates)
    .map((r) => ({ ...r, name: index.names[String(r.id)] ?? '' }));
}

// Bilderkennung für einen Scan: { status, best?, candidates }
async function recognizeArtwork(canvas) {
  const index = await loadCardIndex();
  if (!index) return { status: 'unavailable', candidates: [] };
  const fps = [];
  ART_OFFSETS.forEach((oy) => ART_OFFSETS.forEach((ox) => {
    const fp = artFingerprint(canvas, {
      ...ART_ZONE,
      left: ART_ZONE.left + ox * ART_ZONE.width,
      top: ART_ZONE.top + oy * ART_ZONE.height,
    });
    if (fp) fps.push(fp);
  }));
  if (!fps.length) return { status: 'too-small', candidates: [] };
  const matches = matchArtwork(fps, index).filter((m) => m.distance <= MATCH.candidate);
  if (!matches.length) return { status: 'none', candidates: [] };
  const [first, second] = matches;
  const strong = first.distance <= MATCH.strong
    && (!second || second.distance - first.distance >= MATCH.strongGap);
  return { status: strong ? 'strong' : 'candidates', best: strong ? first : null, candidates: matches };
}

// Karten per ID laden (in der gewählten Sprache, sonst Englisch)
async function cardsByIds(ids, lang) {
  const cards = await Promise.all(ids.map(async (id) => {
    let json = API_LANG[lang] ? await apiGet('cardinfo.php', { id, language: API_LANG[lang] }).catch(() => null) : null;
    if (!json?.data?.length) json = await apiGet('cardinfo.php', { id }).catch(() => null);
    return json?.data?.[0] ?? null;
  }));
  return cards.filter(Boolean); // Reihenfolge bleibt erhalten (wahrscheinlichste zuerst)
}

/* Set-Code → Kartenname: funktioniert auch, wenn der Name glänzt */

async function apiGet(endpoint, params) {
  let res;
  try {
    res = await fetch(`${CONFIG.api}/${endpoint}?${new URLSearchParams(params)}`, {
      credentials: 'omit',          // keine Cookies mitsenden
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout?.(CONFIG.fetchTimeout),
    });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new Error('Zeitüberschreitung – Server antwortet nicht.');
    }
    throw err;
  }
  if (res.status === 400) return null; // API meldet "nicht gefunden" mit 400
  if (!res.ok) throw new Error(`Server antwortet mit Fehler ${res.status}.`);
  return res.json();
}

async function nameFromSetCode(code, lang) {
  // Datenbank führt Codes auf Englisch: LOB-DE005 → LOB-EN005 (alte Karten: LOB-005)
  const candidates = [...new Set([`${code.set}-EN${code.num}`, `${code.set}-${code.num}`, `${code.set}-E${code.num}`])];
  for (const setcode of candidates) {
    const info = await apiGet('cardsetsinfo.php', { setcode });
    if (!info?.id) continue;
    if (!API_LANG[lang]) return info.name;
    const localized = await apiGet('cardinfo.php', { id: info.id, language: API_LANG[lang] });
    return localized?.data?.[0]?.name ?? info.name;
  }
  return '';
}

// Kartennummer → Kartenname (die Datenbank nutzt die Kartennummer als ID)
async function nameFromPasscode(passcodes, lang) {
  for (const id of passcodes.slice(0, 3)) {
    if (API_LANG[lang]) {
      const localized = await apiGet('cardinfo.php', { id, language: API_LANG[lang] });
      if (localized?.data?.[0]?.name) return localized.data[0].name;
    }
    const english = await apiGet('cardinfo.php', { id });
    if (english?.data?.[0]?.name) return english.data[0].name;
  }
  return '';
}

/* ---------- Ablauf eines Scans ---------- */

async function processCanvas(canvas, source) {
  setBusy(true);
  els.scoreCircle.textContent = '…';
  delete els.scoreCircle.dataset.level;
  setStatus('Analysiere…', 'Bildqualität wird geprüft.');

  try {
    const result = evaluate(analyzeImage(canvas));
    lastPhoto = result;
    resetAuth(); // neuer Scan = vermutlich neue Karte
    showResult(result, ['Bild wird erkannt…']);

    // Bilderkennung zuerst: schnell, sprachunabhängig, unabhängig von glänzender Schrift
    let art = { status: 'skipped', candidates: [] };
    if (result.isCropped) {
      try {
        art = await recognizeArtwork(canvas);
      } catch (err) {
        console.warn(err);
      }
    }
    let card = { name: '', nameSource: '', code: null, passcodes: [], partial: null, extraText: '' };
    let ocrNote = '';
    try {
      card = await identifyCard(canvas, result.isCropped, art, (step) => showResult(result, [step]));
      if (!card.name && !card.code && !card.passcodes.length) ocrNote = 'Kein Text erkannt – gib den Namen manuell ein.';
    } catch (err) {
      console.warn(err);
      ocrNote = 'Texterkennung nicht verfügbar (offline?). Gib den Namen manuell ein.';
      if (art.status === 'strong') card = { ...card, name: art.best.name, nameSource: 'Bilderkennung' };
    }
    lastSetCode = card.code;
    const nameSource = card.nameSource;
    if (card.name) els.cardName.value = card.name;
    scanHints = { partial: card.partial, extraText: card.extraText, imageCandidates: art.candidates, edition: card.edition ?? null };

    const sure = ['Kartennummer', 'Set-Code', 'Bilderkennung'].includes(nameSource);
    const artLine = {
      strong: `Bilderkennung: ${art.best?.name}`,
      candidates: `Bilderkennung: ${art.candidates.length} mögliche Karte${art.candidates.length === 1 ? '' : 'n'}`,
      none: 'Bilderkennung: keine passende Karte gefunden',
      unavailable: 'Bilderkennung: Datenbank noch nicht verfügbar',
    }[art.status] ?? '';
    let tip = '';
    if (!result.isCropped) {
      tip = 'Tipp: Schneide das Foto vorher so zu, dass nur die Karte zu sehen ist – oder nutze die Kamera mit dem Rahmen.';
    } else if (!sure) {
      tip = 'Tipp: Karte formatfüllend in den Rahmen, Licht aus, leicht kippen bis nichts spiegelt. Wichtig sind vor allem die Kartennummer unten links und der Set-Code rechts unter dem Bild.';
    }

    showResult(result, [
      card.name && `Erkannter Name: ${card.name} (über ${nameSource})`,
      card.code && `Set-Code: ${card.code.full}`,
      card.passcodes.length > 0 && `Kartennummer: ${card.passcodes.join(', ')}`,
      card.edition && `Auflage: ${EDITIONS[card.edition]}`,
      artLine,
      ocrNote,
      tip,
      lastCaptureInfo && `Aufnahme: ${lastCaptureInfo}`,
    ]);

    addHistory({
      date: new Date().toISOString(),
      source,
      name: card.name,
      code: card.code?.full ?? '',
      edition: card.edition ?? '',
      score: result.score,
      status: result.status,
    });

    // Serien-Scan: sicher erkannte Karten sofort, unsichere nach Antippen in der Trefferliste
    seriesArmed = seriesOn() && Boolean(card.name || art.candidates.length);
    if (card.name) await lookupPrice(card.name, els.language.value, card.code);
    else if (art.candidates.length) await showArtCandidates(art.candidates, els.language.value, card.code);
    els.resultLinks.hidden = !(card.name || art.candidates.length);
  } catch (err) {
    console.error(err);
    setStatus('Fehler bei der Analyse', err.message);
  } finally {
    setBusy(false);
  }
}

/* ---------- Preisabfrage ---------- */

async function fetchCards(name, lang) {
  const params = { fname: name };
  if (API_LANG[lang]) params.language = API_LANG[lang];
  const json = await apiGet('cardinfo.php', params);
  return json?.data ?? [];
}

function pickCard(cards, name) {
  const lower = name.toLowerCase();
  return cards.find((c) => c.name.toLowerCase() === lower) ?? cards[0];
}

function findPrint(card, code) {
  if (!code || !card.card_sets) return null;
  return card.card_sets.find((s) => {
    const parsed = extractSetCode(s.set_code);
    return parsed && parsed.set === code.set && parsed.num === code.num;
  }) ?? null;
}

function formatPrice(value, currency) {
  const num = Number.parseFloat(value);
  if (!Number.isFinite(num) || num <= 0) return '–';
  return new Intl.NumberFormat('de-LU', { style: 'currency', currency }).format(num);
}

// Sortiert Treffer: passender Set-Code > exakter Name > Name beginnt mit Suche > Rest (A–Z)
function rankCards(cards, query, code) {
  const q = query.toLowerCase();
  const rank = (c) => {
    const n = c.name.toLowerCase();
    if (code && findPrint(c, code)) return -1;
    if (scanHints?.imageCandidates?.[0]?.id === c.id) return 0;
    if (n === q) return 1;
    if (n.startsWith(q)) return 2;
    return 3;
  };
  return [...cards].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'de'));
}

function cardMeta(card) {
  const stats = card.atk != null
    ? (card.def != null ? `ATK ${card.atk} / DEF ${card.def}` : `ATK ${card.atk}`)
    : null;
  return [
    card.type,
    card.attribute,
    card.level != null && `Stufe ${card.level}`,
    card.linkval != null && `Link ${card.linkval}`,
    stats,
  ].filter(Boolean).join(' · ');
}

function showMessage(text) {
  els.priceResult.textContent = text;
  els.addFromPrice.hidden = true;
  els.addToDeck.hidden = true;
  lastLookup = null;
  renderAuthResult();
}

// Liste zum Antippen, wenn die Suche mehrere Karten findet
function showMatches() {
  const { cards, query } = lastResults;
  els.addFromPrice.hidden = true;
  els.addToDeck.hidden = true;
  lastLookup = null;

  const list = el('ul', null, { class: 'match-list' });
  cards.slice(0, CONFIG.maxMatches).forEach((card, index) => {
    const button = el('button', null, { type: 'button', class: 'match', 'data-index': String(index) });
    const text = el('span', null, { class: 'match-text' });
    text.append(el('strong', card.name));
    const meta = cardMeta(card);
    if (meta) text.append(el('small', meta));
    button.append(text, el('span', formatPrice(card.card_prices?.[0]?.cardmarket_price, 'EUR'), { class: 'match-price' }));
    const li = el('li');
    li.append(button);
    list.append(li);
  });

  els.priceResult.replaceChildren(
    el('strong', lastResults.image
      ? 'Bilderkennung: mögliche Karten'
      : lastResults.fuzzy ? `Unsicher erkannt: „${query}“` : `${cards.length} Treffer für „${query}“`),
    el('p', lastResults.fuzzy ? 'Welche ist es? (wahrscheinlichste zuerst)' : 'Tippe die richtige Karte an:', { class: 'hint' }),
    list,
  );
  if (cards.length > CONFIG.maxMatches) {
    els.priceResult.append(el('p', `Nur die ersten ${CONFIG.maxMatches} werden angezeigt – gib den Namen genauer ein.`, { class: 'hint' }));
  }
  markNews('preis');
}

// Detailansicht einer Karte inkl. Preis und "Zur Sammlung"
function showCard(card) {
  const { cards, lang, code } = lastResults;
  lastCard = card;
  const prices = card.card_prices?.[0] ?? {};
  const print = findPrint(card, code);
  setRefCard(card, print, lang);

  const cmLink = el('a', 'Auf Cardmarket ansehen', {
    href: `https://www.cardmarket.com/de/YuGiOh/Products/Search?searchString=${encodeURIComponent(card.name)}`,
    target: '_blank',
    rel: 'noopener',
  });

  const details = el('p');
  setLines(details, [
    el('strong', card.name),
    cardMeta(card),
    `Cardmarket (Ø): ${formatPrice(prices.cardmarket_price, 'EUR')}`,
    `TCGplayer (Ø): ${formatPrice(prices.tcgplayer_price, 'USD')}`,
    print && `Ausgabe: ${print.set_name} · ${print.set_rarity} · ${formatPrice(print.set_price, 'USD')}`,
    scanHints?.edition && `Auflage (Scan): ${EDITIONS[scanHints.edition]}`,
    'Durchschnittspreis über alle Ausgaben – unabhängig von Sprache und Auflage (1. Auflage ist oft mehr wert).',
    cmLink,
  ]);
  els.priceResult.replaceChildren(details);

  if (cards.length > 1) {
    els.priceResult.append(el('button', `Andere Karte wählen (${cards.length} Treffer)`, { type: 'button', class: 'back-to-matches' }));
  }

  const cmPrice = Number.parseFloat(prices.cardmarket_price);
  lastLookup = {
    name: card.name,
    code: code?.full ?? '',
    rarity: print?.set_rarity ?? '',
    language: lang,
    price: Number.isFinite(cmPrice) && cmPrice > 0 ? cmPrice : null,
    edition: scanHints?.edition ?? 'unlimited',
    cardId: card.id ?? null,
  };
  els.addFromPrice.hidden = false;
  els.addToDeck.hidden = false;
  renderAuthResult();
  markNews('preis');
  seriesAdd();
}

function handlePriceResultClick(event) {
  if (!lastResults) return;
  const match = event.target.closest('button.match');
  if (match) {
    const card = lastResults.cards[Number(match.dataset.index)];
    if (card) {
      showCard(card);
      els.priceResult.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    return;
  }
  if (event.target.closest('button.back-to-matches')) showMatches();
}

/* Fehlertolerante Suche für ungenau erkannte Namen */

function normalizeName(text) {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ß]/g, '');
}

// Ähnlichkeit 0–1 über gemeinsame Buchstabenpaare (robust gegen Tippfehler und Müll-Zeichen)
function similarity(a, b) {
  const pairs = (text) => {
    const t = normalizeName(text);
    const list = [];
    for (let i = 0; i < t.length - 1; i++) list.push(t.slice(i, i + 2));
    return list;
  };
  const pa = pairs(a);
  const pb = pairs(b);
  if (!pa.length || !pb.length) return 0;
  const counts = new Map();
  pb.forEach((p) => counts.set(p, (counts.get(p) ?? 0) + 1));
  let shared = 0;
  pa.forEach((p) => {
    const n = counts.get(p);
    if (n) { shared++; counts.set(p, n - 1); }
  });
  return (2 * shared) / (pa.length + pb.length);
}

async function fuzzySearch(query, lang) {
  const hints = scanHints ?? {};
  // Wortteile aus der Suche und aus allen gelesenen Namensvarianten
  const words = `${query} ${hints.extraText ?? ''}`.match(/[A-Za-zÀ-ÿß]{4,}/g) ?? [];
  // Lange OCR-Wörter enthalten oft Fehler oder verschmolzene Wörter ("MADAMEAVERRE") –
  // deshalb mit Anfang und Ende suchen ("madam", "verre"), kurze Wörter ganz
  const fragments = new Set();
  [...new Set(words.map((w) => w.toLowerCase()))]
    .sort((a, b) => b.length - a.length)
    .forEach((w) => {
      if (w.length >= 7) {
        fragments.add(w.slice(0, 5));
        fragments.add(w.slice(-5));
      } else {
        fragments.add(w);
      }
    });

  // Alle Wortteile gleichzeitig abfragen (max. 8 – bleibt unter dem API-Limit von 20/s)
  const found = new Map();
  const lists = await Promise.all([...fragments].slice(0, 8).map(async (fragment) => {
    const cards = await fetchCards(fragment, lang).catch(() => []);
    return cards.length || !API_LANG[lang] ? cards : fetchCards(fragment, 'EN').catch(() => []);
  }));
  lists.forEach((cards) => cards.slice(0, 300).forEach((c) => found.set(c.id ?? c.name, c)));

  // Kandidaten aus der Bilderkennung dazunehmen
  const imageIds = (hints.imageCandidates ?? []).map((c) => c.id);
  const missing = imageIds.filter((id) => ![...found.values()].some((c) => c.id === id)).slice(0, 3);
  (await cardsByIds(missing, lang).catch(() => [])).forEach((c) => found.set(c.id, c));

  const compareText = `${query} ${hints.extraText ?? ''}`;
  const hasPartial = (card) => Boolean(hints.partial) && (card.card_sets ?? [])
    .some((s) => s.set_code?.endsWith(hints.partial.num));

  return [...found.values()]
    .map((card) => {
      const score = Math.max(similarity(query, card.name), similarity(compareText, card.name));
      // Passt die Nummer aus dem Set-Code (z. B. …122), ist die Karte sehr wahrscheinlich richtig
      const imageRank = imageIds.indexOf(card.id);
      const imageBonus = imageRank === -1 ? 0 : 0.6 - imageRank * 0.08; // bester Bildtreffer zählt am meisten
      return { card, score: score + (hasPartial(card) ? 0.4 : 0) + imageBonus };
    })
    .filter((x) => x.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, CONFIG.maxMatches)
    .map((x) => x.card);
}

async function showArtCandidates(candidates, lang, code) {
  showMessage('Lade mögliche Karten…');
  const cards = await cardsByIds(candidates.map((c) => c.id), lang);
  if (!cards.length) {
    showMessage('Keine Karte sicher erkannt – gib den Namen manuell ein.');
    return;
  }
  lastResults = { cards, query: 'Bilderkennung', lang, code, fuzzy: true, image: true };
  showMatches();
}

async function lookupPrice(name, lang, code = null) {
  name = name.trim();
  if (name.length < 2) {
    showMessage('Bitte mindestens 2 Zeichen eingeben.');
    return;
  }

  showMessage('Suche Preis…');
  lastResults = null;

  try {
    let cards = await fetchCards(name, lang);
    if (!cards.length && API_LANG[lang]) cards = await fetchCards(name, 'EN'); // Fallback

    if (!cards.length) {
      // Fehlertolerant weitersuchen: mit Wortteilen, dann nach Ähnlichkeit sortieren
      showMessage(`Keine exakte Karte zu „${name}“ – suche ähnliche…`);
      const similar = await fuzzySearch(name, lang);
      if (similar.length) {
        lastResults = { cards: similar, query: name, lang, code, fuzzy: true };
        showMatches();
      } else {
        showMessage(`Keine Karte zu „${name}“ gefunden. Prüfe die Schreibweise oder wähle eine andere Sprache.`);
      }
      return;
    }

    cards = rankCards(cards, name, code);
    lastResults = { cards, query: name, lang, code };

    // Eindeutig: nur ein Treffer, exakter Name oder passender Set-Code → direkt anzeigen
    const top = cards[0];
    const certain = cards.length === 1
      || top.name.toLowerCase() === name.toLowerCase()
      || (code && findPrint(top, code));

    if (certain) showCard(top);
    else showMatches();
  } catch (err) {
    console.error(err);
    showMessage(navigator.onLine
      ? `Preisabfrage fehlgeschlagen: ${err.message}`
      : 'Keine Internetverbindung.');
  }
}

function handlePriceSubmit(event) {
  event.preventDefault();
  seriesArmed = false; // manuelle Suche fügt nie automatisch hinzu
  if (busy) return;
  lookupPrice(els.cardName.value, els.language.value, lastSetCode);
}

/* ---------- Historie ---------- */

function getHistory() {
  const history = load(CONFIG.storage.history, []);
  return Array.isArray(history) ? history : [];
}

function addHistory(entry) {
  const history = [entry, ...getHistory()].slice(0, CONFIG.maxHistory);
  save(CONFIG.storage.history, history);
  renderHistory();
}

function renderHistory() {
  const history = getHistory();
  els.history.replaceChildren();
  els.clearHistory.disabled = history.length === 0;

  if (!history.length) {
    els.history.append(el('li', 'Noch keine Scans.'));
    return;
  }

  const fmt = new Intl.DateTimeFormat('de-LU', { dateStyle: 'short', timeStyle: 'short' });

  history.forEach((item) => {
    const li = el('li');
    const label = [item.name || 'Unbekannte Karte', item.code, EDITIONS[item.edition]].filter(Boolean).join(' · ');
    const button = el('button', label, { type: 'button', class: 'history-item' });
    button.addEventListener('click', () => {
      els.cardName.value = item.name || '';
      lastSetCode = item.code ? extractSetCode(item.code) : null;
      els.cardName.focus();
    });
    li.append(
      button,
      el('small', `${fmt.format(new Date(item.date))} · ${item.source} · Score ${item.score} · ${item.status}`),
    );
    els.history.append(li);
  });
}

function clearHistory() {
  if (!getHistory().length) return;
  if (!window.confirm('Gesamte Scan-Historie löschen?')) return;
  save(CONFIG.storage.history, []);
  renderHistory();
}

/* ---------- Sammlung ---------- */

const euro = new Intl.NumberFormat('de-LU', { style: 'currency', currency: 'EUR' });

function newId() {
  return window.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function toPrice(value) {
  const num = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

// Bringt jeden Eintrag (auch aus importierten Backups) in eine sichere, einheitliche Form
function sanitizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name ?? '').trim().slice(0, 120);
  if (!name) return null;
  const quantity = Math.min(999, Math.max(1, Number.parseInt(raw.quantity, 10) || 1));
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : newId(),
    name,
    code: String(raw.code ?? '').trim().toUpperCase().slice(0, 20),
    rarity: String(raw.rarity ?? '').trim().slice(0, 60),
    language: LANG_NAMES[raw.language] ? raw.language : 'EN',
    condition: CONDITIONS[raw.condition] ? raw.condition : 'NM',
    // ältere Einträge kannten nur "1. Auflage ja/nein"
    edition: EDITIONS[raw.edition] ? raw.edition : (raw.firstEdition ? 'first' : 'unlimited'),
    quantity,
    price: toPrice(raw.price),
    priceManual: Boolean(raw.priceManual),
    priceUpdated: typeof raw.priceUpdated === 'string' ? raw.priceUpdated : null,
    note: String(raw.note ?? '').slice(0, 300),
    auth: sanitizeAuth(raw.auth),
    cardId: Number.isInteger(raw.cardId) ? raw.cardId : null, // Datenbank-ID (für Decks)
    collectionId: typeof raw.collectionId === 'string' && raw.collectionId ? raw.collectionId.slice(0, 64) : MAIN_COLLECTION,
    mark: MARKS[raw.mark] ? raw.mark : '',
    added: typeof raw.added === 'string' ? raw.added : new Date().toISOString(),
  };
}

/* Mehrere Sammlungen: jede Karte gehört zu genau einer (= wo sie liegt).
   Die Wunschliste ist eine besondere Sammlung für Karten, die du noch nicht hast. */

const MAIN_COLLECTION = 'main';
const WISHLIST = 'wishlist';
const ALL = 'all';
const MARKS = { trade: 'Zum Tauschen', sell: 'Zu verkaufen' };

function getCollections() {
  const data = load(CONFIG.storage.collections, null);
  const list = Array.isArray(data)
    ? data
      .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && c.id !== WISHLIST && c.id !== ALL)
      .map((c) => ({ id: c.id.slice(0, 64), name: c.name.trim().slice(0, 40) || 'Sammlung' }))
    : [];
  if (!list.some((c) => c.id === MAIN_COLLECTION)) list.unshift({ id: MAIN_COLLECTION, name: 'Meine Sammlung' });
  return list;
}

function saveCollections(list) {
  save(CONFIG.storage.collections, list);
}

function collectionName(id) {
  if (id === WISHLIST) return 'Wunschliste';
  if (id === ALL) return 'Alle Sammlungen';
  return getCollections().find((c) => c.id === id)?.name ?? 'Meine Sammlung';
}

let activeCollection = load(CONFIG.storage.activeCollection, MAIN_COLLECTION);

// Wohin neue Karten gehen: die angezeigte Sammlung, sonst die zuletzt gewählte
function defaultTarget() {
  if (activeCollection !== ALL) return activeCollection;
  const last = load(CONFIG.storage.target, MAIN_COLLECTION);
  return last === WISHLIST || getCollections().some((c) => c.id === last) ? last : MAIN_COLLECTION;
}

function fillCollectionOptions(select, { includeAll = false, includeWishlist = true, exclude = null, value = null } = {}) {
  select.replaceChildren();
  if (includeAll) select.append(el('option', 'Alle Sammlungen', { value: ALL }));
  getCollections().filter((c) => c.id !== exclude).forEach((c) => select.append(el('option', c.name, { value: c.id })));
  if (includeWishlist && exclude !== WISHLIST) select.append(el('option', '★ Wunschliste', { value: WISHLIST }));
  if (value && [...select.options].some((o) => o.value === value)) select.value = value;
}

function renderCollectionPicker() {
  if (activeCollection !== ALL && activeCollection !== WISHLIST && !getCollections().some((c) => c.id === activeCollection)) {
    activeCollection = MAIN_COLLECTION;
  }
  fillCollectionOptions(els.collectionSelect, { includeAll: true, value: activeCollection });
  const fixed = activeCollection === ALL || activeCollection === WISHLIST;
  els.collRename.disabled = fixed;
  els.collDelete.disabled = fixed || activeCollection === MAIN_COLLECTION;
  fillCollectionOptions(els.seriesTarget, { value: load(CONFIG.storage.target, MAIN_COLLECTION) });
}

// Fügt einen Eintrag hinzu oder erhöht einen gleichen in derselben Sammlung
function mergeInto(collection, entry) {
  const existing = collection.find((e) => mergeKey(e) === mergeKey(entry));
  if (existing) {
    existing.quantity = Math.min(999, existing.quantity + entry.quantity);
    if (entry.price != null) {
      existing.price = entry.price;
      existing.priceManual = entry.priceManual;
      existing.priceUpdated = entry.priceUpdated;
    }
    if (entry.auth) existing.auth = entry.auth;
    if (entry.cardId != null) existing.cardId = entry.cardId;
    return existing;
  }
  collection.unshift(entry);
  return entry;
}

const sameCard = (a, b) => (a.cardId != null && b.cardId != null
  ? a.cardId === b.cardId
  : normalizeName(a.name) === normalizeName(b.name));

// Bekommst du eine Karte, verschwindet sie (in dieser Anzahl) von der Wunschliste
function removeFromWishlist(collection, card, qty) {
  let left = qty;
  let removed = 0;
  collection
    .filter((e) => e.collectionId === WISHLIST && sameCard(e, card))
    .forEach((e) => {
      const take = Math.min(left, e.quantity);
      e.quantity -= take;
      left -= take;
      removed += take;
    });
  return { list: collection.filter((e) => e.quantity > 0), removed };
}

function getCollection() {
  const data = load(CONFIG.storage.collection, []);
  return Array.isArray(data) ? data.map(sanitizeEntry).filter(Boolean) : [];
}

function saveCollection(collection) {
  save(CONFIG.storage.collection, collection);
  renderCollection();
  if (typeof renderDeckList === 'function' && els.deckList) {
    if (currentDeckId) renderDeckEditor();
    else renderDeckList();
  }
}

function mergeKey(e) {
  return [e.collectionId, e.name.toLowerCase(), e.code, e.language, e.condition, e.edition].join('|');
}

function entryValue(e) {
  return (e.price ?? 0) * e.quantity;
}

function setCollectionStatus(text) {
  els.collectionStatus.textContent = text;
}

/* Dialog */

function openCardDialog(prefill = {}, id = null) {
  editingId = id;
  els.dialogTitle.textContent = id ? 'Karte bearbeiten' : 'Karte hinzufügen';
  els.fName.value = prefill.name ?? '';
  els.fCode.value = prefill.code ?? '';
  els.fRarity.value = prefill.rarity ?? '';
  els.fLanguage.value = LANG_NAMES[prefill.language] ? prefill.language : els.language.value;
  els.fCondition.value = CONDITIONS[prefill.condition] ? prefill.condition : 'NM';
  els.fQuantity.value = prefill.quantity ?? 1;
  els.fPrice.value = prefill.price != null ? prefill.price.toFixed(2) : '';
  els.fEdition.value = EDITIONS[prefill.edition] ? prefill.edition : (prefill.firstEdition ? 'first' : 'unlimited');
  els.fNote.value = prefill.note ?? '';
  els.formError.textContent = '';
  dialogApiPrice = prefill.priceManual ? null : (prefill.price ?? null);
  dialogAuth = prefill.auth ?? null;
  dialogCardId = prefill.cardId ?? null;
  fillCollectionOptions(els.fCollection, { value: prefill.collectionId ?? defaultTarget() });
  els.fMark.value = MARKS[prefill.mark] ? prefill.mark : '';

  if (typeof els.cardDialog.showModal === 'function') {
    els.cardDialog.showModal();
  } else {
    els.cardDialog.setAttribute('open', ''); // sehr alte Browser
  }
  els.fName.focus();
}

function closeCardDialog() {
  if (typeof els.cardDialog.close === 'function') els.cardDialog.close();
  else els.cardDialog.removeAttribute('open');
  editingId = null;
}

function handleCardSubmit(event) {
  event.preventDefault();

  const name = els.fName.value.trim();
  const quantity = Number.parseInt(els.fQuantity.value, 10);
  const priceRaw = els.fPrice.value.trim();
  const price = priceRaw === '' ? null : toPrice(priceRaw);

  if (!name) {
    els.formError.textContent = 'Bitte einen Kartennamen eingeben.';
    els.fName.focus();
    return;
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    els.formError.textContent = 'Anzahl muss zwischen 1 und 999 liegen.';
    els.fQuantity.focus();
    return;
  }
  if (priceRaw !== '' && price == null) {
    els.formError.textContent = 'Bitte einen gültigen Preis eingeben.';
    els.fPrice.focus();
    return;
  }

  const priceManual = price != null && price !== dialogApiPrice;
  const data = sanitizeEntry({
    id: editingId ?? newId(),
    name,
    code: els.fCode.value,
    rarity: els.fRarity.value,
    language: els.fLanguage.value,
    condition: els.fCondition.value,
    edition: els.fEdition.value,
    quantity,
    price,
    priceManual,
    priceUpdated: price != null && !priceManual ? new Date().toISOString() : null,
    note: els.fNote.value,
    auth: dialogAuth,
    cardId: dialogCardId,
    collectionId: els.fCollection.value,
    mark: els.fMark.value,
  });

  let collection = getCollection();

  if (editingId) {
    const index = collection.findIndex((e) => e.id === editingId);
    if (index === -1) {
      collection.unshift(data);
    } else {
      data.added = collection[index].added;
      collection[index] = data;
    }
    setCollectionStatus(`„${data.name}“ aktualisiert.`);
  } else {
    // Gleiche Karte (Sammlung, Name, Set, Sprache, Zustand, Auflage) → Anzahl erhöhen
    const before = collection.find((e) => mergeKey(e) === mergeKey(data));
    const merged = mergeInto(collection, data);
    const where = collectionName(data.collectionId);
    setCollectionStatus(before
      ? `„${data.name}“ war schon in „${where}“ – jetzt ${merged.quantity}×.`
      : `„${data.name}“ zu „${where}“ hinzugefügt.`);
    if (data.collectionId !== WISHLIST) {
      const result = removeFromWishlist(collection, data, data.quantity);
      collection = result.list;
      if (result.removed) showToast(`★ ${result.removed}× ${data.name} von der Wunschliste gestrichen`);
    }
    save(CONFIG.storage.target, data.collectionId);
  }

  saveCollection(collection);
  closeCardDialog();
  markNews('sammlung');
}

/* Liste */

function filteredCollection() {
  const query = els.collectionSearch.value.trim().toLowerCase();
  const lang = els.filterLanguage.value;
  const sort = els.sortCollection.value;

  const mark = els.filterMark.value;
  const edition = els.filterEdition.value;
  const list = entriesInView().filter((e) => {
    if (edition && e.edition !== edition) return false;
    if (lang && e.language !== lang) return false;
    if (mark === 'none' ? e.mark : mark && e.mark !== mark) return false;
    if (!query) return true;
    return [e.name, e.code, e.rarity, e.note].some((v) => v.toLowerCase().includes(query));
  });

  const byName = (a, b) => a.name.localeCompare(b.name, 'de');
  const sorters = {
    date: (a, b) => b.added.localeCompare(a.added),
    name: byName,
    value: (a, b) => entryValue(b) - entryValue(a) || byName(a, b),
    set: (a, b) => (a.code || '~').localeCompare(b.code || '~') || byName(a, b),
  };
  return list.sort(sorters[sort] ?? sorters.date);
}

// Einträge der gewählten Sammlung ("Alle" = alle außer Wunschliste)
function entriesInView() {
  const all = getCollection();
  return activeCollection === ALL
    ? all.filter((e) => e.collectionId !== WISHLIST)
    : all.filter((e) => e.collectionId === activeCollection);
}

function renderStats() {
  const collection = entriesInView();
  els.statValueLabel.textContent = activeCollection === WISHLIST ? 'Kosten' : activeCollection === ALL ? 'Gesamtwert (alle)' : 'Wert';
  const cards = collection.reduce((sum, e) => sum + e.quantity, 0);
  const value = collection.reduce((sum, e) => sum + entryValue(e), 0);
  els.statCards.textContent = cards;
  els.statUnique.textContent = collection.length;
  els.statValue.textContent = euro.format(value);

  const hasEntries = collection.length > 0;
  const hasAny = getCollection().length > 0;
  els.updatePrices.disabled = !hasAny;
  els.exportCsv.disabled = !hasAny;
  els.exportBackup.disabled = !hasAny;
  els.shareList.disabled = !hasEntries;
}

function renderCollection() {
  renderCollectionPicker();
  renderStats();
  const list = filteredCollection();
  els.collectionList.replaceChildren();

  if (!list.length) {
    const empty = entriesInView().length === 0
      ? (activeCollection === WISHLIST
        ? 'Die Wunschliste ist leer. Füge Karten hinzu oder übernimm fehlende Karten aus einem Deck.'
        : 'Noch keine Karten. Scanne eine Karte oder füge sie manuell hinzu.')
      : 'Keine Treffer für diesen Filter.';
    els.collectionList.append(el('li', empty, { class: 'empty' }));
    return;
  }

  list.forEach((e) => {
    const li = el('li', null, { class: 'card-entry' });

    const info = el('div', null, { class: 'card-info' });
    info.append(el('strong', e.name));
    const meta = [
      e.code,
      e.rarity,
      LANG_NAMES[e.language],
      CONDITIONS[e.condition],
      EDITIONS[e.edition],
    ].filter(Boolean).join(' · ');
    if (meta) info.append(el('small', meta));
    const tags = el('div', null, { class: 'entry-tags' });
    if (activeCollection === ALL) tags.append(el('span', collectionName(e.collectionId), { class: 'tag' }));
    if (e.mark) tags.append(el('span', MARKS[e.mark], { class: `tag tag-${e.mark}` }));
    if (tags.childElementCount) info.append(tags);
    if (e.auth) {
      const score = e.auth.score != null ? ` (${e.auth.score} %)` : '';
      info.append(el('small', `Check: ${e.auth.verdict}${score}`, { class: `auth-badge auth-${e.auth.level ?? 'none'}` }));
    }
    if (e.note) info.append(el('small', e.note, { class: 'note' }));

    const value = el('div', null, { class: 'card-value' });
    if (e.price != null) {
      value.append(
        el('strong', euro.format(entryValue(e))),
        el('small', `${e.quantity} × ${euro.format(e.price)}${e.priceManual ? ' (manuell)' : ''}`),
      );
    } else {
      value.append(el('strong', '–'), el('small', `${e.quantity} × kein Preis`));
    }

    const actions = el('div', null, { class: 'card-actions' });
    actions.append(
      el('button', '−', { type: 'button', 'data-action': 'dec', 'data-id': e.id, 'aria-label': `Anzahl von ${e.name} verringern` }),
      el('span', String(e.quantity), { class: 'qty', 'aria-label': 'Anzahl' }),
      el('button', '+', { type: 'button', 'data-action': 'inc', 'data-id': e.id, 'aria-label': `Anzahl von ${e.name} erhöhen` }),
      el('button', 'Bearbeiten', { type: 'button', 'data-action': 'edit', 'data-id': e.id }),
      el('button', e.collectionId === WISHLIST ? 'Habe ich ✓' : 'Verschieben', { type: 'button', 'data-action': 'move', 'data-id': e.id }),
      el('button', 'Löschen', { type: 'button', 'data-action': 'delete', 'data-id': e.id, class: 'danger' }),
    );

    li.append(info, value, actions);
    els.collectionList.append(li);
  });
}

function handleCollectionClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  const collection = getCollection();
  const entry = collection.find((e) => e.id === id);
  if (!entry) return;

  switch (action) {
    case 'inc':
      entry.quantity = Math.min(999, entry.quantity + 1);
      saveCollection(collection);
      break;
    case 'dec':
      if (entry.quantity > 1) {
        entry.quantity -= 1;
        saveCollection(collection);
      } else if (window.confirm(`„${entry.name}“ aus der Sammlung entfernen?`)) {
        saveCollection(collection.filter((e) => e.id !== id));
        setCollectionStatus(`„${entry.name}“ entfernt.`);
      }
      break;
    case 'edit':
      openCardDialog(entry, entry.id);
      break;
    case 'move':
      openMoveDialog(entry);
      break;
    case 'delete':
      if (window.confirm(`„${entry.name}“ (${entry.quantity}×) aus der Sammlung löschen?`)) {
        saveCollection(collection.filter((e) => e.id !== id));
        setCollectionStatus(`„${entry.name}“ gelöscht.`);
      }
      break;
  }
}

/* Verschieben (auch Teilmengen) */

let movingId = null;

function openMoveDialog(entry) {
  movingId = entry.id;
  const fromWishlist = entry.collectionId === WISHLIST;
  els.moveDialog.querySelector('h2').textContent = fromWishlist ? 'Karte bekommen – wohin?' : 'Verschieben';
  els.moveCard.textContent = `${entry.name} · ${entry.quantity}× in „${collectionName(entry.collectionId)}“`;
  fillCollectionOptions(els.moveTarget, { exclude: entry.collectionId, includeWishlist: !fromWishlist, value: defaultTarget() });
  els.moveQty.max = entry.quantity;
  els.moveQty.value = entry.quantity;
  els.moveDialog.showModal();
}

function handleMove(event) {
  event.preventDefault();
  const collection = getCollection();
  const entry = collection.find((e) => e.id === movingId);
  const target = els.moveTarget.value;
  const qty = clamp(Number.parseInt(els.moveQty.value, 10) || 1, 1, entry?.quantity ?? 1);
  if (!entry || !target) return;
  entry.quantity -= qty;
  mergeInto(collection, sanitizeEntry({ ...entry, id: newId(), quantity: qty, collectionId: target, added: new Date().toISOString() }));
  saveCollection(collection.filter((e) => e.quantity > 0));
  els.moveDialog.close();
  showToast(`${qty}× ${entry.name} → ${collectionName(target)}`);
}

/* Sammlungen anlegen, umbenennen, löschen */

let collDialogMode = 'new';

function openCollDialog(mode) {
  collDialogMode = mode;
  els.collDialogTitle.textContent = mode === 'new' ? 'Neue Sammlung' : 'Sammlung umbenennen';
  els.collName.value = mode === 'new' ? '' : collectionName(activeCollection);
  els.collError.textContent = '';
  els.collectionMenuBox.hidden = true;
  els.collDialog.showModal();
  els.collName.focus();
}

function handleCollSubmit(event) {
  event.preventDefault();
  const name = els.collName.value.trim().slice(0, 40);
  const list = getCollections();
  if (!name) {
    els.collError.textContent = 'Bitte einen Namen eingeben.';
    return;
  }
  const clash = list.find((c) => c.name.toLowerCase() === name.toLowerCase()
    && (collDialogMode === 'new' || c.id !== activeCollection)); // beim Umbenennen darf der eigene Name bleiben
  if (clash || name.toLowerCase() === 'wunschliste') {
    els.collError.textContent = 'Diesen Namen gibt es schon.';
    return;
  }
  if (collDialogMode === 'new') {
    const id = newId();
    list.push({ id, name });
    activeCollection = id;
  } else {
    const current = list.find((c) => c.id === activeCollection);
    if (current) current.name = name;
  }
  saveCollections(list);
  save(CONFIG.storage.activeCollection, activeCollection);
  els.collDialog.close();
  renderCollection();
}

function deleteActiveCollection() {
  els.collectionMenuBox.hidden = true;
  if ([ALL, WISHLIST, MAIN_COLLECTION].includes(activeCollection)) return;
  const name = collectionName(activeCollection);
  const count = getCollection().filter((e) => e.collectionId === activeCollection).length;
  const question = count
    ? `Sammlung „${name}“ löschen? Ihre ${count} Einträge werden nach „Meine Sammlung“ verschoben.`
    : `Sammlung „${name}“ löschen?`;
  if (!window.confirm(question)) return;
  const collection = getCollection();
  const moved = [];
  collection.forEach((e) => {
    if (e.collectionId === activeCollection) moved.push({ ...e, collectionId: MAIN_COLLECTION });
  });
  const rest = collection.filter((e) => e.collectionId !== activeCollection);
  moved.forEach((e) => mergeInto(rest, e));
  saveCollections(getCollections().filter((c) => c.id !== activeCollection));
  activeCollection = MAIN_COLLECTION;
  save(CONFIG.storage.activeCollection, activeCollection);
  saveCollection(rest);
  setCollectionStatus(`Sammlung „${name}“ gelöscht.`);
}

/* Liste als Text teilen (z. B. Tausch- oder Wunschliste per WhatsApp) */

async function shareList() {
  const list = filteredCollection();
  if (!list.length) return;
  const mark = els.filterMark.value;
  const title = activeCollection === WISHLIST
    ? 'Suche (Wunschliste)'
    : MARKS[mark] ? `${MARKS[mark]} (${collectionName(activeCollection)})` : collectionName(activeCollection);
  const lines = [...list].sort((a, b) => a.name.localeCompare(b.name, 'de')).map((e) => {
    const details = [e.code, LANG_NAMES[e.language], CONDITIONS[e.condition], EDITIONS[e.edition]].filter(Boolean).join(', ');
    return `${e.quantity}× ${e.name}${details ? ` (${details})` : ''}`;
  });
  const text = [`${title}:`, ...lines, '', '– erstellt mit YGO Scanner'].join('\n');
  try {
    if (IS_NATIVE && nativePlugin('Share')?.share) {
      await nativePlugin('Share').share({ title, text, dialogTitle: 'Liste teilen' });
    } else if (navigator.share) {
      await navigator.share({ title, text });
    } else {
      await navigator.clipboard.writeText(text);
      showToast('Liste in die Zwischenablage kopiert.');
    }
  } catch (err) {
    if (err?.name !== 'AbortError' && !/cancel/i.test(err?.message ?? '')) {
      try {
        await navigator.clipboard.writeText(text);
        showToast('Liste in die Zwischenablage kopiert.');
      } catch {
        setCollectionStatus('Teilen nicht möglich.');
      }
    }
  }
}

/* Preise aktualisieren */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function updateAllPrices() {
  const collection = getCollection();
  const targets = collection.filter((e) => !e.priceManual);
  if (!targets.length) {
    setCollectionStatus('Alle Preise sind manuell gesetzt – nichts zu aktualisieren.');
    return;
  }
  if (!navigator.onLine) {
    setCollectionStatus('Keine Internetverbindung.');
    return;
  }

  // Jede Karte nur einmal abfragen, auch wenn sie mehrfach in der Sammlung ist
  const groups = new Map();
  targets.forEach((e) => {
    const key = `${e.name.toLowerCase()}|${e.language}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });

  els.updatePrices.disabled = true;
  let done = 0;
  let updated = 0;
  let failed = 0;
  const now = new Date().toISOString();

  for (const entries of groups.values()) {
    done++;
    setCollectionStatus(`Aktualisiere Preise… ${done}/${groups.size}`);
    try {
      const { name, language } = entries[0];
      let cards = await fetchCards(name, language);
      if (!cards.length && API_LANG[language]) cards = await fetchCards(name, 'EN');
      const card = cards.length ? pickCard(cards, name) : null;
      const price = toPrice(card?.card_prices?.[0]?.cardmarket_price);
      if (price != null && price > 0) {
        entries.forEach((e) => { e.price = price; e.priceUpdated = now; });
        updated += entries.length;
      } else {
        failed += entries.length;
      }
    } catch {
      failed += entries.length;
    }
    await sleep(120); // API schonen (Limit: 20 Anfragen/Sekunde)
  }

  saveCollection(collection);
  els.updatePrices.disabled = false;
  setCollectionStatus(
    `${updated} Preis${updated === 1 ? '' : 'e'} aktualisiert` +
    (failed ? `, ${failed} nicht gefunden` : '') +
    '. Manuelle Preise wurden nicht verändert.',
  );
}

/* Export & Import */

// In der Android-App gibt es keine Browser-Downloads → Datei speichern und Teilen-Menü öffnen
async function shareFileNative(filename, content) {
  const { Filesystem, Share } = window.Capacitor.Plugins;
  const file = await Filesystem.writeFile({ path: filename, data: content, directory: 'CACHE', encoding: 'utf8' });
  await Share.share({ title: filename, files: [file.uri], dialogTitle: 'Datei speichern oder teilen' });
}

function downloadFile(filename, content, type) {
  if (IS_NATIVE) {
    shareFileNative(filename, content).catch((err) => {
      if (!/cancel/i.test(err?.message ?? '')) setCollectionStatus(`Export fehlgeschlagen: ${err.message}`);
    });
    return;
  }
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = el('a', null, { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function exportCsv() {
  const collection = getCollection();
  if (!collection.length) return;

  const esc = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@]/.test(text)) text = `'${text}`; // schützt vor Formel-Ausführung in Excel
    return `"${text.replace(/"/g, '""')}"`;
  };
  const num = (value) => (value == null ? '' : value.toFixed(2).replace('.', ','));

  const header = ['Sammlung', 'Markierung', 'Name', 'Set-Code', 'Seltenheit', 'Sprache', 'Zustand', 'Auflage', 'Anzahl', 'Preis/Stück (€)', 'Gesamt (€)', 'Preis manuell', 'Preis vom', 'Echtheits-Check', 'Notiz', 'Hinzugefügt'];
  const rows = collection.map((e) => [
    esc(collectionName(e.collectionId)), esc(MARKS[e.mark] ?? ''),
    esc(e.name), esc(e.code), esc(e.rarity), esc(LANG_NAMES[e.language]), esc(CONDITIONS[e.condition]),
    esc(EDITIONS[e.edition]), e.quantity, num(e.price), num(e.price == null ? null : entryValue(e)),
    e.priceManual ? 'Ja' : 'Nein', e.priceUpdated ? e.priceUpdated.slice(0, 10) : '',
    esc(e.auth ? `${e.auth.verdict}${e.auth.score != null ? ` (${e.auth.score} %)` : ''}` : ''), esc(e.note), e.added.slice(0, 10),
  ].join(';'));

  // BOM + Semikolon, damit Excel (deutsch) Umlaute und Spalten richtig erkennt
  downloadFile(`ygo-sammlung-${today()}.csv`, `﻿${[header.join(';'), ...rows].join('\r\n')}`, 'text/csv;charset=utf-8');
  setCollectionStatus('CSV exportiert.');
}

function exportBackup() {
  const backup = {
    app: 'ygo-scanner',
    version: 1,
    exported: new Date().toISOString(),
    collection: getCollection(),
    collections: getCollections(),
    history: getHistory(),
  };
  downloadFile(`ygo-backup-${today()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  setCollectionStatus('Backup gespeichert. Bewahre die Datei gut auf.');
}

async function importBackup(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Datei ist zu groß.');
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data?.collection;
    if (!Array.isArray(incoming)) throw new Error('Keine gültige Backup-Datei.');

    const entries = incoming.map(sanitizeEntry).filter(Boolean);
    if (!entries.length) throw new Error('Backup enthält keine Karten.');

    // Gleiche ID → überschreiben, neue ID → hinzufügen (mehrfacher Import erzeugt keine Duplikate)
    const collection = getCollection();
    const byId = new Map(collection.map((e) => [e.id, e]));
    let added = 0;
    let replaced = 0;
    entries.forEach((e) => {
      if (byId.has(e.id)) replaced++;
      else added++;
      byId.set(e.id, e);
    });

    // Sammlungs-Namen aus dem Backup übernehmen (bestehende bleiben)
    if (Array.isArray(data.collections)) {
      const known = getCollections();
      data.collections
        .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && ![WISHLIST, ALL].includes(c.id))
        .forEach((c) => {
          if (!known.some((k) => k.id === c.id)) known.push({ id: c.id.slice(0, 64), name: c.name.trim().slice(0, 40) || 'Sammlung' });
        });
      saveCollections(known);
    }

    if (Array.isArray(data.history) && !getHistory().length) {
      const validHistory = data.history
        .filter((h) => h && typeof h.date === 'string' && !Number.isNaN(Date.parse(h.date)))
        .slice(0, CONFIG.maxHistory);
      save(CONFIG.storage.history, validHistory);
      renderHistory();
    }

    saveCollection([...byId.values()]);
    setCollectionStatus(`Backup geladen: ${added} neu, ${replaced} aktualisiert.`);
  } catch (err) {
    setCollectionStatus(`Import fehlgeschlagen: ${err instanceof SyntaxError ? 'Datei ist kein gültiges JSON.' : err.message}`);
  }
}

/* ---------- Echtheits-Check (Checkliste) ---------- */

// weight: wie stark der Punkt zählt · critical: "Auffällig" hier = starker Verdacht
const AUTH_CHECKS = [
  {
    id: 'light', weight: 3, critical: true, title: 'Lichttest',
    question: 'Scheint nur wenig, gedämpftes Licht durch?',
    help: 'Halte die Taschenlampe deines Handys im dunklen Raum direkt hinter die Karte. Echte Karten lassen meist nur wenig gedämpftes Licht durch, viele Fälschungen leuchten deutlich heller. Am aussagekräftigsten im direkten Vergleich mit einer sicher echten Karte.',
  },
  {
    id: 'holo', weight: 3, critical: true, title: 'Hologramm',
    question: 'Ist unten rechts ein echtes Hologramm?',
    help: 'Offizielle Karten haben unten rechts auf der Vorderseite ein kleines quadratisches Hologramm. Beim Kippen verändert es sich sichtbar. Fehlt es, ist es nur aufgedruckt oder ein glänzender Aufkleber, ist das ein starkes Warnzeichen.',
  },
  {
    id: 'text', weight: 2, title: 'Text & Werte',
    question: 'Stimmen Name, Kartentext und Werte – ohne Fehler?',
    help: 'Vergleiche Name, Kartentext, Stufe und ATK/DEF mit den Vergleichsdaten oben (erscheinen nach der Preissuche). Rechtschreibfehler, falsche Werte, ungewohnte Schriftarten oder zu dicke Buchstaben sind typisch für Fälschungen.',
  },
  {
    id: 'back', weight: 2, title: 'Rückseite',
    question: 'Gleicht die Rückseite einer sicher echten Karte?',
    help: 'Lege eine Karte daneben, die sicher echt ist (z. B. aus einem selbst geöffneten Booster). Vergleiche Brauntöne, Wirbelmuster und Logos. Fälschungen sind oft zu hell, zu orange oder zu dunkel, und das Muster ist unscharf.',
  },
  {
    id: 'print', weight: 2, title: 'Druckqualität',
    question: 'Ist der Druck gestochen scharf?',
    help: 'Betrachte Kartenbild, Rahmen und kleine Schrift mit dem Kamera-Zoom. Sichtbare Pixel, Raster, verwaschene oder übersättigte Farben deuten auf eine Fälschung hin.',
  },
  {
    id: 'code', weight: 1, title: 'Set-Code',
    question: 'Passt der Set-Code zu Karte und Sprache?',
    help: 'Links unter dem Bild steht bei 1. Auflage bzw. Limited Edition der passende Schriftzug (Unlimited: keiner). Rechts unter dem Kartenbild steht ein Code wie LOB-DE005. Der Sprachteil muss zur Karte passen (DE = Deutsch, EN = Englisch, FR = Französisch …), und die Karte muss in diesem Set existieren – siehe Vergleichsdaten.',
  },
  {
    id: 'copyright', weight: 1, title: 'Copyright-Zeile',
    question: 'Ist die Copyright-Zeile unten vorhanden und lesbar?',
    help: 'Am unteren Rand der Vorderseite steht eine kleine Copyright-Zeile mit „KONAMI“. Bei Fälschungen fehlt sie oft oder ist unleserlich.',
  },
  {
    id: 'feel', weight: 1, title: 'Haptik',
    question: 'Fühlt sich die Karte normal an?',
    help: 'Im Vergleich zu einer echten Karte sind Fälschungen oft zu dünn, zu biegsam, zu glatt oder plastikartig oder glänzen auffällig stark.',
  },
  {
    id: 'size', weight: 1, title: 'Größe',
    question: 'Misst die Karte genau 59 × 86 mm?',
    help: 'Miss mit einem Lineal nach oder lege die Karte genau auf eine echte. Schon 1 mm Abweichung ist verdächtig.',
  },
  {
    id: 'source', weight: 1, title: 'Herkunft & Preis',
    question: 'Ist der Verkäufer seriös und der Preis plausibel?',
    help: 'Eine wertvolle Karte weit unter Marktpreis, ein Verkäufer ohne Bewertungen oder Wörter wie „Proxy“, „Custom“ oder „Orica“ in der Beschreibung sind Warnzeichen.',
  },
];

const AUTH_OPTIONS = [
  ['ok', 'Passt'],
  ['unsure', 'Unsicher'],
  ['bad', 'Auffällig'],
];

function sanitizeAuth(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.verdict !== 'string') return null;
  const pct = (v) => (Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : null);
  return {
    verdict: raw.verdict.slice(0, 60),
    level: ['good', 'warn', 'bad'].includes(raw.level) ? raw.level : null,
    score: pct(raw.score),
    coverage: pct(raw.coverage),
    date: typeof raw.date === 'string' ? raw.date.slice(0, 30) : null,
  };
}

function evaluateAuth() {
  let ok = 0;
  let bad = 0;
  let total = 0;
  let criticalBad = false;
  const failed = [];

  AUTH_CHECKS.forEach((check) => {
    total += check.weight;
    const answer = authAnswers[check.id];
    if (answer === 'ok') ok += check.weight;
    if (answer === 'bad') {
      bad += check.weight;
      failed.push(check.title);
      if (check.critical) criticalBad = true;
    }
  });

  const answered = Object.keys(authAnswers).length;
  let score = ok + bad ? Math.round((100 * ok) / (ok + bad)) : null;
  // Ein kritischer Punkt (Licht/Hologramm) wiegt schwerer als viele unauffällige
  if (criticalBad && score != null) score = Math.min(score, 25);
  const coverage = Math.round((100 * (ok + bad)) / total);

  let verdict;
  let level;
  if (!answered) {
    verdict = 'Noch nichts geprüft';
    level = null;
  } else if (criticalBad || bad >= 4) {
    verdict = 'Starker Fälschungsverdacht';
    level = 'bad';
  } else if (bad > 0) {
    verdict = 'Auffällig – genauer prüfen';
    level = 'warn';
  } else if (coverage >= 60) {
    verdict = 'Keine Hinweise auf Fälschung';
    level = 'good';
  } else {
    verdict = 'Bisher unauffällig – prüfe weitere Punkte';
    level = null;
  }

  return { answered, score, coverage, verdict, level, failed };
}

// Kurzfassung zum Speichern in der Sammlung (null, wenn nichts geprüft)
function authSummary() {
  const r = evaluateAuth();
  if (!r.answered) return null;
  return sanitizeAuth({ verdict: r.verdict, level: r.level, score: r.score, coverage: r.coverage, date: new Date().toISOString() });
}

function renderAuthList() {
  els.authList.replaceChildren();
  AUTH_CHECKS.forEach((check) => {
    const fieldset = el('fieldset', null, { class: 'auth-item' });

    const legend = el('legend');
    legend.append(el('strong', check.title), el('span', check.question));

    const options = el('div', null, { class: 'auth-options' });
    AUTH_OPTIONS.forEach(([value, label]) => {
      const id = `auth-${check.id}-${value}`;
      const input = el('input', null, {
        type: 'radio', name: `auth-${check.id}`, id, value, 'data-check': check.id, class: 'visually-hidden',
      });
      input.checked = authAnswers[check.id] === value;
      options.append(input, el('label', label, { for: id, class: `opt opt-${value}` }));
    });

    const help = el('details');
    help.append(el('summary', 'So prüfst du das'), el('p', check.help));

    fieldset.append(legend, options, help);
    const li = el('li');
    li.append(fieldset);
    els.authList.append(li);
  });
}

function renderAuthResult() {
  const r = evaluateAuth();
  const box = els.authResult;
  box.replaceChildren();
  box.dataset.level = r.level ?? 'none';

  box.append(el('strong', r.verdict, { class: 'auth-verdict' }));

  const progress = `${r.answered} von ${AUTH_CHECKS.length} Punkten beantwortet · ${r.coverage} % abgedeckt`;
  box.append(el('small', r.score != null ? `Echtheits-Score ${r.score} % · ${progress}` : progress));

  const meter = el('div', null, { class: 'auth-meter', role: 'presentation' });
  const fill = el('span');
  fill.style.width = `${r.coverage}%`; // per CSSOM erlaubt, auch mit strenger Sicherheitsregel
  meter.append(fill);
  box.append(meter);

  if (r.failed.length) box.append(el('p', `Auffällig: ${r.failed.join(', ')}`));

  if (lastPhoto?.suspicious?.length) {
    box.append(el('p', `Hinweis aus der Fotoanalyse: ${lastPhoto.suspicious.join(' ')}`));
  }

  if (r.answered) {
    box.append(el('p', lastLookup
      ? 'Wird beim Hinzufügen zur Sammlung mitgespeichert.'
      : 'Suche zuerst den Preis der Karte, um das Ergebnis mit ihr zu speichern.', { class: 'hint' }));
  }

  box.append(el('p', 'Keine Garantie: Bei wertvollen Karten lohnt sich eine professionelle Prüfung (Grading-Service).', { class: 'hint' }));
  els.authReset.disabled = !r.answered;
}

function resetAuth() {
  authAnswers = {};
  renderAuthList();
  renderAuthResult();
}

// Vergleichsdaten der gewählten Karte (offizieller Text, Werte, Ausgabe)
function setRefCard(card, print, lang) {
  if (refCard && refCard.name !== card.name) resetAuth(); // andere Karte → neue Prüfung
  refCard = { ...card, print, lang };

  const box = els.authReference;
  box.replaceChildren();
  box.append(el('strong', `Vergleichsdaten: ${card.name}`));
  const meta = cardMeta(card);
  if (meta) box.append(el('small', meta));
  if (print) box.append(el('small', `Ausgabe: ${print.set_code} · ${print.set_name} · ${print.set_rarity}`));

  if (card.desc) {
    const details = el('details');
    details.append(el('summary', 'Offizieller Kartentext'), el('p', card.desc, { class: 'card-desc' }));
    box.append(details);
  }

  if (Array.isArray(card.card_sets) && card.card_sets.length) {
    const details = el('details');
    details.append(el('summary', `Erschienen in ${card.card_sets.length} Ausgabe${card.card_sets.length === 1 ? '' : 'n'}`));
    const list = el('ul', null, { class: 'set-list' });
    card.card_sets.slice(0, 40).forEach((s) => list.append(el('li', `${s.set_code} · ${s.set_rarity} · ${s.set_name}`)));
    details.append(list);
    box.append(details);
  }

  if (lang !== 'EN') {
    box.append(el('small', 'Set-Codes werden von der Datenbank auf Englisch geführt (z. B. -EN statt -DE).', { class: 'hint' }));
  }
  box.hidden = false;
  renderAuthResult();
  markNews('echtheit');
}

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
    els.updateText.textContent = `Neue Version ${latest} verfügbar (du hast ${APP_VERSION})`;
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
  return { undo, total };
}

function seriesAdd() {
  if (!seriesArmed || !lastLookup) return;
  seriesArmed = false;
  const { undo, total } = addToCollection({ ...lastLookup, auth: authSummary() });
  seriesCount += 1;
  updateSeriesInfo();
  markNews('sammlung');
  navigator.vibrate?.([30, 40, 30]);
  showToast(`✓ ${lastLookup.name} → ${collectionName(els.seriesTarget.value)}${total > 1 ? ` (jetzt ${total}×)` : ''}`, () => {
    undo();
    seriesCount = Math.max(0, seriesCount - 1);
    updateSeriesInfo();
  });
}

/* ---------- Decks & Bannliste ---------- */

const DECK_LIMITS = { main: [40, 60], extra: [0, 15], side: [0, 15] };
const BAN_LIMIT = { Forbidden: 0, Limited: 1, 'Semi-Limited': 2 };
const BAN_LABEL = { Forbidden: 'Verboten', Limited: 'Limitiert', 'Semi-Limited': 'Semi-limitiert' };
const EXTRA_FRAMES = ['fusion', 'synchro', 'xyz', 'link', 'fusion_pendulum', 'synchro_pendulum', 'xyz_pendulum'];
const PART_NAMES = { main: 'Main', extra: 'Extra', side: 'Side' };

let currentDeckId = null;
let banlist = null; // { updated, dbDate, cards: { id: { name, status } } }

const isExtraCard = (card) => EXTRA_FRAMES.includes(card.frameType)
  || /fusion|synchro|xyz|link/i.test(card.type ?? '');

// Nur das Nötigste einer Karte im Deck speichern
function deckCardFromApi(card) {
  return {
    id: card.id,
    name: card.name,
    type: card.type ?? '',
    extra: isExtraCard(card),
    price: toPrice(card.card_prices?.[0]?.cardmarket_price),
  };
}

function sanitizeDeckCard(raw) {
  if (!raw || !Number.isInteger(raw.id)) return null;
  return {
    id: raw.id,
    name: String(raw.name ?? `Karte ${raw.id}`).slice(0, 120),
    type: String(raw.type ?? '').slice(0, 60),
    extra: Boolean(raw.extra),
    price: toPrice(raw.price),
    qty: clamp(Number.parseInt(raw.qty, 10) || 1, 1, 3),
  };
}

function sanitizeDeck(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const part = (list) => (Array.isArray(list) ? list.map(sanitizeDeckCard).filter(Boolean) : []);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : newId(),
    name: String(raw.name ?? 'Deck').trim().slice(0, 60) || 'Deck',
    main: part(raw.main),
    extra: part(raw.extra),
    side: part(raw.side),
    updated: typeof raw.updated === 'string' ? raw.updated : new Date().toISOString(),
  };
}

function getDecks() {
  const data = load(CONFIG.storage.decks, []);
  return Array.isArray(data) ? data.map(sanitizeDeck).filter(Boolean) : [];
}

function saveDecks(decks) {
  save(CONFIG.storage.decks, decks);
}

function updateDeck(id, change) {
  const decks = getDecks();
  const deck = decks.find((d) => d.id === id);
  if (!deck) return null;
  change(deck);
  deck.updated = new Date().toISOString();
  saveDecks(decks);
  return deck;
}

const partCount = (list) => list.reduce((sum, c) => sum + c.qty, 0);

function banStatus(id) {
  return banlist?.cards?.[id]?.status ?? null;
}

/* Bannliste laden (einmal am Tag aktualisieren) */

async function loadBanlist(force = false) {
  const cached = load(CONFIG.storage.banlist, null);
  if (cached?.cards) banlist = cached;
  const fresh = cached?.updated && Date.now() - Date.parse(cached.updated) < 24 * 3600e3;
  if (fresh && !force) return banlist;
  try {
    const lang = els.language.value;
    let json = API_LANG[lang] ? await apiGet('cardinfo.php', { banlist: 'tcg', language: API_LANG[lang] }) : null;
    if (!json?.data?.length) json = await apiGet('cardinfo.php', { banlist: 'tcg' });
    if (!json?.data?.length) return banlist;
    const version = await apiGet('checkDBVer.php', {}).catch(() => null);
    const cards = {};
    json.data.forEach((c) => {
      const status = c.banlist_info?.ban_tcg;
      if (BAN_LIMIT[status] !== undefined) cards[c.id] = { name: c.name, status };
    });
    banlist = {
      updated: new Date().toISOString(),
      dbDate: Array.isArray(version) ? version[0]?.last_update ?? null : null,
      cards,
    };
    save(CONFIG.storage.banlist, banlist);
  } catch (err) {
    console.warn('Bannliste nicht geladen', err);
  }
  return banlist;
}

function renderBanlist() {
  if (!banlist) {
    els.banlistInfo.textContent = navigator.onLine ? 'Bannliste wird geladen…' : 'Keine Internetverbindung – Bannliste nicht verfügbar.';
    els.banlistGroups.replaceChildren();
    return;
  }
  const fmt = new Intl.DateTimeFormat('de-LU', { dateStyle: 'medium' });
  const date = banlist.dbDate ? fmt.format(new Date(banlist.dbDate.replace(' ', 'T'))) : null;
  els.banlistInfo.textContent = `Offizielle TCG-Liste (gilt für Europa). ${Object.keys(banlist.cards).length} Karten`
    + (date ? ` · Datenbank-Stand ${date}` : '') + '.';

  const query = els.banlistSearch.value.trim().toLowerCase();
  els.banlistGroups.replaceChildren();
  Object.keys(BAN_LIMIT).forEach((status) => {
    const names = Object.values(banlist.cards)
      .filter((c) => c.status === status && (!query || c.name.toLowerCase().includes(query)))
      .map((c) => c.name)
      .sort((a, b) => a.localeCompare(b, 'de'));
    const group = el('details', null, { class: `ban-group ban-${status.toLowerCase()}` });
    if (query || status === 'Forbidden') group.open = true;
    group.append(el('summary', `${BAN_LABEL[status]} (max. ${BAN_LIMIT[status]}) – ${names.length}`));
    const list = el('ul');
    names.forEach((n) => list.append(el('li', n)));
    if (!names.length) list.append(el('li', 'Keine Treffer.', { class: 'empty' }));
    group.append(list);
    els.banlistGroups.append(group);
  });
}

/* Prüfung der Deck-Regeln */

function checkDeck(deck) {
  const warnings = [];
  const [minMain, maxMain] = DECK_LIMITS.main;
  const main = partCount(deck.main);
  const extra = partCount(deck.extra);
  const side = partCount(deck.side);
  if (main < minMain) warnings.push(`Main-Deck: ${main} Karten – mindestens ${minMain} nötig.`);
  if (main > maxMain) warnings.push(`Main-Deck: ${main} Karten – höchstens ${maxMain} erlaubt.`);
  if (extra > DECK_LIMITS.extra[1]) warnings.push(`Extra-Deck: ${extra} Karten – höchstens 15 erlaubt.`);
  if (side > DECK_LIMITS.side[1]) warnings.push(`Side-Deck: ${side} Karten – höchstens 15 erlaubt.`);

  const totals = new Map();
  ['main', 'extra', 'side'].forEach((part) => deck[part].forEach((c) => {
    const t = totals.get(c.id) ?? { name: c.name, qty: 0 };
    t.qty += c.qty;
    totals.set(c.id, t);
  }));
  totals.forEach((t, id) => {
    const status = banStatus(id);
    const limit = BAN_LIMIT[status] ?? 3;
    if (t.qty > limit) {
      warnings.push(status
        ? `${t.name}: ${t.qty}× – ${BAN_LABEL[status]}, erlaubt ${limit}.`
        : `${t.name}: ${t.qty}× – höchstens 3 pro Karte.`);
    }
  });
  deck.main.filter((c) => c.extra).forEach((c) => warnings.push(`${c.name} gehört ins Extra-Deck.`));
  deck.extra.filter((c) => !c.extra).forEach((c) => warnings.push(`${c.name} gehört nicht ins Extra-Deck.`));
  return { warnings, main, extra, side, legal: warnings.length === 0 };
}

/* Abgleich mit der Sammlung */

// Zählt über alle Sammlungen – ohne Wunschliste und ohne Karten "zu verkaufen"
function ownedCount(card, collection) {
  const name = normalizeName(card.name);
  return collection
    .filter((e) => e.collectionId !== WISHLIST && e.mark !== 'sell')
    .filter((e) => (e.cardId != null ? e.cardId === card.id : normalizeName(e.name) === name))
    .reduce((sum, e) => sum + e.quantity, 0);
}

function missingCards(deck) {
  const collection = getCollection();
  const needed = new Map();
  ['main', 'extra', 'side'].forEach((part) => deck[part].forEach((c) => {
    const n = needed.get(c.id) ?? { ...c, qty: 0 };
    n.qty += c.qty;
    needed.set(c.id, n);
  }));
  return [...needed.values()]
    .map((c) => ({ ...c, owned: ownedCount(c, collection), missing: Math.max(0, c.qty - ownedCount(c, collection)) }))
    .filter((c) => c.missing > 0);
}

// Fehlende Karten eines Decks auf die Wunschliste (nur was dort noch nicht steht)
function addMissingToWishlist() {
  const deck = getDecks().find((d) => d.id === currentDeckId);
  if (!deck) return;
  const collection = getCollection();
  let added = 0;
  missingCards(deck).forEach((c) => {
    const card = { name: c.name, cardId: c.id };
    const wished = collection
      .filter((e) => e.collectionId === WISHLIST && sameCard(e, card))
      .reduce((sum, e) => sum + e.quantity, 0);
    const qty = c.missing - wished;
    if (qty <= 0) return;
    mergeInto(collection, sanitizeEntry({
      id: newId(), name: c.name, cardId: c.id, quantity: qty, price: c.price,
      language: els.language.value, condition: 'NM', collectionId: WISHLIST, note: `für Deck „${deck.name}“`,
    }));
    added += qty;
  });
  saveCollection(collection);
  showToast(added ? `★ ${added} Karte${added === 1 ? '' : 'n'} auf die Wunschliste gesetzt` : 'Alles schon auf der Wunschliste.');
  if (added) markNews('sammlung');
}

/* Ansichten */

function showDeckView(view) {
  const banView = view === 'banlist';
  els.viewDecks.setAttribute('aria-pressed', String(!banView));
  els.viewBanlist.setAttribute('aria-pressed', String(banView));
  els.banlistView.hidden = !banView;
  els.deckListView.hidden = banView || Boolean(currentDeckId);
  els.deckEditor.hidden = banView || !currentDeckId;
  if (banView) {
    renderBanlist();
    loadBanlist().then(renderBanlist);
  }
}

function renderDeckList() {
  const decks = getDecks().sort((a, b) => b.updated.localeCompare(a.updated));
  els.deckList.replaceChildren();
  if (!decks.length) {
    els.deckList.append(el('li', 'Noch keine Decks. Lege eins an oder importiere eine .ydk-Datei.', { class: 'empty' }));
    return;
  }
  decks.forEach((deck) => {
    const check = checkDeck(deck);
    const missing = missingCards(deck).reduce((sum, c) => sum + c.missing, 0);
    const button = el('button', null, { type: 'button', class: 'deck-item', 'data-deck': deck.id });
    button.append(
      el('strong', deck.name),
      el('small', `Main ${check.main} · Extra ${check.extra} · Side ${check.side}`),
      el('span', check.legal ? '✓ regelkonform' : `⚠ ${check.warnings.length} Hinweis${check.warnings.length === 1 ? '' : 'e'}`,
        { class: check.legal ? 'ok' : 'warn' }),
      el('small', missing ? `${missing} Karte${missing === 1 ? '' : 'n'} fehlen dir noch` : 'Alle Karten in deiner Sammlung'),
    );
    const li = el('li');
    li.append(button);
    els.deckList.append(li);
  });
}

function renderDeckPart(list, part, deck, collection) {
  const target = { main: els.deckMain, extra: els.deckExtra, side: els.deckSide }[part];
  target.replaceChildren();
  if (!list.length) {
    target.append(el('li', 'Leer', { class: 'empty' }));
    return;
  }
  [...list].sort((a, b) => a.name.localeCompare(b.name, 'de')).forEach((c) => {
    const li = el('li', null, { class: 'deck-card' });
    const info = el('div', null, { class: 'deck-card-info' });
    info.append(el('strong', c.name));
    const status = banStatus(c.id);
    const owned = ownedCount(c, collection);
    const meta = [c.type, `${owned}× in Sammlung`].filter(Boolean).join(' · ');
    info.append(el('small', meta));
    if (status) info.append(el('span', BAN_LABEL[status], { class: `ban-badge ban-${status.toLowerCase()}` }));

    const move = part === 'side' ? (c.extra ? 'extra' : 'main') : 'side';
    const actions = el('div', null, { class: 'deck-card-actions' });
    actions.append(
      el('button', '−', { type: 'button', 'data-act': 'dec', 'data-part': part, 'data-id': String(c.id), 'aria-label': `${c.name} entfernen` }),
      el('span', `${c.qty}×`, { class: 'qty' }),
      el('button', '+', { type: 'button', 'data-act': 'inc', 'data-part': part, 'data-id': String(c.id), 'aria-label': `${c.name} hinzufügen` }),
      el('button', `→ ${PART_NAMES[move]}`, { type: 'button', 'data-act': 'move', 'data-part': part, 'data-to': move, 'data-id': String(c.id) }),
    );
    li.append(info, actions);
    target.append(li);
  });
}

function renderDeckEditor() {
  const deck = getDecks().find((d) => d.id === currentDeckId);
  if (!deck) {
    currentDeckId = null;
    showDeckView('decks');
    renderDeckList();
    return;
  }
  if (document.activeElement !== els.deckName) els.deckName.value = deck.name;
  const check = checkDeck(deck);
  els.countMain.textContent = check.main;
  els.countExtra.textContent = check.extra;
  els.countSide.textContent = check.side;
  els.deckStats.replaceChildren(
    el('span', check.legal ? '✓ Regelkonform (TCG)' : '⚠ Noch nicht regelkonform', { class: check.legal ? 'ok' : 'warn' }),
    el('small', `Main ${check.main}/40–60 · Extra ${check.extra}/15 · Side ${check.side}/15`),
  );
  els.deckWarnings.replaceChildren(...check.warnings.map((w) => el('li', w)));

  const collection = getCollection();
  renderDeckPart(deck.main, 'main', deck, collection);
  renderDeckPart(deck.extra, 'extra', deck, collection);
  renderDeckPart(deck.side, 'side', deck, collection);

  // Fehlende Karten mit geschätzten Kosten
  const missing = missingCards(deck);
  els.deckMissing.replaceChildren();
  if (!missing.length) {
    els.deckMissing.append(el('p', 'Du besitzt alle Karten für dieses Deck. 🎉', { class: 'ok' }));
  } else {
    const cost = missing.reduce((sum, c) => sum + (c.price ?? 0) * c.missing, 0);
    const unknown = missing.some((c) => c.price == null);
    const details = el('details');
    details.append(el('summary', `Dir fehlen ${missing.reduce((s, c) => s + c.missing, 0)} Karten · ca. ${euro.format(cost)}${unknown ? '+' : ''}`));
    const list = el('ul');
    missing.sort((a, b) => a.name.localeCompare(b.name, 'de')).forEach((c) => {
      list.append(el('li', `${c.missing}× ${c.name} – ${c.price != null ? euro.format(c.price * c.missing) : 'Preis unbekannt'} (hast ${c.owned})`));
    });
    details.append(list, el('p', 'Cardmarket-Durchschnittspreise beim Hinzufügen; tatsächliche Preise je nach Ausgabe und Zustand.', { class: 'hint' }));
    els.deckMissing.append(details);
  }
}

function openDeck(id) {
  currentDeckId = id;
  els.deckSearchResults.replaceChildren();
  els.deckSearch.value = '';
  showDeckView('decks');
  renderDeckEditor();
  window.scrollTo(0, 0);
}

function closeDeck() {
  currentDeckId = null;
  showDeckView('decks');
  renderDeckList();
}

function createDeck(name = 'Neues Deck') {
  const deck = sanitizeDeck({ id: newId(), name, main: [], extra: [], side: [] });
  saveDecks([deck, ...getDecks()]);
  return deck;
}

// Karte einem Deck hinzufügen; Extra-Deck-Monster landen automatisch im Extra-Deck
function addCardToDeck(deckId, card, part = null) {
  const item = card.qty ? card : { ...card, qty: 1 };
  let message = '';
  updateDeck(deckId, (deck) => {
    const target = part ?? (item.extra ? 'extra' : 'main');
    const existing = deck[target].find((c) => c.id === item.id);
    const total = ['main', 'extra', 'side'].reduce((s, p) => s + (deck[p].find((c) => c.id === item.id)?.qty ?? 0), 0);
    const limit = BAN_LIMIT[banStatus(item.id)] ?? 3;
    if (total >= 3) {
      message = `${item.name}: schon 3× im Deck.`;
      return;
    }
    if (existing) existing.qty += 1;
    else deck[target].push({ ...item, qty: 1 });
    message = `${item.name} → ${PART_NAMES[target]}-Deck`
      + (total + 1 > limit ? ` (⚠ ${BAN_LABEL[banStatus(item.id)]}: max. ${limit})` : '');
  });
  return message;
}

function changeDeckCard(part, id, action, to) {
  updateDeck(currentDeckId, (deck) => {
    const card = deck[part].find((c) => c.id === id);
    if (!card) return;
    if (action === 'inc') {
      const total = ['main', 'extra', 'side'].reduce((s, p) => s + (deck[p].find((c) => c.id === id)?.qty ?? 0), 0);
      if (total < 3) card.qty += 1;
      else showToast(`${card.name}: höchstens 3 pro Deck.`);
    } else if (action === 'dec') {
      card.qty -= 1;
      if (card.qty < 1) deck[part] = deck[part].filter((c) => c.id !== id);
    } else if (action === 'move') {
      card.qty -= 1;
      if (card.qty < 1) deck[part] = deck[part].filter((c) => c.id !== id);
      const dest = deck[to].find((c) => c.id === id);
      if (dest) dest.qty += 1;
      else deck[to].push({ ...card, qty: 1 });
    }
  });
  renderDeckEditor();
}

async function searchDeckCards(event) {
  event.preventDefault();
  const query = els.deckSearch.value.trim();
  if (query.length < 2) return;
  els.deckSearchResults.replaceChildren(el('li', 'Suche…', { class: 'empty' }));
  try {
    const lang = els.language.value;
    let cards = await fetchCards(query, lang);
    if (!cards.length && API_LANG[lang]) cards = await fetchCards(query, 'EN');
    cards = rankCards(cards, query, null).slice(0, 15);
    els.deckSearchResults.replaceChildren();
    if (!cards.length) {
      els.deckSearchResults.append(el('li', `Keine Karte zu „${query}“ gefunden.`, { class: 'empty' }));
      return;
    }
    cards.forEach((card) => {
      const item = deckCardFromApi(card);
      const li = el('li', null, { class: 'deck-result' });
      const info = el('div', null, { class: 'deck-card-info' });
      info.append(el('strong', card.name), el('small', cardMeta(card)));
      const status = banStatus(card.id);
      if (status) info.append(el('span', BAN_LABEL[status], { class: `ban-badge ban-${status.toLowerCase()}` }));
      const actions = el('div', null, { class: 'deck-card-actions' });
      const mainPart = item.extra ? 'extra' : 'main';
      [[mainPart, `+ ${PART_NAMES[mainPart]}`], ['side', '+ Side']].forEach(([part, label]) => {
        const button = el('button', label, { type: 'button' });
        button.addEventListener('click', () => {
          showToast(addCardToDeck(currentDeckId, item, part));
          renderDeckEditor();
        });
        actions.append(button);
      });
      li.append(info, actions);
      els.deckSearchResults.append(li);
    });
  } catch (err) {
    els.deckSearchResults.replaceChildren(el('li', `Suche fehlgeschlagen: ${err.message}`, { class: 'empty' }));
  }
}

/* .ydk – das übliche Deck-Format (Kartennummern, eine pro Zeile) */

function exportYdk() {
  const deck = getDecks().find((d) => d.id === currentDeckId);
  if (!deck) return;
  const ids = (list) => list.flatMap((c) => Array(c.qty).fill(c.id));
  const text = ['#created by YGO Scanner', '#main', ...ids(deck.main), '#extra', ...ids(deck.extra), '!side', ...ids(deck.side), ''].join('\n');
  const file = `${deck.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'deck'}.ydk`;
  downloadFile(file, text, 'text/plain');
}

// Karten-Daten in kleinen Gruppen laden (API-Limit 20 Anfragen/Sekunde)
async function cardsByIdsThrottled(ids, lang, onProgress) {
  const result = new Map();
  for (let i = 0; i < ids.length; i += 8) {
    const chunk = ids.slice(i, i + 8);
    const cards = await cardsByIds(chunk, lang);
    cards.forEach((c) => result.set(c.id, c));
    onProgress?.(Math.min(ids.length, i + 8), ids.length);
    if (i + 8 < ids.length) await sleep(600);
  }
  return result;
}

async function importYdk(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 200 * 1024) throw new Error('Datei ist zu groß.');
    const parts = { main: [], extra: [], side: [] };
    let part = 'main';
    (await file.text()).split(/\r?\n/).forEach((raw) => {
      const line = raw.trim();
      if (/^#main/i.test(line)) part = 'main';
      else if (/^#extra/i.test(line)) part = 'extra';
      else if (/^!side/i.test(line)) part = 'side';
      else if (/^\d{1,10}$/.test(line)) parts[part].push(Number(line));
    });
    const all = [...new Set([...parts.main, ...parts.extra, ...parts.side])];
    if (!all.length) throw new Error('Keine Karten in der Datei gefunden.');

    const cards = await cardsByIdsThrottled(all, els.language.value, (done, total) => {
      els.deckListStatus.textContent = `Lade Karten… ${done}/${total}`;
    });
    const build = (ids) => {
      const map = new Map();
      ids.forEach((id) => {
        const card = cards.get(id);
        const item = map.get(id) ?? (card ? deckCardFromApi(card) : { id, name: `Unbekannte Karte ${id}`, type: '', extra: false, price: null });
        item.qty = (item.qty ?? 0) + 1;
        map.set(id, item);
      });
      return [...map.values()].map(sanitizeDeckCard).filter(Boolean);
    };
    const deck = sanitizeDeck({
      id: newId(),
      name: file.name.replace(/\.ydk$/i, '').slice(0, 60) || 'Importiertes Deck',
      main: build(parts.main),
      extra: build(parts.extra),
      side: build(parts.side),
    });
    saveDecks([deck, ...getDecks()]);
    const unknown = all.filter((id) => !cards.has(id)).length;
    els.deckListStatus.textContent = `„${deck.name}“ importiert${unknown ? ` – ${unknown} Karte(n) unbekannt` : ''}.`;
    renderDeckList();
  } catch (err) {
    els.deckListStatus.textContent = `Import fehlgeschlagen: ${err.message}`;
  }
}

/* Aus der Preissuche heraus einem Deck hinzufügen */

function openDeckPicker() {
  if (!lastCard) return;
  const item = deckCardFromApi(lastCard);
  els.deckPickCard.textContent = item.name;
  els.deckPickList.replaceChildren();
  const decks = getDecks().sort((a, b) => b.updated.localeCompare(a.updated));
  if (!decks.length) els.deckPickList.append(el('li', 'Noch keine Decks – lege unten eins an.', { class: 'empty' }));
  decks.forEach((deck) => {
    const button = el('button', `${deck.name} (Main ${partCount(deck.main)})`, { type: 'button' });
    button.addEventListener('click', () => {
      showToast(addCardToDeck(deck.id, item));
      els.deckPickDialog.close();
      markNews('decks');
    });
    const li = el('li');
    li.append(button);
    els.deckPickList.append(li);
  });
  els.deckPickNew.onclick = () => {
    const deck = createDeck();
    showToast(addCardToDeck(deck.id, item));
    els.deckPickDialog.close();
    markNews('decks');
  };
  els.deckPickDialog.showModal();
}

function initDecks() {
  els.viewDecks.addEventListener('click', () => showDeckView('decks'));
  els.viewBanlist.addEventListener('click', () => showDeckView('banlist'));
  els.newDeck.addEventListener('click', () => openDeck(createDeck().id));
  els.importYdk.addEventListener('change', importYdk);
  els.deckList.addEventListener('click', (event) => {
    const item = event.target.closest('[data-deck]');
    if (item) openDeck(item.dataset.deck);
  });
  els.deckBack.addEventListener('click', closeDeck);
  els.deckName.addEventListener('change', () => {
    updateDeck(currentDeckId, (deck) => { deck.name = els.deckName.value.trim().slice(0, 60) || 'Deck'; });
  });
  els.deckSearchForm.addEventListener('submit', searchDeckCards);
  [els.deckMain, els.deckExtra, els.deckSide].forEach((list) => list.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    if (button) changeDeckCard(button.dataset.part, Number(button.dataset.id), button.dataset.act, button.dataset.to);
  }));
  els.exportYdk.addEventListener('click', exportYdk);
  els.missingToWishlist.addEventListener('click', addMissingToWishlist);
  els.deleteDeck.addEventListener('click', () => {
    const deck = getDecks().find((d) => d.id === currentDeckId);
    if (!deck || !window.confirm(`Deck „${deck.name}“ löschen?`)) return;
    saveDecks(getDecks().filter((d) => d.id !== deck.id));
    closeDeck();
  });
  els.banlistSearch.addEventListener('input', renderBanlist);
  els.addToDeck.addEventListener('click', openDeckPicker);
  els.deckPickCancel.addEventListener('click', () => els.deckPickDialog.close());
  els.deckPickDialog.addEventListener('click', (event) => {
    if (event.target === els.deckPickDialog) els.deckPickDialog.close();
  });

  // Bannliste im Hintergrund laden (für Hinweise in Decks und Suche)
  loadBanlist().then(() => {
    if (currentDeckId) renderDeckEditor();
    else renderDeckList();
  });
  renderDeckList();
  showDeckView('decks');
}

/* ---------- Menü (Tabs) ---------- */

const TABS = ['scan', 'preis', 'echtheit', 'sammlung', 'decks', 'mehr'];

function showTab(name, { push = true } = {}) {
  if (!TABS.includes(name)) name = 'scan';
  TABS.forEach((tab) => {
    const active = tab === name;
    $(`panel-${tab}`).hidden = !active;
    $(`tab-${tab}`).setAttribute('aria-selected', String(active));
  });
  $(`tab-${name}`).classList.remove('has-news');
  if (name !== 'scan' && stream && !busy) stopCamera(); // Kamera & Licht aus, spart Akku
  window.scrollTo(0, 0);
  // Zurück-Taste (auch in der Android-App) springt zum vorherigen Bereich
  if (push && location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
}

// Punkt am Tab: dort gibt es etwas Neues (z. B. Preis nach einem Scan)
function markNews(name) {
  if ($(`panel-${name}`)?.hidden) $(`tab-${name}`)?.classList.add('has-news');
}

function initTabs() {
  document.querySelector('.tabbar').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-tab]');
    if (tab) showTab(tab.dataset.tab);
  });
  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-goto]');
    if (link) showTab(link.dataset.goto);
  });
  window.addEventListener('popstate', () => showTab(location.hash.slice(1), { push: false }));
  showTab(location.hash.slice(1), { push: false });
}

/* ---------- Theme ---------- */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  els.themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#10131c' : '#f4f5f8');
}

function initTheme() {
  const stored = load(CONFIG.storage.theme, null);
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  applyTheme(stored ?? (prefersDark ? 'dark' : 'light'));
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  save(CONFIG.storage.theme, next);
}

/* ---------- Umgebungsprüfung & PWA ---------- */

async function checkEnvironment() {
  const problems = [];
  const missing = Object.entries(els).filter(([, node]) => !node).map(([key]) => key);

  if (missing.length) problems.push(`Fehlende Elemente: ${missing.join(', ')}`);
  if (!window.isSecureContext) problems.push('kein HTTPS (Kamera gesperrt)');
  if (!navigator.mediaDevices?.getUserMedia) problems.push('keine Kamera-API');

  try {
    localStorage.setItem('ygo.test', '1');
    localStorage.removeItem('ygo.test');
  } catch {
    problems.push('Historie kann nicht gespeichert werden');
  }

  let offline = false;
  if ('serviceWorker' in navigator && window.isSecureContext && !IS_NATIVE) { // App bringt alles selbst mit
    try {
      await navigator.serviceWorker.register('sw.js');
      offline = true;
    } catch {
      /* sw.js fehlt noch – App funktioniert online trotzdem */
    }
  }

  els.securityStatus.textContent = problems.length
    ? `Systemprüfung: ${problems.join(' · ')}`
    : `Systemprüfung OK${offline ? ' · Offline bereit' : ''}`;

  return missing.length === 0;
}

/* ---------- Start ---------- */

async function init() {
  if (!(await checkEnvironment())) return; // HTML unvollständig – nichts verbinden

  initTheme();
  initTabs();
  initDecks();
  checkForUpdate();
  els.seriesMode.checked = Boolean(load(CONFIG.storage.series, false));
  updateSeriesInfo();
  els.seriesMode.addEventListener('change', () => {
    save(CONFIG.storage.series, seriesOn());
    seriesCount = 0;
    updateSeriesInfo();
  });
  if (!IS_NATIVE && /Android/i.test(navigator.userAgent)) {
    els.appDownload.href = APK_URL;
    els.appDownload.hidden = false;
  }
  renderHistory();
  renderCollection();
  renderAuthList();
  renderAuthResult();

  // Echtheits-Check
  els.authList.addEventListener('change', (event) => {
    const input = event.target.closest('input[data-check]');
    if (!input) return;
    authAnswers[input.dataset.check] = input.value;
    renderAuthResult();
  });
  els.authReset.addEventListener('click', () => {
    resetAuth();
    els.authList.querySelector('input')?.focus();
  });

  // Sammlung
  els.addFromPrice.addEventListener('click', () => {
    if (lastLookup) openCardDialog({ ...lastLookup, auth: authSummary() });
  });
  els.addManual.addEventListener('click', () => openCardDialog({ name: els.cardName.value.trim() }));
  els.collectionSearch.addEventListener('input', renderCollection);
  els.filterLanguage.addEventListener('change', renderCollection);
  els.sortCollection.addEventListener('change', renderCollection);
  els.collectionList.addEventListener('click', handleCollectionClick);
  els.collectionSelect.addEventListener('change', () => {
    activeCollection = els.collectionSelect.value;
    save(CONFIG.storage.activeCollection, activeCollection);
    els.collectionMenuBox.hidden = true;
    renderCollection();
  });
  els.collectionMenu.addEventListener('click', () => {
    els.collectionMenuBox.hidden = !els.collectionMenuBox.hidden;
    els.collectionMenu.setAttribute('aria-expanded', String(!els.collectionMenuBox.hidden));
  });
  els.collNew.addEventListener('click', () => openCollDialog('new'));
  els.collRename.addEventListener('click', () => openCollDialog('rename'));
  els.collDelete.addEventListener('click', deleteActiveCollection);
  els.collForm.addEventListener('submit', handleCollSubmit);
  els.collCancel.addEventListener('click', () => els.collDialog.close());
  els.moveForm.addEventListener('submit', handleMove);
  els.moveCancel.addEventListener('click', () => els.moveDialog.close());
  els.filterMark.addEventListener('change', renderCollection);
  els.filterEdition.addEventListener('change', renderCollection);
  els.shareList.addEventListener('click', shareList);
  els.seriesTarget.addEventListener('change', () => save(CONFIG.storage.target, els.seriesTarget.value));
  els.updatePrices.addEventListener('click', updateAllPrices);
  els.exportCsv.addEventListener('click', exportCsv);
  els.exportBackup.addEventListener('click', exportBackup);
  els.importBackup.addEventListener('change', importBackup);
  els.cardForm.addEventListener('submit', handleCardSubmit);
  els.cancelDialog.addEventListener('click', closeCardDialog);
  els.cardDialog.addEventListener('close', () => { editingId = null; });
  // Tippen auf den abgedunkelten Hintergrund schließt den Dialog
  els.cardDialog.addEventListener('click', (event) => {
    if (event.target === els.cardDialog) closeCardDialog();
  });

  // Änderungen aus einem anderen Tab übernehmen
  window.addEventListener('storage', (event) => {
    if (event.key === CONFIG.storage.collection) renderCollection();
    if (event.key === CONFIG.storage.history) renderHistory();
  });

  els.startCamera.addEventListener('click', toggleCamera);
  els.torchButton.addEventListener('click', toggleTorch);
  els.cameraSelect.addEventListener('change', switchCamera);
  els.exposureSlider.addEventListener('input', onExposureInput);
  els.exposureAuto.addEventListener('click', resetExposure);
  els.camera.addEventListener('loadedmetadata', setupTorch); // Fähigkeiten erst nach Start bekannt
  els.scanButton.addEventListener('click', handleScan);
  els.imageInput.addEventListener('change', handleUpload);
  els.imageInput.addEventListener('click', warmUp); // Datei-Dialog offen → schon mal laden
  els.priceForm.addEventListener('submit', handlePriceSubmit);
  els.priceResult.addEventListener('click', handlePriceResultClick);
  els.cardName.addEventListener('input', () => { lastSetCode = null; scanHints = null; seriesArmed = false; });
  els.clearHistory.addEventListener('click', clearHistory);
  els.themeButton.addEventListener('click', toggleTheme);

  // Kamera freigeben, wenn die App in den Hintergrund geht
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && stream) stopCamera();
  });
}

init();
