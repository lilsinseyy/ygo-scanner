'use strict';

/* =========================================================
   YGO Scanner – js/sounds.js
   Soundeffekte, direkt per Klangsynthese erzeugt (Web Audio) –
   keine Sounddateien, keine Lizenzen, kaum Speicher.
     scan   heller „Bling“: Karte erkannt
     sort   Karte gleitet in die Hülle + leises „Tock“
     page   Papier-Rascheln beim Umblättern
   ========================================================= */

const SOUND_KEY = 'ygo.sound';           // an/aus
const SOUND_VOLUME_KEY = 'ygo.soundVolume';
const SOUND_LEVELS = { leise: 0.35, mittel: 0.7, laut: 1 };

/* Umblätter-Geräusch Sample für Sample berechnen:
   1. Anheben – dichtes Knistern (Papier/Plastikhülle biegt sich)
   2. Schwung – Luftzug, Tonhöhe steigt beim Drehen und fällt wieder
   3. Biegen kurz vor dem Landen – noch einmal Knistern
   4. Landen – leises, dumpfes Klatschen */
function pageTurnSamples(sr, seed = 1) {
  let r = seed * 9301 + 49297;
  const rand = () => {
    r = (Math.imul(r, 1103515245) + 12345) >>> 0;
    return r / 4294967296;
  };
  const len = Math.round(sr * 0.56);
  const out = new Float32Array(len);

  // 2. Schwung: Rauschen durch ein mitlaufendes Bandpass-Filter (State-Variable-Filter)
  // zwei Filterstufen hintereinander → steilere Flanken, kein Zischen
  let low = 0;
  let band = 0;
  let low2 = 0;
  let band2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if (t < 0.05 || t > 0.47) continue;
    const fc = t < 0.23 ? 700 * (2800 / 700) ** ((t - 0.05) / 0.18) : 2800 * (900 / 2800) ** Math.min(1, (t - 0.23) / 0.22);
    const f = 2 * Math.sin((Math.PI * Math.min(fc, sr / 6)) / sr);
    const x = rand() * 2 - 1;
    low += f * band;
    band += f * (x - low - 1.2 * band);
    low2 += f * band2;
    band2 += f * (band - low2 - 1.2 * band2);
    const out1 = band2 * 2.2;
    const w = Math.sin((Math.PI * (t - 0.05)) / 0.42) ** 2; // weicher Bogen
    out[i] += out1 * w;
  }

  // 1. + 3. Knistern: viele kurze, hochfrequente Körnchen
  const grains = new Float32Array(len);
  const addGrains = (from, to, count, strength) => {
    for (let n = 0; n < count; n++) {
      const start = Math.floor(sr * (from + (to - from) * rand() ** 1.4));
      const amp = strength * (0.25 + rand() * 0.75);
      const dur = Math.floor(sr * (0.0008 + rand() * 0.0035));
      for (let j = 0; j < dur && start + j < len; j++) grains[start + j] += (rand() * 2 - 1) * amp * Math.exp(-j / (dur / 3));
    }
  };
  addGrains(0.0, 0.13, 80, 1.4);
  addGrains(0.1, 0.33, 18, 0.5);
  addGrains(0.33, 0.43, 30, 0.9);
  // Knistern auf den Papier-Bereich begrenzen (ca. 1,5–5 kHz): Hochpass + Tiefpass
  let prevIn = 0;
  let prevOut = 0;
  let smooth = 0;
  const lpK = 1 - Math.exp((-2 * Math.PI * 5000) / sr);
  for (let i = 0; i < len; i++) {
    const y = 0.8 * (prevOut + grains[i] - prevIn);
    prevIn = grains[i];
    prevOut = y;
    smooth += lpK * (y - smooth);
    out[i] += smooth * 0.9;
  }

  // 4. Landen: tiefes, kurzes Rauschen + ganz leiser Grundton
  const land = Math.floor(sr * 0.43);
  let lp = 0;
  for (let j = 0; j < sr * 0.08 && land + j < len; j++) {
    const e = Math.exp(-j / (sr * 0.014));
    lp += 0.08 * ((rand() * 2 - 1) - lp);
    out[land + j] += lp * 3.4 * e + Math.sin((2 * Math.PI * 140 * j) / sr) * 0.09 * e;
  }

  // auf eine angenehme Spitze bringen, Anfang/Ende weich
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
  const k = peak ? 0.8 / peak : 1;
  for (let i = 0; i < len; i++) {
    const fade = Math.min(1, i / (sr * 0.003), (len - i) / (sr * 0.02));
    out[i] *= k * fade;
  }
  return out;
}

