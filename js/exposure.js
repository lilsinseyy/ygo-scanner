import { _t, LOCALE } from './i18n.js';
import { clamp, CONFIG, els, setStatus } from './core.js';
import { load, save } from './store.js';

/* Belichtung: dunkler stellen gegen Spiegelungen (Chrome auf Android, wenn die Kamera es anbietet).
   Die Kamera übergibt nach jedem Start ihre Videospur (setupExposure) und meldet das Ende (stopExposure). */

/** @type {MediaStreamTrack | null} */
let track = null;
let deviceKey = ''; // Belichtung wird pro Kamera gespeichert
let exposureTimer = 0;

// Reicht die Belichtungskorrektur der Kamera nicht, geht es mit manueller Belichtungszeit
// noch bis zu EXTRA_STOPS Stufen dunkler (jede Stufe = halbe Belichtungszeit).
const EXTRA_STOPS = 4;
/**
 * @typedef {object} ExposureCaps
 * @property {{ min: number, max: number, step?: number } | null} ec  Belichtungskorrektur
 * @property {{ min: number, max: number, base: number, iso: number | null } | null} manual  Belichtungszeit
 */

/** @type {ExposureCaps | null} */
let exposureState = null;

/** @param {unknown} value */
const finite = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** @param {DoubleRange & { step?: number } | undefined} r @returns {r is { min: number, max: number, step?: number }} */
const isRange = (r) => finite(r?.min) != null && finite(r?.max) != null;

/** @returns {ExposureCaps | null} */
function readExposureCaps() {
  const caps = track?.getCapabilities?.() ?? {};
  const settings = track?.getSettings?.() ?? {};
  const range = caps.exposureCompensation;
  const ec = isRange(range) && range.max > range.min ? range : null;

  /** @type {ExposureCaps['manual']} */
  let manual = null;
  const time = caps.exposureTime;
  if (caps.exposureMode?.includes?.('manual') && isRange(time)) {
    // Aktuelle automatische Belichtungszeit als Ausgangspunkt (Einheit: 100 µs), sonst 1/60 s
    const base = clamp(finite(settings.exposureTime) ?? 166.7, time.min, time.max);
    manual = { min: time.min, max: time.max, base, iso: finite(settings.iso) };
  }
  return ec || manual ? { ec, manual } : null;
}

// Untergrenze des normalen Bereichs (darunter beginnt "extra dunkel")
const ecMin = () => exposureState?.ec?.min ?? 0;

/** @param {number} value */
function formatExposure(value) {
  const v = Math.round(value * 10) / 10;
  if (v === 0) return _t('0 (Auto)');
  const text = `${v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString(LOCALE)}`;
  return value < ecMin() - 0.01 ? `${text} extra` : text;
}

/** @param {number} value */
async function applyExposure(value) {
  if (!track || !exposureState) return;
  try {
    if (value >= ecMin() - 0.01 || !exposureState.manual) {
      /** @type {MediaTrackConstraintSet} */
      const constraint = { exposureMode: 'continuous' };
      if (exposureState.ec) constraint.exposureCompensation = clamp(value, exposureState.ec.min, exposureState.ec.max);
      await track.applyConstraints({ advanced: [constraint] });
    } else {
      // Manuell: Ausgangszeit um (Korrektur-Untergrenze + Zusatzstufen) halbieren
      const stops = -value; // gesamt dunkler als Auto, in Stufen
      const { min, max, base, iso } = exposureState.manual;
      /** @type {MediaTrackConstraintSet} */
      const constraint = { exposureMode: 'manual', exposureTime: clamp(base / 2 ** stops, min, max) };
      if (iso != null) constraint.iso = iso; // ISO festhalten, sonst hellt die Kamera wieder auf
      await track.applyConstraints({ advanced: [constraint] });
    }
  } catch {
    setStatus(_t('Belichtung'), _t('Die Kamera hat die Einstellung gerade abgelehnt.'));
  }
}

// Nach jedem Kamerastart: Fähigkeiten der neuen Videospur lesen und den Regler einrichten
/** @param {MediaStreamTrack | null} videoTrack @param {string | null} deviceId */
export async function setupExposure(videoTrack, deviceId) {
  track = videoTrack;
  deviceKey = deviceId ?? '';
  exposureState = readExposureCaps();
  els.exposureBox.hidden = !exposureState;
  if (!exposureState) return;
  const min = ecMin() - (exposureState.manual ? EXTRA_STOPS : 0);
  const max = exposureState.ec?.max ?? 0;
  els.exposureSlider.min = String(min);
  els.exposureSlider.max = String(max);
  els.exposureSlider.step = String(exposureState.ec?.step || 0.1);
  // Gespeicherten Wert wiederherstellen (pro Kamera)
  const saved = load(CONFIG.storage.exposure, {})[deviceKey] ?? 0;
  const value = clamp(saved, min, max);
  els.exposureSlider.value = String(value);
  els.exposureValue.textContent = formatExposure(value);
  if (value !== 0) await applyExposure(value);
}

function onExposureInput() {
  let value = Number(els.exposureSlider.value);
  if (Math.abs(value) < Number(els.exposureSlider.step) / 2) value = 0; // Raster-Rundung: exakt Auto
  els.exposureValue.textContent = formatExposure(value);
  clearTimeout(exposureTimer);
  exposureTimer = setTimeout(() => {
    applyExposure(value);
    const all = load(CONFIG.storage.exposure, {});
    all[deviceKey] = value;
    save(CONFIG.storage.exposure, all);
  }, 120); // nicht bei jeder Bewegung neu setzen
}

function resetExposure() {
  els.exposureSlider.value = '0';
  onExposureInput();
}

// Weicht die Belichtung von Auto ab? (dann kann das Foto anders hell sein als das Video)
export const exposureChanged = () => !els.exposureBox.hidden && Math.abs(Number(els.exposureSlider.value)) >= 0.05;

export function stopExposure() {
  clearTimeout(exposureTimer);
  track = null;
  exposureState = null;
  els.exposureBox.hidden = true;
}

export function initExposure() {
  els.exposureSlider.addEventListener('input', onExposureInput);
  els.exposureAuto.addEventListener('click', resetExposure);
}
