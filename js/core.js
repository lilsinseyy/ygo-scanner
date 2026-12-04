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
const APP_VERSION = '1.90.0'; // immer zusammen mit VERSION in sw.js ändern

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
  scanReport: $('scanReport'),
  scanReportDialog: $('scanReportDialog'),
  scanReportSummary: $('scanReportSummary'),
  scanReportPreview: $('scanReportPreview'),
  scanReportName: $('scanReportName'),
  scanReportNote: $('scanReportNote'),
  scanReportPhoto: $('scanReportPhoto'),
  scanReportSend: $('scanReportSend'),
  scanReportCancel: $('scanReportCancel'),
  addToDeck: $('addToDeck'),
  backupStatus: $('backupStatus'),
  backupNow: $('backupNow'),
  introToggle: $('introToggle'),
  soundToggle: $('soundToggle'),
  soundVolume: $('soundVolume'),
  spareKeep: $('spareKeep'),
  lpName1: $('lpName1'),
  lpName2: $('lpName2'),
  tourney: $('tourney'),
  banWatchBanner: $('banWatchBanner'),
  banWatchBannerOpen: $('banWatchBannerOpen'),
  banWatchBannerClose: $('banWatchBannerClose'),
  banWatchBannerTitle: $('banWatchBannerTitle'),
  banWatchBannerText: $('banWatchBannerText'),
  banWatchDialog: $('banWatchDialog'),
  banWatchClose: $('banWatchClose'),
  banWatchBody: $('banWatchBody'),
  banChanges: $('banChanges'),
  quizOpen: $('quizOpen'),
  quizInfo: $('quizInfo'),
  quizDialog: $('quizDialog'),
  quizClose: $('quizClose'),
  quizProgress: $('quizProgress'),
  quizStage: $('quizStage'),
  quizPoints: $('quizPoints'),
  quizOptions: $('quizOptions'),
  weeklyBanner: $('weeklyBanner'),
  weeklyBannerOpen: $('weeklyBannerOpen'),
  weeklyBannerClose: $('weeklyBannerClose'),
  weeklyOpen: $('weeklyOpen'),
  weeklyDialog: $('weeklyDialog'),
  weeklyClose: $('weeklyClose'),
  weeklyRange: $('weeklyRange'),
  weeklyBody: $('weeklyBody'),
  spareSummary: $('spareSummary'),
  spareActions: $('spareActions'),
  spareMarkTrade: $('spareMarkTrade'),
  spareMarkSell: $('spareMarkSell'),
  spareList: $('spareList'),
  autoDeckOpen: $('autoDeckOpen'),
  autoDeckDialog: $('autoDeckDialog'),
  autoDeckList: $('autoDeckList'),
  autoDeckStatus: $('autoDeckStatus'),
  autoDeckCancel: $('autoDeckCancel'),
  soundPreview: $('soundPreview'),
  saveWarning: $('saveWarning'),
  saveWarningBackup: $('saveWarningBackup'),
  saveWarningClose: $('saveWarningClose'),
  storageInfo: $('storageInfo'),
  errorLogInfo: $('errorLogInfo'),
  errorLogList: $('errorLogList'),
  errorLogCopy: $('errorLogCopy'),
  errorLogClear: $('errorLogClear'),
  tourButton: $('tourButton'),
  tourDialog: $('tourDialog'),
  tourSlide: $('tourSlide'),
  tourDots: $('tourDots'),
  tourSkip: $('tourSkip'),
  tourBack: $('tourBack'),
  tourNext: $('tourNext'),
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
  deckOdds: $('deckOdds'),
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
  shopSection: $('shopSection'),
  shopSeries: $('shopSeries'),
  shopSearch: $('shopSearch'),
  shopSearchBtn: $('shopSearchBtn'),
  shopScan: $('shopScan'),
  shopResults: $('shopResults'),
  shopWishInfo: $('shopWishInfo'),
  shopMarket: $('shopMarket'),
  shopList: $('shopList'),
  shopBundle: $('shopBundle'),
  shopVerdict: $('shopVerdict'),
  shopBuy: $('shopBuy'),
  shopClear: $('shopClear'),
  viewShop: $('viewShop'),
  viewDuel: $('viewDuel'),
  tradeSection: $('tradeSection'),
  duelSection: $('duelSection'),
  scanSwitch: $('scanSwitch'),
  settingsOpen: $('tab-einstellungen'),
  settingsBack: $('settingsBack'),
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
  alarmHint: $('alarmHint'),
  bgAlarmBox: $('bgAlarmBox'),
  bgAlarm: $('bgAlarm'),
  bgAlarmStatus: $('bgAlarmStatus'),
  bgAlarmTest: $('bgAlarmTest'),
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
  binderImageSwitch: $('binderImageSwitch'),
  recap: $('recap'),
  recapProgress: $('recapProgress'),
  recapClose: $('recapClose'),
  recapBody: $('recapBody'),
  recapOpen: $('recapOpen'),
  recapOpenYear: $('recapOpenYear'),
  showcaseOpen: $('showcaseOpen'),
  showcaseDialog: $('showcaseDialog'),
  showcaseClose: $('showcaseClose'),
  showcasePreview: $('showcasePreview'),
  showcasePick: $('showcasePick'),
  showcaseLayout: $('showcaseLayout'),
  showcaseCase: $('showcaseCase'),
  showcaseBg: $('showcaseBg'),
  showcaseFrame: $('showcaseFrame'),
  showcaseTitle: $('showcaseTitle'),
  showcasePrices: $('showcasePrices'),
  showcaseChoose: $('showcaseChoose'),
  showcaseChooseInfo: $('showcaseChooseInfo'),
  showcaseChooseList: $('showcaseChooseList'),
  showcaseUnlocks: $('showcaseUnlocks'),
  showcaseShare: $('showcaseShare'),
  recapBanner: $('recapBanner'),
  recapBannerOpen: $('recapBannerOpen'),
  recapBannerClose: $('recapBannerClose'),
  recapBannerTitle: $('recapBannerTitle'),
  cardViewer: $('cardViewer'),
  cardViewerClose: $('cardViewerClose'),
  cardViewerStage: $('cardViewerStage'),
  cardViewerCard: $('cardViewerCard'),
  cardViewerImg: $('cardViewerImg'),
  cardViewerEmpty: $('cardViewerEmpty'),
  cardViewerHolo: $('cardViewerHolo'),
  cardViewerGlare: $('cardViewerGlare'),
  cardViewerName: $('cardViewerName'),
  cardViewerMeta: $('cardViewerMeta'),
  cardViewerSwitch: $('cardViewerSwitch'),
  cardViewerPhoto: $('cardViewerPhoto'),
  cardViewerHint: $('cardViewerHint'),
  binderStyleBox: $('binderStyleBox'),
  binderSleeve: $('binderSleeve'),
  binderCover: $('binderCover'),
  binderStyleHint: $('binderStyleHint'),
  binderGrid: $('binderGrid'),
  binderPrev: $('binderPrev'),
  binderNext: $('binderNext'),
  binderPageLabel: $('binderPageLabel'),
  binderPhoto: $('binderPhoto'),
  progressView: $('progressView'),
  goalSection: $('goalSection'),
  goalNew: $('goalNew'),
  goalForm: $('goalForm'),
  goalType: $('goalType'),
  goalRef: $('goalRef'),
  goalOptions: $('goalOptions'),
  goalDeck: $('goalDeck'),
  goalAdd: $('goalAdd'),
  goalError: $('goalError'),
  goalEmpty: $('goalEmpty'),
  goalSuggest: $('goalSuggest'),
  goalList: $('goalList'),
  badges: $('badges'),
  collectorBox: $('collectorBox'),
  collectorMedal: $('collectorMedal'),
  collectorLevel: $('collectorLevel'),
  collectorRank: $('collectorRank'),
  collectorBar: $('collectorBar'),
  collectorXp: $('collectorXp'),
  collectorNext: $('collectorNext'),
  collectorParts: $('collectorParts'),
  collectorRanks: $('collectorRanks'),
  badgesCount: $('badgesCount'),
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
  // Englisch + App-Sprache – jede weitere Sprache macht die Erkennung spürbar langsamer
  ocrLanguages: ['eng', { de: 'deu', fr: 'fra', it: 'ita', es: 'spa', pt: 'por' }[LANG]].filter(Boolean),
  cardRatio: 59 / 86,          // Kartenformat Breite/Höhe
  ratioTolerance: 0.05,
  maxImageSize: 1600,          // Uploads werden auf max. 1600 px verkleinert
  maxHistory: 50,
  storage: { history: 'ygo.history', theme: 'ygo.theme', collection: 'ygo.collection', camera: 'ygo.camera', exposure: 'ygo.exposure', series: 'ygo.series', updateDismissed: 'ygo.updateDismissed', decks: 'ygo.decks', banlist: 'ygo.banlist', collections: 'ygo.collections', activeCollection: 'ygo.activeCollection', target: 'ygo.target' },
};

