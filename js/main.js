'use strict';

/* =========================================================
   YGO Scanner – js/main.js
   Menü, Theme, Umgebungsprüfung, Start
   Alle Dateien teilen sich einen gemeinsamen Bereich und werden
   in fester Reihenfolge geladen (siehe index.html).
   ========================================================= */

/* ---------- Menü (Tabs) ----------
   Unten fünf Bereiche; „Scannen“ hat drei Unteransichten
   (Scannen | Suchen | Prüfen). Einstellungen & Daten liegen
   hinter dem Zahnrad oben rechts. */

const TABS = ['scan', 'preis', 'echtheit', 'sammlung', 'decks', 'handel', 'spielen', 'einstellungen'];
const TAB_GROUP = { preis: 'scan', echtheit: 'scan' };
const SCAN_SUBS = ['scan', 'preis', 'echtheit'];
let currentTab = 'scan';
let lastScanSub = 'scan';
let lastMainTab = 'scan';

const tabGroup = (name) => TAB_GROUP[name] || name;

function showTab(name, { push = true } = {}) {
  if (!TABS.includes(name)) name = 'scan';
  const group = tabGroup(name);
  TABS.forEach((tab) => { $(`panel-${tab}`).hidden = tab !== name; });
  document.querySelectorAll('.tabbar [data-tab]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.tab === group)));
  SCAN_SUBS.forEach((sub) => $(`sub-${sub}`).setAttribute('aria-pressed', String(sub === name)));
  els.scanSwitch.hidden = group !== 'scan';
  els.settingsOpen.classList.toggle('is-open', name === 'einstellungen');
  if (group === 'scan') lastScanSub = name;
  if (name !== 'einstellungen') lastMainTab = name;
  currentTab = name;
  if (name === 'einstellungen') Events.emit('view:shown', { view: name });
  $(`sub-${name}`)?.classList.remove('has-news');
  if (!document.querySelector(`.scan-switch .has-news`)) $(`tab-${group}`)?.classList.remove('has-news');
  if (name !== 'scan' && stream && !busy) stopCamera(); // Kamera & Licht aus, spart Akku
  window.scrollTo(0, 0);
  // Zurück-Taste (auch in der Android-App) springt zum vorherigen Bereich
  if (push && location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
}

// Punkt am Menü: dort gibt es etwas Neues (z. B. Preis nach einem Scan)
function markNews(name) {
  if (!$(`panel-${name}`)?.hidden) return;
  $(`tab-${tabGroup(name)}`)?.classList.add('has-news');
  $(`sub-${name}`)?.classList.add('has-news');
}

function initTabs() {
  document.querySelector('.tabbar').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-tab]');
    if (!tab) return;
    // „Scannen“ öffnet die zuletzt benutzte Unteransicht
    const target = tab.dataset.tab === 'scan' && tabGroup(currentTab) !== 'scan' ? lastScanSub : tab.dataset.tab;
    showTab(target);
  });
  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-goto]');
    if (link) showTab(link.dataset.goto);
  });
  els.settingsBack.addEventListener('click', () => showTab(lastMainTab));
  window.addEventListener('popstate', () => showTab(location.hash.slice(1), { push: false }));
  showTab(location.hash.slice(1), { push: false });
}

/* ---------- Theme ---------- */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  els.themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0c0a08' : '#efe5cf');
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

  if (missing.length) problems.push(_t('Fehlende Elemente: {0}', missing.join(', ')));
  if (!window.isSecureContext) problems.push(_t('kein HTTPS (Kamera gesperrt)'));
  if (!navigator.mediaDevices?.getUserMedia) problems.push(_t('keine Kamera-API'));

  if (Store.mode !== 'idb') {
    try {
      localStorage.setItem('ygo.test', '1');
      localStorage.removeItem('ygo.test');
    } catch {
      problems.push(_t('Daten können nicht gespeichert werden'));
    }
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
    ? _t('Systemprüfung: {0}', problems.join(' · '))
    : _t('Systemprüfung OK{0}', offline ? _t(' · Offline bereit') : '');

  return missing.length === 0;
}

/* ---------- Start ---------- */

async function init() {
  initIcons(); // Symbol-Sprite zuerst, das HTML verweist darauf
  initLanguage(); // zuerst: statische Texte übersetzen
  await Store.ready; // gespeicherte Daten erst in den Arbeitsspeicher holen
  activeCollection = load(CONFIG.storage.activeCollection, MAIN_COLLECTION);
  if (!(await checkEnvironment())) return; // HTML unvollständig – nichts verbinden
  initHealth();

  initTheme();
  initTabs();
  initDecks();
  initDeckBuilder();
  initBanWatch();
  initBackup();
  initGrading();
  initScanReport();
  initBinder();
  initGoals();
  initCollector();
  initCardImages();
  CardViewer.init();
  Recap.init();
  initSleeves();
  initValues();
  initBgAlarm();
  initWeekly();
  initTrade();
  initShopping();
  initSpares();
  initDuel();
  initTourney();
  initPageScan();
  initGame();
  initQuiz();
  initShowcase();
  initMedals();
  initRewards();
  initCloud();
  initPhotoQuality();
  initMarket();
  initBoosters();
  initShare();
  initMoreViews();
  initTour();
  initWidget();
  initSounds();
  setTimeout(() => cleanupPhotos().catch(() => {}), 15000); // erst nach einem möglichen Wiederherstellen aufräumen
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
  els.fKind.addEventListener('click', (event) => {
    const button = event.target.closest('[data-kind]');
    if (button) setDialogKind(button.dataset.kind);
  });
  els.fGradeCompany.addEventListener('change', updateGradeFields);
  els.addSealed.addEventListener('click', () => openCardDialog({ kind: 'sealed' }));
  els.cardDialog.addEventListener('close', () => { editingId = null; });
  // Tippen auf den abgedunkelten Hintergrund schließt den Dialog
  els.cardDialog.addEventListener('click', (event) => {
    if (event.target === els.cardDialog) closeCardDialog();
  });

  // Änderungen aus einem anderen Tab übernehmen
  window.addEventListener('ygo-store', ({ detail }) => {
    if (detail.key === CONFIG.storage.collection) renderCollection();
    if (detail.key === CONFIG.storage.history) renderHistory();
  });

  els.startCamera.addEventListener('click', toggleCamera);
  els.cameraPlaceholder.addEventListener('click', () => { if (!stream) toggleCamera(); }); // Platzhalter antippen = Kamera an
  renderCameraPlaceholder();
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

  performance.mark('ygo-ready');
  startIntro(); // App steht → jetzt darf der Ordner aufspringen
}

init();
