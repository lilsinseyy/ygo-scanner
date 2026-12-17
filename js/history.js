import { _t, LOCALE } from './i18n.js';
import { CONFIG, editionNote, el, els, session } from './core.js';
import { load, save } from './store.js';
import { extractSetCode } from './cardtext.js';
import { emptyState } from './icons.js';

export function getHistory() {
  const history = load(CONFIG.storage.history, []);
  return Array.isArray(history) ? history : [];
}

/** @param {{ date: string, source: string, name: string, code: string, edition: string, score: number, status: string }} entry */
export function addHistory(entry) {
  const history = [entry, ...getHistory()].slice(0, CONFIG.maxHistory);
  save(CONFIG.storage.history, history);
  renderHistory();
}

export function renderHistory() {
  const history = getHistory();
  els.history.replaceChildren();
  els.clearHistory.disabled = history.length === 0;

  if (!history.length) {
    els.history.append(emptyState(_t('Noch keine Scans.'), 'scan'));
    return;
  }

  const fmt = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'short', timeStyle: 'short' });

  history.forEach((item) => {
    const li = el('li');
    const label = [item.name || _t('Unbekannte Karte'), item.code, editionNote(item.edition)].filter(Boolean).join(' · ');
    const button = el('button', label, { type: 'button', class: 'history-item' });
    button.addEventListener('click', () => {
      els.cardName.value = item.name || '';
      session.lastSetCode = item.code ? extractSetCode(item.code) : null;
      els.cardName.focus();
    });
    li.append(
      button,
      el('small', _t('{0} · {1} · Score {2} · {3}', fmt.format(new Date(item.date)), item.source, item.score, item.status)),
    );
    els.history.append(li);
  });
}

function clearHistory() {
  if (!getHistory().length) return;
  if (!window.confirm(_t('Gesamte Scan-Historie löschen?'))) return;
  save(CONFIG.storage.history, []);
  renderHistory();
}

export function initHistory() {
  renderHistory();
  els.clearHistory.addEventListener('click', clearHistory);
  window.addEventListener('ygo-store', ({ detail }) => {
    if (detail.key === CONFIG.storage.history) renderHistory();
  });
}
