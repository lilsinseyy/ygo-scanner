/* Fehlerprotokoll
   Merkt sich die letzten Fehler, damit man sie unter Einstellungen → Hilfe & Infos kopieren
   und weitergeben kann. Liegt klein in localStorage. */

import { APP_VERSION } from './core.js';

export const ERROR_LOG_KEY = 'ygo.errorLog';

const ERROR_LOG_MAX = 40;

export function getErrorLog() {
  try {
    const list = JSON.parse(localStorage.getItem(ERROR_LOG_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** @param {string} where @param {unknown} error */
export function logError(where, error) {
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
