'use strict';

/* =========================================================
   YGO Scanner – js/core.js
   Grundlagen: Elemente, Einstellungen, Zustand, Hilfsfunktionen
   Alle Dateien teilen sich einen gemeinsamen Bereich und werden
   in fester Reihenfolge geladen (siehe index.html).
   ========================================================= */

const $ = (id) => document.getElementById(id);

// Läuft die App als installierte Android-App (Capacitor) statt im Browser?
const IS_NATIVE = Boolean(window.Capacitor?.isNativePlatform?.());
const APK_URL = 'https://github.com/lilsinseyy/ygo-scanner/releases/download/android-latest/ygo-scanner.apk';
const RELEASE_API = 'https://api.github.com/repos/lilsinseyy/ygo-scanner/releases/tags/android-latest';
const APP_VERSION = '1.44.0'; // immer zusammen mit VERSION in sw.js ändern

const els = {
  camera: $('camera'),
  cameraWrap: $('cameraWrap'),
  cameraPlaceholder: $('cameraPlaceholder'),
  startCameraLabel: $('startCameraLabel'),
  lastScanImg: $('lastScanImg'),
  placeholderText: $('placeholderText'),
  placeholderSub: $('placeholderSub'),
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
  backupStatus: $('backupStatus'),
  backupNow: $('backupNow'),
  backupRestoreFile: $('backupRestoreFile'),
  autoDocsRow: $('autoDocsRow'),
  autoDocs: $('autoDocs'),
  autoDocsStatus: $('autoDocsStatus'),
  snapshotList: $('snapshotList'),
  backupReminder: $('backupReminder'),
  backupReminderText: $('backupReminderText'),
  backupReminderButton: $('backupReminderButton'),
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
  qrScanDecks: $('qrScanDecks'),
  deckQr: $('deckQr'),
  qrWish: $('qrWish'),
  qrTrade: $('qrTrade'),
  qrScanTrade: $('qrScanTrade'),
  qrDialog: $('qrDialog'),
  qrTitle: $('qrTitle'),
  qrBox: $('qrBox'),
  qrHint: $('qrHint'),
  qrShareLink: $('qrShareLink'),
  qrClose: $('qrClose'),
  importDialog: $('importDialog'),
  importTitle: $('importTitle'),
  importInfo: $('importInfo'),
  importList: $('importList'),
  importActions: $('importActions'),
  importClose: $('importClose'),
  viewBooster: $('viewBooster'),
  boosterSection: $('boosterSection'),
  openingLive: $('openingLive'),
  openingForm: $('openingForm'),
  openingSet: $('openingSet'),
  openingSets: $('openingSets'),
  openingPacks: $('openingPacks'),
  openingCost: $('openingCost'),
  openingHistoryTitle: $('openingHistoryTitle'),
  openingHistory: $('openingHistory'),
  releaseList: $('releaseList'),
  fKind: $('fKind'),
  fNameLabel: $('fNameLabel'),
  fProduct: $('fProduct'),
  fGradeCompany: $('fGradeCompany'),
  fGrade: $('fGrade'),
  fCert: $('fCert'),
  addSealed: $('addSealed'),
  fPurchase: $('fPurchase'),
  fPurchased: $('fPurchased'),
  fLocation: $('fLocation'),
  locationList: $('locationList'),
  moveSell: $('moveSell'),
  sellDialog: $('sellDialog'),
  sellForm: $('sellForm'),
  sellCard: $('sellCard'),
  sellQty: $('sellQty'),
  sellPrice: $('sellPrice'),
  sellDate: $('sellDate'),
  sellError: $('sellError'),
  sellCancel: $('sellCancel'),
  balanceBox: $('balanceBox'),
  budgetInput: $('budgetInput'),
  salesTitle: $('salesTitle'),
  salesList: $('salesList'),
  cmWantlist: $('cmWantlist'),
  cmSell: $('cmSell'),
  photoQuality: $('photoQuality'),
  photoQualityInfo: $('photoQualityInfo'),
  cloudSection: $('cloudSection'),
  driveStatus: $('driveStatus'),
  driveError: $('driveError'),
  driveConnect: $('driveConnect'),
  driveBackup: $('driveBackup'),
  driveRestore: $('driveRestore'),
  driveDisconnect: $('driveDisconnect'),
  internalStatus: $('internalStatus'),
  gameProfile: $('gameProfile'),
  gameDaily: $('gameDaily'),
  gameUnlocks: $('gameUnlocks'),
  gameUnlocksSummary: $('gameUnlocksSummary'),
  gameUnlocksBody: $('gameUnlocksBody'),
  gameTitle: $('gameTitleSelect'),
  gameField: $('gameField'),
  gameFrame: $('gameFrame'),
  gameBack: $('gameBack'),
  gameDifficulty: $('gameDifficulty'),
  viewGame: $('viewGame'),
  gameSection: $('gameSection'),
  gameSetup: $('gameSetup'),
  gameCollection: $('gameCollection'),
  gameSetupInfo: $('gameSetupInfo'),
  gameStart: $('gameStart'),
  gameBoard: $('gameBoard'),
  gameScore: $('gameScore'),
  gameMine: $('gameMine'),
  gameTheirs: $('gameTheirs'),
  gameInfo: $('gameInfo'),
  gameActions: $('gameActions'),
  gameZoneMine: $('gameZoneMine'),
  gameZoneTheirs: $('gameZoneTheirs'),
  gameQuit: $('gameQuit'),
  pageScanInput: $('pageScanInput'),
  pageScanSection: $('pageScanSection'),
  psStatus: $('psStatus'),
  psSetup: $('psSetup'),
  psStage: $('psStage'),
  psImg: $('psImg'),
  psQuad: $('psQuad'),
  psGrid: $('psGrid'),
  psRecognize: $('psRecognize'),
  psResults: $('psResults'),
  psFooter: $('psFooter'),
  psTarget: $('psTarget'),
  psAdd: $('psAdd'),
  psClose: $('psClose'),
  viewTrade: $('viewTrade'),
  viewDuel: $('viewDuel'),
  viewData: $('viewData'),
  tradeSection: $('tradeSection'),
  duelSection: $('duelSection'),
  dataSection: $('dataSection'),
  tradeGiveTotal: $('tradeGiveTotal'),
  tradeGiveList: $('tradeGiveList'),
  tradeFromCollection: $('tradeFromCollection'),
  tradeGiveSearch: $('tradeGiveSearch'),
  tradeGiveSearchBtn: $('tradeGiveSearchBtn'),
  tradeGiveScan: $('tradeGiveScan'),
  tradeGiveResults: $('tradeGiveResults'),
  tradeGetTotal: $('tradeGetTotal'),
  tradeGetList: $('tradeGetList'),
  tradeGetSearch: $('tradeGetSearch'),
  tradeGetSearchBtn: $('tradeGetSearchBtn'),
  tradeGetScan: $('tradeGetScan'),
  tradeGetResults: $('tradeGetResults'),
  tradeVerdict: $('tradeVerdict'),
  tradeDone: $('tradeDone'),
  tradeClear: $('tradeClear'),
  lp1: $('lp1'),
  lp2: $('lp2'),
  lpAmount: $('lpAmount'),
  duelLog: $('duelLog'),
  duelDie: $('duelDie'),
  duelCoin: $('duelCoin'),
  duelReset: $('duelReset'),
  duelRandom: $('duelRandom'),
  handDeck: $('handDeck'),
  handNew: $('handNew'),
  handMore: $('handMore'),
  handCards: $('handCards'),
  handInfo: $('handInfo'),
  viewValue: $('viewValue'),
  valueView: $('valueView'),
  valueSummary: $('valueSummary'),
  valueChart: $('valueChart'),
  winners: $('winners'),
  losers: $('losers'),
  alarmList: $('alarmList'),
  alarmCheck: $('alarmCheck'),
  fTargetRow: $('fTargetRow'),
  fTarget: $('fTarget'),
  viewAuth: $('viewAuth'),
  viewGrading: $('viewGrading'),
  authSection: $('authSection'),
  gradingSection: $('gradingSection'),
  gradingSides: $('gradingSides'),
  gradingUseScan: $('gradingUseScan'),
  gradingFile: $('gradingFile'),
  gradingStage: $('gradingStage'),
  gradingImg: $('gradingImg'),
  gradingHelp: $('gradingHelp'),
  gradingQuad: $('gradingQuad'),
  gradingLoupe: $('gradingLoupe'),
  gradingTools: $('gradingTools'),
  gradingWarp: $('gradingWarp'),
  gradingNudge: $('gradingNudge'),
  gradingNudgeLabel: $('gradingNudgeLabel'),
  gradingResult: $('gradingResult'),
  cornerZoom: $('cornerZoom'),
  gradingConditions: $('gradingConditions'),
  gradingEstimate: $('gradingEstimate'),
  gradingSave: $('gradingSave'),
  viewList: $('viewList'),
  viewBinder: $('viewBinder'),
  viewProgress: $('viewProgress'),
  collectionFilters: $('collectionFilters'),
  binderView: $('binderView'),
  binderGrid: $('binderGrid'),
  binderPrev: $('binderPrev'),
  binderNext: $('binderNext'),
  binderPageLabel: $('binderPageLabel'),
  binderPhoto: $('binderPhoto'),
  progressView: $('progressView'),
  badges: $('badges'),
  setProgress: $('setProgress'),
  archetypeProgress: $('archetypeProgress'),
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
let dialogExtra = {};      // Foto, Archetyp, Grading – werden mit dem Dialog gespeichert
let lastScanPhoto = null;  // Vorschaubild des letzten Scans (für den Sammelordner)
let lastCapturePhoto = null; // Kartenfoto in voller Auflösung vom letzten Kamera-Scan
let pendingGrading = null; // Grading-Ergebnis, das beim nächsten Hinzufügen mitgespeichert wird
let lastScanFull = null;   // letzter Scan in voller Auflösung (für den Grading-Check, nur im Speicher)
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

// Zahl mit passender Einzahl/Mehrzahl: pl(1, 'Karte', 'Karten') → „1 Karte“
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;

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
    script.onerror = () => reject(new Error(`Skript konnte nicht geladen werden: ${src}`));
    document.head.append(script);
  });
}
