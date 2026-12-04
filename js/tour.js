/* =========================================================
   YGO Scanner – js/tour.js
   Kurze Einführung beim ersten Start (später über
   „Einführung ansehen“ in den Einstellungen erneut aufrufbar)
   ========================================================= */

import { _t } from './i18n.js';
import { CONFIG, el, els, load, save } from './core.js';
import { icon } from './icons.js';
import { getCollection } from './collection.js';

const TOUR_KEY = 'ygo.tourDone';

const TOUR_SLIDES = [
  {
    icon: 'sparkle',
    title: _t('Willkommen beim YGO Scanner'),
    text: _t('Scanne deine Yu-Gi-Oh!-Karten, sieh dir Preise an, prüfe die Echtheit und verwalte deine Sammlung und Decks. Alles bleibt auf deinem Handy.'),
  },
  {
    icon: 'scan',
    title: _t('Scannen'),
    text: _t('Kamera an, Karte ins Feld halten, „Scannen“ antippen. Die App liest den Set-Code (z. B. LOB-DE001) und findet Karte und Preis. Oben wechselst du zu „Suchen“ (Preis per Name) und „Prüfen“ (Echtheit und Zentrierung).'),
    tab: 'scan',
  },
  {
    icon: 'collection',
    title: _t('Sammlung'),
    text: _t('Deine Karten als Liste oder Ordner, dazu Fortschritt, Sammelziele, Ränge und der Wertverlauf deiner Sammlung.'),
    tab: 'sammlung',
  },
  {
    icon: 'deck',
    title: _t('Decks'),
    text: _t('Baue Decks oder importiere sie, teile sie per QR-Code und behalte die aktuelle Bannliste im Blick.'),
    tab: 'decks',
  },
  {
    icon: 'exchange',
    title: _t('Handel & Spielen'),
    text: _t('Unter „Handel“ findest du Tausch-Rechner, Einkaufs-Rechner und Booster-Statistik. Unter „Spielen“ warten Kartenspiel, Quiz, Duell-Rechner und Turniere.'),
    tab: 'handel',
  },
  {
    icon: 'gear',
    title: _t('Einstellungen & Sicherung'),
    text: _t('Das Zahnrad oben rechts öffnet Einstellungen und Daten. Dort sicherst du deine Sammlung als Datei oder in Google Drive – die App erinnert dich, wenn es Zeit wird.'),
    tab: 'einstellungen',
  },
];

let tourIndex = 0;

function renderTourSlide() {
  const slide = TOUR_SLIDES[tourIndex];
  const box = el('div', null, { class: 'tour-card' });
  box.append(
    el('div', null, { class: 'tour-icon', 'aria-hidden': 'true' }),
    el('h2', slide.title, { id: 'tourTitle' }),
    el('p', slide.text),
    el('small', `${tourIndex + 1} / ${TOUR_SLIDES.length}`, { class: 'tour-step' }),
  );
  box.firstChild.append(icon(slide.icon));
  els.tourSlide.replaceChildren(box);
  els.tourDots.replaceChildren(...TOUR_SLIDES.map((_, i) => el('span', null, { class: i === tourIndex ? 'on' : '' })));
  els.tourBack.hidden = tourIndex === 0;
  const last = tourIndex === TOUR_SLIDES.length - 1;
  els.tourNext.textContent = last ? _t('Los geht’s') : _t('Weiter');
  els.tourSkip.hidden = last;
  // passenden Bereich im Hintergrund zeigen
  document.querySelectorAll('.tabbar [data-tab], .settings-open').forEach((tab) => tab.classList.toggle('tour-hint', (tab.dataset.tab || tab.dataset.goto) === slide.tab));
}

function showTour() {
  tourIndex = 0;
  renderTourSlide();
  if (typeof els.tourDialog.showModal === 'function') els.tourDialog.showModal();
  else els.tourDialog.setAttribute('open', '');
}

function closeTour() {
  save(TOUR_KEY, true);
  document.querySelectorAll('.tour-hint').forEach((tab) => tab.classList.remove('tour-hint'));
  if (els.tourDialog.open) els.tourDialog.close();
}

export function initTour() {
  els.tourButton.addEventListener('click', showTour);
  els.tourSkip.addEventListener('click', closeTour);
  els.tourBack.addEventListener('click', () => {
    tourIndex = Math.max(0, tourIndex - 1);
    renderTourSlide();
  });
  els.tourNext.addEventListener('click', () => {
    if (tourIndex >= TOUR_SLIDES.length - 1) closeTour();
    else {
      tourIndex += 1;
      renderTourSlide();
    }
  });
  els.tourDialog.addEventListener('cancel', () => save(TOUR_KEY, true));
  els.tourDialog.addEventListener('close', () => {
    document.querySelectorAll('.tour-hint').forEach((tab) => tab.classList.remove('tour-hint'));
  });
  // Wischen nach links/rechts blättert
  let startX = null;
  els.tourDialog.addEventListener('touchstart', (event) => { startX = event.touches[0].clientX; }, { passive: true });
  els.tourDialog.addEventListener('touchend', (event) => {
    if (startX == null) return;
    const dx = event.changedTouches[0].clientX - startX;
    startX = null;
    if (Math.abs(dx) < 50) return;
    if (dx < 0 && tourIndex < TOUR_SLIDES.length - 1) tourIndex += 1;
    else if (dx > 0 && tourIndex > 0) tourIndex -= 1;
    else return;
    renderTourSlide();
  }, { passive: true });

  // Nur beim allerersten Start (ohne Daten) – und nicht in automatischen Tests
  const fresh = !load(TOUR_KEY, false) && !getCollection().length && !load(CONFIG.storage.history, []).length;
  // erst nach der Startanimation (die Einführung liegt sonst darüber)
  if (fresh && !navigator.webdriver && !location.hash.startsWith('#s=')) setTimeout(showTour, document.getElementById('intro') ? 2500 : 400);
}
