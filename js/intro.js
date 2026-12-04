/* Startanimation
   Läuft per CSS sofort beim Laden. Hier nur: Einband übernehmen,
   abschalten/überspringen und danach entfernen. */

export const INTRO_KEY = 'ygo.intro';
export const INTRO_COVER_KEY = 'ygo.introCover';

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
export function startIntro() {
  const intro = document.getElementById('intro');
  if (!intro || intro.classList.contains('play')) return;
  // zwei Bilder abwarten, damit der stehende Ordner sicher sichtbar war
  requestAnimationFrame(() => requestAnimationFrame(() => {
    intro.classList.add('play');
    setTimeout(() => intro.remove(), 3500);
  }));
}