const Sounds = (() => {
  let ctx = null;
  let master = null;
  let noise = null;
  let lastScan = 0;
  let pageBuffers = [];

  const enabled = () => load(SOUND_KEY, true) !== false;
  const level = () => SOUND_LEVELS[load(SOUND_VOLUME_KEY, 'mittel')] ?? SOUND_LEVELS.mittel;

  // Audio darf erst nach einer Berührung starten (Regel von Browser/Android)
  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = level();
    // sanfter Begrenzer: nichts übersteuert, auch wenn Klänge sich überlagern
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 8;
    master.connect(limiter).connect(ctx.destination);
    // 2 s weißes Rauschen als Grundstoff für Wischen und Rascheln
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function env(gain, t, attack, peak, decay) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function tone(freq, t, { type = 'sine', peak = 0.2, attack = 0.005, decay = 0.4, detune = 0, to = null, out = master } = {}) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    osc.detune.value = detune;
    env(g, t, attack, peak, decay);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  function noiseBurst(t, dur, { peak = 0.3, attack = 0.01, filter = 'bandpass', from = 1000, to = 1000, q = 1, offset = 0, shape = null } = {}) {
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

  const RECIPES = {
    // Karte erkannt: zwei helle Glockentöne (E6 → H6) mit Obertönen
    scan(t) {
      [[1318.5, 0], [1975.5, 0.07]].forEach(([f, dt]) => {
        tone(f, t + dt, { peak: 0.16, decay: 0.45 });
        tone(f * 2, t + dt, { peak: 0.04, decay: 0.25 });
        tone(f * 3.01, t + dt, { peak: 0.015, decay: 0.12 });
      });
      noiseBurst(t, 0.05, { peak: 0.03, filter: 'highpass', from: 6000, to: 6000, q: 0.7 }); // feines Funkeln
    },
    // Karte gleitet in die Hülle: Wischen von hell nach dunkel, dann „Tock“
    sort(t) {
      noiseBurst(t, 0.17, { peak: 0.22, filter: 'bandpass', from: 2600, to: 700, q: 1.4, shape: [[0.2, 1], [0.7, 0.6], [1, 0]] });
      tone(190, t + 0.15, { peak: 0.2, attack: 0.003, decay: 0.09, to: 95 });
      noiseBurst(t + 0.15, 0.04, { peak: 0.08, filter: 'lowpass', from: 1500, to: 400, q: 0.7 });
    },
    // Umblättern: fertig berechnetes Geräusch (siehe pageTurnSamples), zufällige Variante
    page(t) {
      if (!pageBuffers.length || pageBuffers[0].sampleRate !== ctx.sampleRate) {
        pageBuffers = [1, 2, 3].map((seed) => {
          const data = pageTurnSamples(ctx.sampleRate, seed);
          const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
          buf.getChannelData(0).set(data);
          return buf;
        });
      }
      const src = ctx.createBufferSource();
      src.buffer = pageBuffers[Math.floor(Math.random() * pageBuffers.length)];
      src.playbackRate.value = 0.96 + Math.random() * 0.08; // jedes Blatt etwas anders
      const g = ctx.createGain();
      g.gain.value = 0.9;
      src.connect(g).connect(master);
      src.start(t);
    },
  };

  return {
    play(name) {
      if (!enabled() || !RECIPES[name]) return false;
      try {
        if (!ensure()) return false;
        master.gain.value = level();
        let t = ctx.currentTime + 0.01;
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
    async render(name) {
      const OC = window.OfflineAudioContext;
      const saved = [ctx, master, noise];
      ctx = new OC(1, 44100, 44100);
      master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, 88200, 44100);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      RECIPES[name](0.01);
      const buf = await ctx.startRendering();
      [ctx, master, noise] = saved;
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
    played: [],
  };
})();

function initSounds() {
  window.addEventListener('pointerdown', Sounds.unlock, { capture: true, passive: true });
  Events.on('scan:recognized', () => Sounds.play('scan'));
  Events.on('card:added', () => Sounds.play('sort'));
  Events.on('binder:turn', () => Sounds.play('page'));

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
    const button = event.target.closest('button[data-sound]');
    if (!button) return;
    if (!Sounds.play(button.dataset.sound)) showToast('Soundeffekte sind ausgeschaltet.');
  });
}