const LANG_NAMES = { DE: _t('Deutsch'), EN: _t('Englisch'), FR: _t('Französisch'), IT: _t('Italienisch'), ES: _t('Spanisch'), PT: _t('Portugiesisch') };
// Auflage: 1st Edition, Unlimited oder Limited Edition (steht links unter dem Kartenbild)
const EDITIONS = { first: _t('1. Auflage'), unlimited: _t('Unlimited'), limited: _t('Limited Edition') };
const CONDITIONS = { MT: _t('Mint'), NM: _t('Near Mint'), EX: _t('Excellent'), GD: _t('Good'), LP: _t('Light Played'), PL: _t('Played'), PO: _t('Poor') };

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

/* ---------- Datenspeicher ----------
   Alle Daten liegen in IndexedDB (großer Speicher, mehrere hundert MB möglich).
   Lesen bleibt synchron: Beim Start wird alles einmal in den Arbeitsspeicher
   geladen, Schreiben geht sofort in den Speicher und gesammelt in die Datenbank.
   Ältere Daten aus localStorage werden beim Start einmalig übernommen.
   Ohne IndexedDB arbeitet die App wie früher mit localStorage weiter. */

const ERROR_LOG_KEY = 'ygo.errorLog';
// bleiben bewusst in localStorage (klein, müssen auch vor dem Start funktionieren)
const INTRO_KEY = 'ygo.intro';
const INTRO_COVER_KEY = 'ygo.introCover';
const LOCAL_ONLY_KEYS = new Set([ERROR_LOG_KEY, 'ygo.test', INTRO_KEY, INTRO_COVER_KEY]);

