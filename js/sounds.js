import { _t } from './i18n.js';
import { els, targetClosest } from './core.js';
import { logError } from './errorlog.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { showToast } from './toast.js';

const SOUND_KEY = 'ygo.sound';
const SOUND_VOLUME_KEY = 'ygo.soundVolume';
/** @type {Record<string, number>} */
const SOUND_LEVELS = { leise: 0.35, mittel: 0.7, laut: 1 };

export const Sounds = (() => {
  /** @type {{ ctx: AudioContext | OfflineAudioContext, master: GainNode, noise: AudioBuffer } | null} */
  let audio = null;
  let lastScan = 0;

  const enabled = () => load(SOUND_KEY, true) !== false;
  const level = () => SOUND_LEVELS[load(SOUND_VOLUME_KEY, 'mittel')] ?? SOUND_LEVELS.mittel;

  // 2 s weißes Rauschen als Grundstoff für Wischen und Rascheln
  /** @param {BaseAudioContext} ctx */
  function whiteNoise(ctx) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Audio darf erst nach einer Berührung starten (Regel von Browser/Android)
  function ensure() {
    if (audio) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
      return audio;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = level();
    // sanfter Begrenzer: nichts übersteuert, auch wenn Klänge sich überlagern
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 8;
    master.connect(limiter).connect(ctx.destination);
    audio = { ctx, master, noise: whiteNoise(ctx) };
    return audio;
  }

  // Klänge laufen nur nach ensure(), dann steht der Audio-Graph
  function graph() {
    if (!audio) throw new Error('Audio nicht gestartet');
    return audio;
  }

  /** @param {GainNode} gain @param {number} t @param {number} attack @param {number} peak @param {number} decay */
  function env(gain, t, attack, peak, decay) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  /**
   * @param {number} freq
   * @param {number} t
   * @param {{ type?: OscillatorType, peak?: number, attack?: number, decay?: number, detune?: number, to?: number }} [options]
   */
  function tone(freq, t, { type = 'sine', peak = 0.2, attack = 0.005, decay = 0.4, detune = 0, to = 0 } = {}) {
    const { ctx, master } = graph();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    osc.detune.value = detune;
    env(g, t, attack, peak, decay);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  /**
   * @param {number} t
   * @param {number} dur
   * @param {{ peak?: number, attack?: number, filter?: BiquadFilterType, from?: number, to?: number, q?: number,
   *   offset?: number, shape?: number[][] | null }} [options]
   */
  function noiseBurst(t, dur, { peak = 0.3, attack = 0.01, filter = 'bandpass', from = 1000, to = 1000, q = 1, offset = 0, shape = null } = {}) {
    const { ctx, master, noise } = graph();
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    if (shape) {
      // eigene Hüllkurve: Liste von [Zeitanteil, Lautstärke]
      g.gain.setValueAtTime(0.0001, t);
      shape.forEach(([at, v]) => g.gain.linearRampToValueAtTime(Math.max(0.0001, v * peak), t + at * dur));
    } else {
      env(g, t, attack, peak, dur - attack);
    }
    src.connect(f).connect(g).connect(master);
    src.start(t, offset % 1.5);
    src.stop(t + dur + 0.05);
  }

  /** @type {Record<string, (t: number) => void>} */
  const RECIPES = {
    // Karte erkannt: zwei helle Glockentöne (E6 → H6) mit Obertönen
    scan(t) {
      [[1318.5, 0], [1975.5, 0.07]].forEach(([f, dt]) => {
        tone(f, t + dt, { peak: 0.16, decay: 0.45 });
        tone(f * 2, t + dt, { peak: 0.04, decay: 0.25 });
        tone(f * 3.01, t + dt, { peak: 0.015, decay: 0.12 });
      });
      noiseBurst(t, 0.05, { peak: 0.03, filter: 'highpass', from: 6000, to: 6000, q: 0.7 });
    },
    // Karte gleitet in die Hülle: Wischen von hell nach dunkel, dann „Tock“
    sort(t) {
      noiseBurst(t, 0.17, { peak: 0.22, filter: 'bandpass', from: 2600, to: 700, q: 1.4, shape: [[0.2, 1], [0.7, 0.6], [1, 0]] });
      tone(190, t + 0.15, { peak: 0.2, attack: 0.003, decay: 0.09, to: 95 });
      noiseBurst(t + 0.15, 0.04, { peak: 0.08, filter: 'lowpass', from: 1500, to: 400, q: 0.7 });
    },
  };

  return {
    /** @param {string} name */
    play(name) {
      if (!enabled() || !RECIPES[name]) return false;
      try {
        const live = ensure();
        if (!live) return false;
        live.master.gain.value = level();
        let t = live.ctx.currentTime + 0.01;
        // Serien-Scan: erkannt + einsortiert fast gleichzeitig → hintereinander statt übereinander
        if (name === 'sort' && performance.now() - lastScan < 300) t += 0.22;
        if (name === 'scan') lastScan = performance.now();
        RECIPES[name](t);
        Sounds.played.push(name);
        return true;
      } catch (error) {
        logError('Sound', error);
        return false;
      }
    },
    unlock: () => { if (enabled()) ensure(); },
    // für Tests: Klang offline berechnen und Lautheit messen
    /** @param {string} name */
    async render(name) {
      const saved = audio;
      const ctx = new OfflineAudioContext(1, 44100, 44100);
      const master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      audio = { ctx, master, noise: whiteNoise(ctx) };
      RECIPES[name](0.01);
      const buf = await ctx.startRendering();
      audio = saved;
      const data = buf.getChannelData(0);
      let peak = 0;
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const a = Math.abs(data[i]);
        if (a > peak) peak = a;
        if (a > 0.003) last = i;
      }
      return { peak: Math.round(peak * 100) / 100, ms: Math.round((last / 44100) * 1000) };
    },
    /** @type {string[]} */
    played: [],
  };
})();

export function initSounds() {
  window.addEventListener('pointerdown', Sounds.unlock, { capture: true, passive: true });
  Events.on('scan:recognized', () => Sounds.play('scan'));
  Events.on('card:added', () => Sounds.play('sort'));

  els.soundToggle.checked = load(SOUND_KEY, true) !== false;
  els.soundVolume.value = load(SOUND_VOLUME_KEY, 'mittel');
  els.soundToggle.addEventListener('change', () => {
    save(SOUND_KEY, els.soundToggle.checked);
    if (els.soundToggle.checked) Sounds.play('scan');
  });
  els.soundVolume.addEventListener('change', () => {
    save(SOUND_VOLUME_KEY, els.soundVolume.value);
    Sounds.play('scan');
  });
  els.soundPreview.addEventListener('click', (event) => {
    const button = targetClosest(event, 'button[data-sound]');
    if (!button) return;
    if (!Sounds.play(button.dataset.sound ?? '')) showToast(_t('Soundeffekte sind ausgeschaltet.'));
  });
}
