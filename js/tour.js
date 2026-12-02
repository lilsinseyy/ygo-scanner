'use strict';

/* =========================================================
   YGO Scanner – js/tour.js
   Kurze Einführung beim ersten Start (später über
   „Einführung ansehen“ unten in der App erneut aufrufbar)
   ========================================================= */

const TOUR_KEY = 'ygo.tourDone';

const TOUR_SLIDES = [
  {
    icon: '👋',
    title: _t('Willkommen beim YGO Scanner'),
    text: _t('Scanne deine Yu-Gi-Oh!-Karten, sieh dir Preise an, prüfe die Echtheit und verwalte deine Sammlung und Decks. Alles bleibt auf deinem Handy.'),
  },
  {
    icon: '📷',
    title: _t('Scannen'),
    text: _t('Kamera an, Karte ins Feld halten, „Scannen“ antippen. Die App liest den Set-Code (z. B. LOB-DE001) und findet Karte und Preis. Viele Karten am Stück? Schalte den Serien-Scan ein – oder fotografiere eine ganze Ordnerseite.'),
    tab: 'scan',
  },
  {
    icon: '🛡️',
    title: _t('Preis & Prüfen'),
    text: _t('Unter „Preis“ suchst du jede Karte auch per Name. „Prüfen“ führt dich durch den Echtheits-Check und misst beim Grading-Check die Zentrierung – mit Hilfslinien.'),
    tab: 'echtheit',
  },
  {
    icon: '📚',
    title: _t('Sammlung'),
    text: _t('Ordner, Wunschliste, Kaufpreis, Lagerort, versiegelte Produkte und gegradete Karten. Der Wertverlauf zeigt dir, wie sich deine Sammlung entwickelt.'),
    tab: 'sammlung',
  },
  {
    icon: '🃏',
    title: _t('Decks & Mehr'),
    text: _t('Baue Decks oder importiere sie und teile sie per QR-Code. Unter „Mehr“ warten Tausch, Duell, Booster-Statistik – und das Quartett-Spiel mit deinen eigenen Karten.'),
    tab: 'mehr',
  },
  {
    icon: '💾',
    title: _t('Sichern nicht vergessen'),
    text: _t('Deine Daten liegen nur auf diesem Gerät. Unter Mehr → Daten sicherst du sie als Datei oder in Google Drive. Die App erinnert dich, wenn es Zeit wird.'),
    tab: 'mehr',
  },
];

let tourIndex = 0;

function renderTourSlide() {
  const slide = TOUR_SLIDES[tourIndex];
  const box = el('div', null, { class: 'tour-card' });
  box.append(
    el('div', slide.icon, { class: 'tour-icon', 'aria-hidden': 'true' }),
    el('h2', slide.title, { id: 'tourTitle' }),
    el('p', slide.text),
    el('small', `${tourIndex + 1} / ${TOUR_SLIDES.length}`, { class: 'tour-step' }),
  );
  els.tourSlide.replaceChildren(box);
  els.tourDots.replaceChildren(...TOUR_SLIDES.map((_, i) => el('span', null, { class: i === tourIndex ? 'on' : '' })));
  els.tourBack.hidden = tourIndex === 0;
  const last = tourIndex === TOUR_SLIDES.length - 1;
  els.tourNext.textContent = last ? _t('Los geht’s') : _t('Weiter');
  els.tourSkip.hidden = last;
  // passenden Bereich im Hintergrund zeigen
  document.querySelectorAll('.tabbar [data-tab]').forEach((tab) => tab.classList.toggle('tour-hint', tab.dataset.tab === slide.tab));
}

function showTour() {
  tourIndex = 0;
  renderTourSlide();
  if (typeof els.tourDialog.showModal === 'function') els.tourDialog.showModal();
  else els.tourDialog.setAttribute('open', '');
}

function closeTour() {
  save(TOUR_KEY, true);
  document.querySelectorAll('.tabbar .tour-hint').forEach((tab) => tab.classList.remove('tour-hint'));
  if (els.tourDialog.open) els.tourDialog.close();
}

function initTour() {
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
    document.querySelectorAll('.tabbar .tour-hint').forEach((tab) => tab.classList.remove('tour-hint'));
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
