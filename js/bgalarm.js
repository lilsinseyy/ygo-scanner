/* =========================================================
   YGO Scanner – js/bgalarm.js
   Preisalarm im Hintergrund (nur Android-App): gibt die Wunschkarten
   mit Wunschpreis an das Handy weiter. Dort prüft ein Hintergrund-Job
   (PriceAlarmWorker.java) zweimal am Tag die Cardmarket-Preise und
   schickt eine Benachrichtigung, auch wenn die App geschlossen ist.
   ========================================================= */

import { _t, LOCALE } from './i18n.js';
import { els, Events, IS_NATIVE, load, logError, pl, save } from './core.js';
import { nativePlugin } from './recognition.js';
import { getCollection, WISHLIST } from './collection.js';
import { showToast } from './ui.js';

const BG_ALARM_KEY = 'ygo.bgAlarm';

const bgAlarmOn = () => load(BG_ALARM_KEY, false) === true;
const bgAlarmPlugin = () => (IS_NATIVE ? nativePlugin('YgoAlarms') : null);

// Was das Handy wissen muss – „hit“ = schon erreicht, wird nicht erneut gemeldet
function bgAlarmPayload() {
  const alarms = getCollection()
    .filter((e) => e.collectionId === WISHLIST && e.target != null)
    .map((e) => ({
      id: e.id,
      name: e.name,
      cardId: e.cardId ?? 0,
      lang: e.language === 'EN' ? '' : e.language.toLowerCase(),
      target: e.target,
      hit: e.price != null && e.price <= e.target,
    }));
  return {
    enabled: bgAlarmOn(),
    alarms,
    locale: LOCALE,
    texts: {
      title: _t('Preisalarm'),
      one: _t('{0} jetzt {1} (Ziel {2})'),
      many: _t('{0} Wunschkarten haben deinen Wunschpreis erreicht:'),
      channel: _t('Preisalarme'),
      channelInfo: _t('Meldet, wenn eine Karte auf deiner Wunschliste deinen Wunschpreis erreicht.'),
      testTitle: _t('Preisalarm läuft'),
      test: _t('{0} Wunschkarten geprüft – noch keine hat deinen Wunschpreis erreicht.'),
    },
  };
}

async function syncBgAlarm() {
  const plugin = bgAlarmPlugin();
  if (!plugin) return null;
  try {
    const status = await plugin.configure(bgAlarmPayload());
    renderBgAlarmStatus(status);
    return status;
  } catch (error) {
    logError('Preisalarm im Hintergrund', error);
    return null;
  }
}

let bgAlarmTimer = null;
function scheduleBgAlarmSync() {
  clearTimeout(bgAlarmTimer);
  bgAlarmTimer = setTimeout(syncBgAlarm, 1500);
}

function renderBgAlarmStatus(status) {
  if (!els.bgAlarmBox || !status) return;
  const count = bgAlarmPayload().alarms.length;
  els.bgAlarm.checked = bgAlarmOn();
  els.bgAlarmTest.hidden = !bgAlarmOn();
  let text;
  if (!bgAlarmOn()) text = _t('Aus – Alarme werden nur beim Öffnen der App geprüft.');
  else if (!status.granted) text = _t('Benachrichtigungen sind für die App ausgeschaltet – erlaube sie in den Android-Einstellungen.');
  else if (!count) text = _t('An – sobald du auf der Wunschliste einen Wunschpreis einträgst, wird geprüft.');
  else if (status.lastRun) text = _t('An · zuletzt im Hintergrund geprüft: {0} ({1})', new Date(status.lastRun).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }), pl(status.lastChecked, 'Karte', 'Karten'));
  else text = _t('An · die erste Prüfung im Hintergrund kommt in etwa einer Stunde.');
  els.bgAlarmStatus.textContent = text;
  els.alarmHint.textContent = bgAlarmOn() && status.granted
    ? _t('Die App prüft zusätzlich einmal am Tag beim Öffnen.')
    : _t('Die App prüft Preisalarme einmal am Tag beim Öffnen. Bei geschlossener App gibt es keine Meldung.');
}

async function toggleBgAlarm() {
  const plugin = bgAlarmPlugin();
  if (!plugin) return;
  if (els.bgAlarm.checked) {
    const status = await plugin.requestPermission().catch(() => ({ granted: false }));
    if (!status?.granted) {
      els.bgAlarm.checked = false;
      showToast(_t('Ohne Erlaubnis für Benachrichtigungen geht es nicht – du kannst sie in den Android-Einstellungen der App erlauben.'));
      return;
    }
  }
  save(BG_ALARM_KEY, els.bgAlarm.checked);
  await syncBgAlarm();
  if (bgAlarmOn()) showToast(_t('Preisalarm im Hintergrund ist an.'), { icon: 'bell' });
}

async function testBgAlarm() {
  els.bgAlarmTest.disabled = true;
  await syncBgAlarm();
  await bgAlarmPlugin()?.testNow().catch(() => {});
  showToast(_t('Prüfung läuft – in ein bis zwei Minuten kommt eine Benachrichtigung.'));
  setTimeout(() => { els.bgAlarmTest.disabled = false; }, 30_000);
}

export function initBgAlarm() {
  if (!bgAlarmPlugin() || !els.bgAlarmBox) return;
  els.bgAlarmBox.hidden = false;
  els.bgAlarm.addEventListener('change', toggleBgAlarm);
  els.bgAlarmTest.addEventListener('click', testBgAlarm);
  Events.on('collection:changed', scheduleBgAlarmSync);
  // zurück in der App: anzeigen, wann zuletzt im Hintergrund geprüft wurde
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') bgAlarmPlugin()?.status().then(renderBgAlarmStatus).catch(() => {});
  });
  syncBgAlarm();
}
