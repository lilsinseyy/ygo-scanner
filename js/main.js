/* =========================================================
   YGO Scanner – js/main.js
   Umgebungsprüfung und Start: verbindet alle Module in fester Reihenfolge
   ========================================================= */

import { _t, initLanguage } from './i18n.js';
import './lang-en.js';
import './lang-fr.js';
import './lang-it.js';
import './lang-es.js';
import './lang-pt.js';
import { CONFIG, els, IS_NATIVE, load, session, startIntro, Store } from './core.js';
import { initIcons } from './icons.js';
import { initCamera } from './camera.js';
import './recognition.js';
import './scan.js';
import { initScanReport } from './scanreport.js';
import { initPrice } from './price.js';
import { initHistory } from './history.js';
import { initCollection, MAIN_COLLECTION } from './collection.js';
import { initAuth } from './auth.js';
import { initSeries, initUpdate } from './ui.js';
import { initDecks } from './decks.js';
import { initDeckBuilder } from './deckbuilder.js';
import { initBanWatch } from './banwatch.js';
import { initBackup } from './backup.js';
import { initPhotoQuality } from './photos.js';
import { initCardImages } from './cardimages.js';
import { CardViewer } from './cardview.js';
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
import { initDuel, initMoreViews } from './duel.js';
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
import { initTour } from './tour.js';
import { initWidget } from './widget.js';
import { initSounds } from './sounds.js';
import './sync.js';
import { initTabs, initTheme } from './nav.js';

/* ---------- Umgebungsprüfung & PWA ---------- */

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
}

/* ---------- Start ---------- */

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
  initUpdate();
  initSeries();
  initHistory();
  initCollection();
  initAuth();
  initCamera();
  initPrice();

  performance.mark('ygo-ready');
  startIntro(); // App steht → jetzt darf der Ordner aufspringen
}

init();
