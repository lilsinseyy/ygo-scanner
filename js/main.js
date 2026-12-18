import { _t, initLanguage } from './i18n.js';
import { CONFIG, els, IS_NATIVE, session } from './core.js';
import { initIcons } from './icons.js';
import { initCamera } from './camera.js';
import './recognition.js';
import { initScan } from './scan.js';
import { initScanReport } from './scanreport.js';
import { initPrice } from './price.js';
import { initHistory } from './history.js';
import { MAIN_COLLECTION } from './collection.js';
import { initAuth } from './auth.js';
import { initSeries, initUpdate } from './ui.js';
import { initDecks } from './decks.js';
import { initDeckBuilder } from './deckbuilder.js';
import { initBanWatch } from './banwatch.js';
import { initBackup } from './backup.js';
import { initPhotoQuality } from './photos.js';
import { initCardImages } from './cardimages.js';
import { CardViewer } from './cardview.js';
import { applyFoilStrength } from './foil.js';
import { initGrading } from './grading.js';
import { initBinder } from './binder.js';
import { initGoals } from './goals.js';
import { initCollector } from './collector.js';
import { initValues } from './values.js';
import { initBgAlarm } from './bgalarm.js';
import { initWeekly } from './weekly.js';
import { initTrade } from './trade.js';
import { initShopping } from './shopping.js';
import { initSpares } from './spares.js';
import { initDuel } from './duel.js';
import { initTourney } from './tournament.js';
import { initPageScan } from './pagescan.js';
import { initGame } from './game.js';
import { initQuiz } from './quiz.js';
import { initMedals } from './medals.js';
import { initRewards } from './rewards.js';
import { initSleeves } from './sleeves.js';
import { Recap } from './recap.js';
import { initShowcase } from './showcase.js';
import './showcase-draw.js';
import { initCloud } from './cloud.js';
import { initMarket } from './market.js';
import { initBoosters } from './boosters.js';
import './qr.js';
import { initShare } from './share.js';
import { initHealth } from './health.js';
// Hinweisbalken, nur in der Test-APK ohne 'unsafe-inline'
import './csp-test.js';
import { initTour } from './tour.js';
import { initWidget } from './widget.js';
import { initSounds } from './sounds.js';
import './sync.js';
import { initTabs, initTheme } from './nav.js';
import { initCardDialog } from './collection-dialog.js';
import { initCollectionIO } from './collection-io.js';
import { initCollection } from './collection-list.js';
import './errorlog.js';
import './events.js';
import { startIntro } from './intro.js';
import { load, Store } from './store.js';
import './artwork.js';
import './cardapi.js';
import './cardtext.js';
import './ocr.js';
import './photocheck.js';
import './banlist.js';
import './deck-io.js';
import './deck-odds.js';
import './deckmath.js';
import './game-rules.js';
import { initGameView } from './game-view.js';
import './centering.js';
import './merge.js';
import './toast.js';
import './files.js';
import './goals-data.js';
import './openings.js';
import './profile.js';
import './sales.js';
import './sets.js';
import './decks-data.js';
import './stats.js';
import { initMoreViews } from './subviews.js';

async function checkEnvironment() {
  const problems = [];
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
  if ('serviceWorker' in navigator && window.isSecureContext && !IS_NATIVE) {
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
}

async function init() {
  initIcons(); // Symbol-Sprite zuerst, das HTML verweist darauf
  initLanguage(); // zuerst: statische Texte übersetzen
  await Store.ready; // gespeicherte Daten erst in den Arbeitsspeicher holen
  session.activeCollection = load(CONFIG.storage.activeCollection, MAIN_COLLECTION);
  await checkEnvironment();
  initHealth();

  // Jedes Modul verbindet seine eigenen Knöpfe. Die Reihenfolge ist
  // bewusst so: spätere Module verlassen sich auf frühere.
  initTheme();
  initTabs();
  initDecks();
  initDeckBuilder();
  initBanWatch();
  initBackup();
  initGrading();
  initScanReport();
  applyFoilStrength();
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
  initGameView(); // zuerst: hört auf die Meldungen des Spiels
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
  initUpdate();
  initSeries();
  initHistory();
  initCollection();
  initCardDialog();
  initCollectionIO();
  initAuth();
  initCamera();
  initScan();
  initPrice();

  performance.mark('ygo-ready');
  startIntro(); // App steht → jetzt darf der Ordner aufspringen
}

init();