/* ---------- Ereignisse ----------
   Bereiche melden, dass sich etwas geändert hat; andere hören darauf.
   So muss z. B. die Sammlung nicht wissen, dass es Widget, Belohnungen
   oder Wertverlauf gibt.

   Ereignisse:
     collection:changed            Sammlung gespeichert
     card:added      {entry, qty}  Karte hinzugefügt (Scan, Eingabe, Ordnerseite)
     scan:recognized {name}        Karte erkannt
     missions:changed              Missionen gespeichert
     openings:changed              Booster-Öffnungen gespeichert
     looks:changed                 Rahmen/Testmodus geändert → Ordner neu zeichnen
     view:shown      {view}        Unteransicht (Handel/Spielen) oder Einstellungen geöffnet */
const Events = (() => {
  const listeners = new Map();
  return {
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
    },
    emit(name, detail) {
      (listeners.get(name) ?? []).forEach((fn) => {
        try {
          fn(detail);
        } catch (error) {
          logError(`Ereignis ${name}`, error); // ein fehlerhafter Zuhörer stoppt die anderen nicht
        }
      });
    },
  };
})();

/* ---------- IndexedDB-Baustein ----------
   Ein Schlüssel-Wert-Speicher je Datenbank. Genutzt für App-Daten (Store),
   eigene Fotos (PhotoDB) und offizielle Kartenbilder (CardImageDB). */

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
function idbKV(name, store) {
  let dbPromise = null;
  const db = () => {
    dbPromise ??= idbOpen(name, store).catch((err) => {
      dbPromise = null;
      throw err;
    });
    return dbPromise;
  };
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

const Store = (() => {
  const DB_NAME = 'ygo-data';
  const OS = 'kv';
  const cache = new Map();   // Schlüssel → JSON-Text
  const pending = new Map(); // noch nicht geschrieben: Schlüssel → JSON-Text oder null (= löschen)
  let db = null;
  let mode = 'local';        // 'idb', sobald die Datenbank bereit ist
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
      db = await idbOpen(DB_NAME, OS);
      const tx = db.transaction(OS, 'readonly');
      const [keys, values] = await Promise.all([req(tx.objectStore(OS).getAllKeys()), req(tx.objectStore(OS).getAll())]);
      keys.forEach((key, i) => cache.set(key, values[i]));
      // localStorage → Datenbank (erstes Update oder Daten, die von außen hineingelegt wurden)
      const moved = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith('ygo.') && !LOCAL_ONLY_KEYS.has(key)) moved.push([key, localStorage.getItem(key)]);
      }
      if (moved.length) {
        await writeAll(moved);
        moved.forEach(([key, json]) => { cache.set(key, json); localStorage.removeItem(key); });
      }
      db.onversionchange = () => db.close();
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
      else for (let i = 0; i < localStorage.length; i++) total += (localStorage.getItem(localStorage.key(i)) ?? '').length;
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

function load(key, fallback) {
  try {
    const value = Store.get(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

// Gibt false zurück, wenn sofort klar ist, dass nicht gespeichert werden konnte
function save(key, value, options) {
  let json;
  try {
    json = JSON.stringify(value);
  } catch (error) {
    logError(`Daten für ${key} nicht speicherbar`, error);
    return false;
  }
  return Store.set(key, json, options);
}

function forget(key) {
  Store.remove(key);
}

/* ---------- Fehlerprotokoll ----------
   Merkt sich die letzten Fehler, damit man sie unter Einstellungen → Hilfe & Infos kopieren
   und weitergeben kann. Liegt klein in localStorage. */

const ERROR_LOG_MAX = 40;

function getErrorLog() {
  try {
    const list = JSON.parse(localStorage.getItem(ERROR_LOG_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function logError(where, error) {
  try {
    const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
    const stack = error instanceof Error && error.stack ? String(error.stack).split('\n').slice(1, 4).map((l) => l.trim()).join(' | ') : '';
    const list = getErrorLog();
    const last = list[0];
    const entry = { t: new Date().toISOString(), where: String(where).slice(0, 160), msg: text.slice(0, 300), stack: stack.slice(0, 400), v: typeof APP_VERSION === 'string' ? APP_VERSION : '' };
    // dieselbe Meldung kurz hintereinander nur zählen
    if (last && last.where === entry.where && last.msg === entry.msg) {
      last.n = (last.n ?? 1) + 1;
      last.t = entry.t;
    } else {
      list.unshift(entry);
    }
    localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(list.slice(0, ERROR_LOG_MAX)));
    window.dispatchEvent(new CustomEvent('ygo-error-logged'));
  } catch {
    /* Protokoll ist Zusatz – darf nie selbst stören */
  }
}

window.addEventListener('error', (event) => {
  if (event.error || event.message) logError(`${(event.filename ?? '').split('/').pop()}:${event.lineno ?? '?'}`, event.error ?? event.message);
});
window.addEventListener('unhandledrejection', (event) => logError('Promise', event.reason));

// Zahl mit passender Einzahl/Mehrzahl: pl(1, 'Karte', 'Karten') → „1 Karte“
/* Datum: Kalendertage immer in Ortszeit als JJJJ-MM-TT (so sortieren sie als Text richtig) */
const localDay = (date = new Date()) => date.toLocaleDateString('sv');
const daysAgo = (days) => localDay(new Date(Date.now() - days * 86_400_000));
// Woche = Montag dieser Woche
function weekKey(date = new Date()) {
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDay(monday);
}

// „3 Karten“ – Schlüssel mit §1/§n, weil z. B. „Booster“ im Englischen eine Mehrzahl braucht
const pl = (n, one, many) => `${n} ${_t(n === 1 ? `${one}§1` : `${many}§n`)}`;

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

/* ---------- Startanimation ----------
   Läuft per CSS sofort beim Laden. Hier nur: Einband übernehmen,
   abschalten/überspringen und danach entfernen. */
(function runIntro() {
  const intro = document.getElementById('intro');
  if (!intro) return;
  let off = false;
  try {
    off = localStorage.getItem(INTRO_KEY) === 'false';
    const cover = localStorage.getItem(INTRO_COVER_KEY);
    if (cover && /^[a-z]+$/.test(cover)) intro.dataset.cover = cover;
  } catch {
    /* ohne Speicher einfach Standard */
  }
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (off || calm || navigator.webdriver || location.hash.startsWith('#s=')) {
    intro.remove();
    return;
  }
  const done = () => intro.remove();
  intro.addEventListener('animationend', (event) => { if (event.animationName === 'intro-out') done(); });
  // Antippen überspringt
  window.addEventListener('pointerdown', () => intro.classList.add('skip'), { once: true, capture: true });
  // Spätestens nach 6 s starten, falls beim Laden etwas hängt
  setTimeout(startIntro, 6000);
  setTimeout(done, 12000);
})();

// Wird am Ende des App-Starts aufgerufen: erst jetzt ist die App wirklich auf dem Bildschirm
function startIntro() {
  const intro = document.getElementById('intro');
  if (!intro || intro.classList.contains('play')) return;
  // zwei Bilder abwarten, damit der stehende Ordner sicher sichtbar war
  requestAnimationFrame(() => requestAnimationFrame(() => {
    intro.classList.add('play');
    setTimeout(() => intro.remove(), 3500);
  }));
}
