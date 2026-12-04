/* =========================================================
   YGO Scanner – js/widget.js
   Daten für das Android-Startbildschirm-Widget
   (Sammlungswert, Karten, 7-Tage-Entwicklung, Tagesmissionen)
   ========================================================= */

import { _t } from './i18n.js';
import { daysAgo, Events, IS_NATIVE, load, localDay, logError, pl } from './core.js';
import { nativePlugin } from './recognition.js';
import { entryValue, euro, getCollection, WISHLIST } from './collection.js';
import { VALUE_HISTORY_KEY } from './values.js';
import { missionState } from './rewards.js';

function widgetData() {
  const owned = getCollection().filter((e) => e.collectionId !== WISHLIST);
  const value = Math.round(owned.reduce((sum, e) => sum + entryValue(e), 0) * 100) / 100;
  const cards = owned.reduce((sum, e) => sum + e.quantity, 0);

  // Entwicklung: Wert vor (mindestens) 7 Tagen
  let change = '';
  let trend = 'flat';
  const history = load(VALUE_HISTORY_KEY, []);
  if (Array.isArray(history) && history.length) {
    const since = daysAgo(7);
    const before = [...history].reverse().find((p) => Array.isArray(p) && p[0] <= since) ?? history[0];
    const diff = Math.round((value - (Number(before?.[1]) || 0)) * 100) / 100;
    if (before && Math.abs(diff) >= 0.01) {
      trend = diff > 0 ? 'up' : 'down';
      change = _t('{0}{1} seit {2}', diff > 0 ? '▲ +' : '▼ −', euro.format(Math.abs(diff)), before[0] <= since ? _t('7 Tagen') : _t('Beginn'));
    } else {
      change = _t('unverändert seit 7 Tagen');
    }
  }

  // Tagesmissionen
  let mission = '';
  {
    const { state, daily } = missionState();
    const done = daily.filter((m) => state.dailyClaimed.includes(m.id)).length;
    const next = daily.find((m) => !state.dailyClaimed.includes(m.id));
    mission = next
      ? `${done}/${daily.length} · ${next.text}`
      : _t('Alle {0} Tagesmissionen erfüllt ✓', daily.length);
  }

  return {
    value: cards ? euro.format(value) : '',
    cards: pl(cards, 'Karte', 'Karten'),
    change,
    trend,
    mission,
    day: localDay(),
  };
}

let widgetTimer = null;

// Nach Änderungen gebündelt melden (nur in der Android-App)
export function updateWidget(delay = 1200) {
  if (!IS_NATIVE) return;
  clearTimeout(widgetTimer);
  widgetTimer = setTimeout(() => {
    try {
      nativePlugin('YgoWidget')?.update(widgetData())?.catch?.(() => {});
    } catch (error) {
      logError('Widget', error);
    }
  }, delay);
}

export function initWidget() {
  Events.on('collection:changed', () => updateWidget());
  Events.on('missions:changed', () => updateWidget());
  updateWidget(3000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) updateWidget(0); });
}
