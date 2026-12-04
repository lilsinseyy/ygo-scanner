import { _t, LOCALE } from './i18n.js';
import { clamp, CONFIG, ctx2d, el, els, errorText, session, setStatus, sleep, takeFile } from './core.js';
import { warmUp } from './recognition.js';
import { enhanceCardPhoto } from './photos.js';
import { Events } from './events.js';
import { load, save } from './store.js';

/** @type {MediaStream | null} */
let stream = null;
let torchOn = false;
/** @type {string | null} Kartenfoto in voller Auflösung vom letzten Kamera-Scan */
let lastCapturePhoto = null;

// Was mit einem aufgenommenen Bild passiert, legt der Scan fest (setCaptureHandler)
/** @type {(canvas: HTMLCanvasElement, source: string) => Promise<void>} */
let onCapture = async () => {};
/** @param {typeof onCapture} handler */
export function setCaptureHandler(handler) {
  onCapture = handler;
}

/* ---------- Kamera ---------- */

/* Kamera-Auswahl: Handys mit mehreren Rückkameras (z. B. Samsung Ultra) geben dem Browser
   oft zuerst eine Kamera ohne Blitz. Die App sucht dann einmalig die Rückkamera mit Licht
   und merkt sie sich. Über die Auswahl im Kamerabild lässt sich jede Kamera wählen. */

// Bis 4K: schärfere Fotos und mehr Details für Erkennung und Grading
export const CAMERA_SIZE = { width: { ideal: 3840 }, height: { ideal: 2160 } };

/** @param {string | null} deviceId  null = Rückkamera nach Wahl des Browsers */
function openCamera(deviceId) {
  const video = deviceId
    ? { deviceId: { exact: deviceId }, ...CAMERA_SIZE }
    : { facingMode: { ideal: 'environment' }, ...CAMERA_SIZE };
  return navigator.mediaDevices.getUserMedia({ video, audio: false });
}

/** @param {MediaStream | null} s */
const streamDeviceId = (s) => s?.getVideoTracks()[0]?.getSettings?.().deviceId ?? null;
/** @param {MediaStream | null} s */
const streamHasTorch = (s) => Boolean(s?.getVideoTracks()[0]?.getCapabilities?.().torch);
/** @param {MediaStream | null} s */
const stopStream = (s) => s?.getTracks().forEach((t) => t.stop());

// Manche Kameras melden den Blitz erst kurz nach dem Start
/** @param {MediaStream} s */
async function waitForTorch(s) {
  for (const ms of [0, 300, 700]) {
    await sleep(ms);
    if (streamHasTorch(s)) return true;
  }
  return false;
}

async function backCameras() {
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const back = cams.filter((d) => /back|rear|rück|environment|facing back/i.test(d.label));
  return back.length ? back : cams;
}

// Probiert die anderen Rückkameras durch und liefert die erste mit Licht (oder null)
/** @param {string | null} skipId */
async function findTorchCamera(skipId) {
  for (const cam of await backCameras()) {
    if (cam.deviceId === skipId) continue;
    /** @type {MediaStream | null} */
    let candidate = null;
    try {
      candidate = await openCamera(cam.deviceId);
      if (await waitForTorch(candidate)) return candidate;
    } catch {
      /* Kamera nicht nutzbar – nächste probieren */
    }
    stopStream(candidate);
  }
  return null;
}

async function fillCameraSelect() {
  const cams = await backCameras().catch(() => /** @type {MediaDeviceInfo[]} */ ([]));
  els.cameraSelect.replaceChildren();
  cams.forEach((cam, i) => {
    const option = el('option', _t('Kamera {0}', i + 1), { value: cam.deviceId });
    els.cameraSelect.append(option);
  });
  els.cameraSelect.value = streamDeviceId(stream) ?? '';
  els.cameraSelect.hidden = cams.length < 2;
}

/** @param {MediaStream} newStream */
function attachStream(newStream) {
  stream = newStream;
  els.camera.srcObject = stream;
  els.cameraWrap.classList.add('active');
  setCameraButton(true);
  els.scanButton.disabled = session.busy;
}

async function toggleCamera() {
  if (stream) {
    stopCamera();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus(_t('Kamera nicht verfügbar'),
      _t('Dein Browser unterstützt keinen Kamerazugriff oder die Seite läuft nicht über HTTPS.'));
    return;
  }

  els.startCamera.disabled = true;
  warmUp();
  try {
    const saved = load(CONFIG.storage.camera, null);
    let current;
    try {
      current = await openCamera(saved);
    } catch {
      current = await openCamera(null); // gespeicherte Kamera gibt es nicht mehr
    }

    // Noch keine Kamera gespeichert und kein Licht → einmalig die passende suchen
    if (!saved && !(await waitForTorch(current))) {
      setStatus(_t('Kamera wird eingerichtet…'), _t('Suche die Rückkamera mit Licht (nur beim ersten Mal).'));
      const originalId = streamDeviceId(current);
      stopStream(current);
      const withTorch = await findTorchCamera(originalId);
      current = withTorch ?? await openCamera(originalId).catch(() => openCamera(null));
    }
    save(CONFIG.storage.camera, streamDeviceId(current));

    attachStream(current);
    await fillCameraSelect();
    setStatus(_t('Kamera aktiv'), _t('Halte die Karte flach und gut beleuchtet ins Bild.'));
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = name === 'NotAllowedError'
      ? _t('Zugriff verweigert. Erlaube die Kamera in den Browser-Einstellungen.')
      : name === 'NotFoundError'
        ? _t('Keine Kamera gefunden.')
        : _t('Kamera konnte nicht gestartet werden.');
    setStatus(_t('Kamerafehler'), msg);
  } finally {
    els.startCamera.disabled = false;
  }
}

async function switchCamera() {
  const deviceId = els.cameraSelect.value;
  if (!deviceId || deviceId === streamDeviceId(stream)) return;
  stopStream(stream);
  torchOn = false;
  try {
    attachStream(await openCamera(deviceId));
    save(CONFIG.storage.camera, deviceId);
    setStatus(_t('Kamera gewechselt'), streamHasTorch(stream) ? _t('Diese Kamera hat Licht.') : _t('Prüfe, ob „Licht an“ erscheint.'));
  } catch {
    stopCamera();
    setStatus(_t('Kamerafehler'), _t('Diese Kamera ließ sich nicht starten. Wähle eine andere.'));
  }
}

export function stopCamera() {
  stream?.getTracks().forEach((track) => track.stop()); // schaltet auch das Licht aus
  stream = null;
  els.camera.srcObject = null;
  els.cameraWrap.classList.remove('active');
  els.cameraSelect.hidden = true;
  els.exposureBox.hidden = true;
  torchOn = false;
  els.torchButton.hidden = true;
  updateTorchButton();
  setCameraButton(false);
  els.scanButton.disabled = true;
}

/* Taschenlampe – nur wo der Browser sie anbietet (Chrome auf Android, nicht iPhone) */

function videoTrack() {
  return stream?.getVideoTracks()[0] ?? null;
}

function hasTorch() {
  return Boolean(videoTrack()?.getCapabilities?.().torch);
}

// Manche Handys melden den Blitz erst kurz nach dem Kamerastart → mehrmals nachsehen
/* Belichtung: dunkler stellen gegen Spiegelungen (Chrome auf Android, wenn die Kamera es anbietet) */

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
  const track = videoTrack();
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
  const track = videoTrack();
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

async function setupExposure() {
  exposureState = readExposureCaps();
  els.exposureBox.hidden = !exposureState;
  if (!exposureState) return;
  const min = ecMin() - (exposureState.manual ? EXTRA_STOPS : 0);
  const max = exposureState.ec?.max ?? 0;
  els.exposureSlider.min = String(min);
  els.exposureSlider.max = String(max);
  els.exposureSlider.step = String(exposureState.ec?.step || 0.1);
  // Gespeicherten Wert wiederherstellen (pro Kamera)
  const saved = load(CONFIG.storage.exposure, {})[streamDeviceId(stream) ?? ''] ?? 0;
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
    all[streamDeviceId(stream) ?? ''] = value;
    save(CONFIG.storage.exposure, all);
  }, 120); // nicht bei jeder Bewegung neu setzen
}

function resetExposure() {
  els.exposureSlider.value = '0';
  onExposureInput();
}

const exposureChanged = () => !els.exposureBox.hidden && Math.abs(Number(els.exposureSlider.value)) >= 0.05;

// Mittlere Helligkeit eines Bildausschnitts (für den Vergleich Foto ↔ Video)
/** @param {Picture} source @param {Crop} crop */
function meanLuma(source, crop) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = ctx2d(c, { willReadFrequently: true });
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, 48, 48);
  const { data } = ctx.getImageData(0, 0, 48, 48);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return sum / (48 * 48);
}

function setupTorch() {
  setupExposure();
  torchOn = false;
  updateTorchButton();
  els.torchButton.hidden = !hasTorch();
  [500, 1500, 3000].forEach((ms) => setTimeout(() => {
    if (stream && hasTorch()) els.torchButton.hidden = false;
  }, ms));
}

function updateTorchButton() {
  els.torchButton.textContent = torchOn ? _t('Licht aus') : _t('Licht an');
  els.torchButton.setAttribute('aria-pressed', String(torchOn));
}

async function toggleTorch() {
  const track = videoTrack();
  if (!track) return;
  try {
    await track.applyConstraints({ advanced: [{ torch: !torchOn }] });
    torchOn = !torchOn;
    updateTorchButton();
  } catch {
    // Knopf nicht verstecken – oft klappt es beim nächsten Versuch
    setStatus(_t('Licht nicht verfügbar'), _t('Das Licht ließ sich gerade nicht schalten. Versuche es nochmal oder starte die Kamera neu.'));
  }
}

/* Aufnahme: nur den Bereich im Scan-Rahmen ausschneiden */

/** @param {HTMLVideoElement} video @returns {Crop} */
function frameCropRect(video) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const vr = video.getBoundingClientRect();
  const fr = els.scanFrame.getBoundingClientRect();
  if (!vr.width || !vr.height || !fr.width || !fr.height) return { sx: 0, sy: 0, sw: vw, sh: vh };

  // Video wird per object-fit: cover skaliert und mittig beschnitten → zurückrechnen
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const offsetX = (vr.width - vw * scale) / 2;
  const offsetY = (vr.height - vh * scale) / 2;

  const pad = 0.03; // etwas Rand, falls die Karte nicht ganz exakt im Rahmen liegt
  const fx = fr.left - vr.left - fr.width * pad;
  const fy = fr.top - vr.top - fr.height * pad;
  const fw = fr.width * (1 + 2 * pad);
  const fh = fr.height * (1 + 2 * pad);

  const sx = clamp((fx - offsetX) / scale, 0, vw - 1);
  const sy = clamp((fy - offsetY) / scale, 0, vh - 1);
  return {
    sx,
    sy,
    sw: clamp(fw / scale, 1, vw - sx),
    sh: clamp(fh / scale, 1, vh - sy),
  };
}

// Liefert den Bildausschnitt des Rahmens; nutzt ein echtes Foto (volle Kamera-Auflösung),
// wenn der Browser das kann (Chrome auf Android), sonst ein Standbild aus dem Video.
async function captureCard() {
  const video = els.camera;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const rect = frameCropRect(video);
  const norm = { x: rect.sx / vw, y: rect.sy / vh, w: rect.sw / vw, h: rect.sh / vh };

  // Rückmeldung: kurzes Vibrieren + Aufblitzen des Rahmens
  navigator.vibrate?.(40);
  els.cameraWrap.classList.remove('flash');
  void els.cameraWrap.offsetWidth; // Animation neu starten
  els.cameraWrap.classList.add('flash');

  /** @type {CanvasImageSource} */
  let source = video;
  let crop = rect;
  let mode = 'Video';

  const photo = await takeFullPhoto();
  if (photo) {
    const mapped = mapToPhoto(norm, vw, vh, photo.width, photo.height);
    // Manche Handys ignorieren beim Foto die eingestellte Belichtung → dann ist das Foto
    // deutlich heller als die Vorschau, und das (dunklere) Videobild ist die bessere Wahl
    const ignoresExposure = mapped && exposureChanged()
      && meanLuma(photo, mapped) > meanLuma(video, rect) * 1.15 + 5;
    // Nur verwenden, wenn das Foto wirklich mehr Pixel hat und das Format passt
    if (mapped && mapped.sw > rect.sw * 1.2 && !ignoresExposure) {
      source = photo;
      crop = mapped;
      mode = 'Foto';
    }
  }

  // Auf max. 2000 px Höhe begrenzen (reicht für kleine Schrift, schont den Speicher)
  const scale = Math.min(1, 2000 / crop.sh);
  const canvas = els.canvas;
  canvas.width = Math.round(crop.sw * scale);
  canvas.height = Math.round(crop.sh * scale);
  const ctx = ctx2d(canvas);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height);
  // Kartenfoto für Sammlung/Ordner direkt aus der vollen Auflösung (bis 4K je nach Einstellung)
  try {
    lastCapturePhoto = enhanceCardPhoto(source, crop);
  } catch {
    lastCapturePhoto = null;
  }
  photo?.close?.();

  session.lastCaptureInfo = `${mode} ${canvas.width}×${canvas.height}`;
  return canvas;
}

async function takeFullPhoto() {
  const track = videoTrack();
  if (!track || !('ImageCapture' in window)) return null;
  try {
    const capture = new ImageCapture(track);
    // Automatischen Blitz beim Foto verhindern – er spiegelt auf Foil-Karten extrem
    const photoCaps = await capture.getPhotoCapabilities?.().catch(() => null);
    /** @type {PhotoSettings | undefined} */
    const settings = photoCaps?.fillLightMode?.includes('off') ? { fillLightMode: 'off' } : undefined;
    const blob = await capture.takePhoto(settings);
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    // Manche Geräte schalten beim Foto das Licht aus → wieder einschalten
    if (torchOn) track.applyConstraints({ advanced: [{ torch: true }] }).catch(() => {});
    return bitmap;
  } catch (err) {
    console.warn('Foto nicht möglich, nutze Video-Standbild', err);
    return null;
  }
}

// Rechnet den Rahmen (relativ zum Videobild) auf das Foto um.
// Annahme: das Video ist ein mittiger Ausschnitt des Fotos (typisch bei Handykameras).
/**
 * @param {{ x: number, y: number, w: number, h: number }} norm  Rahmen als Anteil des Videobilds
 * @param {number} vw @param {number} vh  Videogröße
 * @param {number} pw @param {number} ph  Fotogröße
 * @returns {Crop | null}
 */
function mapToPhoto(norm, vw, vh, pw, ph) {
  const videoAspect = vw / vh;
  const photoAspect = pw / ph;
  if ((videoAspect > 1) !== (photoAspect > 1)) return null; // Hoch-/Querformat passt nicht
  let cw = pw;
  let ch = ph;
  if (photoAspect > videoAspect) cw = ph * videoAspect;
  else ch = pw / videoAspect;
  const cx = (pw - cw) / 2;
  const cy = (ph - ch) / 2;
  return { sx: cx + norm.x * cw, sy: cy + norm.y * ch, sw: norm.w * cw, sh: norm.h * ch };
}

/* ---------- Upload ---------- */

/** @param {Blob} file @returns {Promise<HTMLImageElement>} */
export function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(_t('Bild konnte nicht geladen werden.'))); };
    img.src = url;
  });
}

/** @param {Event} event */
async function handleUpload(event) {
  const file = takeFile(event);
  if (!file || session.busy) return;

  if (!file.type.startsWith('image/')) {
    setStatus(_t('Ungültige Datei'), _t('Bitte wähle ein Bild aus.'));
    return;
  }

  try {
    const img = await loadImage(file);
    const scale = Math.min(1, CONFIG.maxImageSize / Math.max(img.width, img.height));
    const canvas = els.canvas;
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    ctx2d(canvas).drawImage(img, 0, 0, canvas.width, canvas.height);
    session.lastCaptureInfo = `Upload ${canvas.width}×${canvas.height}`;
    await onCapture(canvas, 'Upload');
  } catch (err) {
    setStatus(_t('Fehler'), errorText(err));
  }
}

async function handleScan() {
  if (session.busy) return;
  setBusy(true);
  setStatus(_t('Aufnahme…'), _t('Karte ruhig halten.'));
  /** @type {HTMLCanvasElement | null} */
  let canvas = null;
  try {
    canvas = await captureCard();
  } finally {
    setBusy(false);
  }
  if (!canvas) {
    setStatus(_t('Kein Bild'), _t('Die Kamera liefert noch kein Bild. Versuche es gleich noch einmal.'));
    return;
  }
  await onCapture(canvas, _t('Kamera'));
}

/* Platzhalter bei ausgeschalteter Kamera: zeigt die zuletzt gescannte Karte */

const LAST_SCAN_KEY = 'ygo.lastScan';

/** @param {HTMLCanvasElement} canvas @param {string} name */
export function rememberLastScan(canvas, name) {
  try {
    const scale = Math.min(1, 360 / canvas.height);
    const thumb = document.createElement('canvas');
    thumb.width = Math.round(canvas.width * scale);
    thumb.height = Math.round(canvas.height * scale);
    ctx2d(thumb).drawImage(canvas, 0, 0, thumb.width, thumb.height);
    const preview = thumb.toDataURL('image/jpeg', 0.8);
    session.lastScanPhoto = lastCapturePhoto ?? enhanceCardPhoto(canvas);
    lastCapturePhoto = null;
    session.lastScanFull = canvas.toDataURL('image/jpeg', 0.92);
    save(LAST_SCAN_KEY, { image: preview, name: name || '' });
    if (name) Events.emit('scan:recognized', { name });
  } catch {
    /* nur Komfort – wenn es nicht klappt, bleibt der Platzhalter ohne Bild */
  }
  renderCameraPlaceholder();
}

function renderCameraPlaceholder() {
  const last = load(LAST_SCAN_KEY, null);
  const hasScan = typeof last?.image === 'string' && last.image.startsWith('data:image/');
  els.lastScanImg.hidden = !hasScan;
  if (hasScan) els.lastScanImg.src = last.image;
  els.lastScanImg.parentElement?.classList.toggle('has-scan', hasScan);
  els.placeholderText.textContent = hasScan ? _t('Nächste Karte scannen') : _t('Tippen, um die Kamera zu starten');
  els.placeholderSub.textContent = hasScan
    ? (last.name ? _t('Zuletzt: {0}', last.name) : _t('Tippen, um die Kamera zu starten'))
    : _t('Karte danach in den Rahmen legen');
}

/** @param {boolean} on */
function setCameraButton(on) {
  els.startCameraLabel.textContent = on ? _t('Kamera aus') : _t('Kamera an');
  els.startCamera.setAttribute('aria-pressed', String(on));
  els.startCamera.setAttribute('aria-label', on ? _t('Kamera ausschalten') : _t('Kamera einschalten'));
  // Beim Einschalten das ganze Kamerabild samt Auslöser ins Bild holen
  if (on) els.cameraWrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

export function initCamera() {
  // anderer Bereich → Kamera & Licht aus, spart Akku
  Events.on('tab:shown', ({ tab }) => { if (tab !== 'scan' && stream && !session.busy) stopCamera(); });
  els.startCamera.addEventListener('click', toggleCamera);
  els.cameraPlaceholder.addEventListener('click', () => { if (!stream) toggleCamera(); }); // Platzhalter antippen = Kamera an
  renderCameraPlaceholder();
  els.torchButton.addEventListener('click', toggleTorch);
  els.cameraSelect.addEventListener('change', switchCamera);
  els.exposureSlider.addEventListener('input', onExposureInput);
  els.exposureAuto.addEventListener('click', resetExposure);
  els.camera.addEventListener('loadedmetadata', setupTorch); // Fähigkeiten erst nach Start bekannt
  els.scanButton.addEventListener('click', handleScan);
  els.imageInput.addEventListener('change', handleUpload);
  els.imageInput.addEventListener('click', warmUp); // Datei-Dialog offen → schon mal laden

  // Kamera freigeben, wenn die App in den Hintergrund geht
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && stream) stopCamera();
  });
}

/** @param {boolean} state */
export function setBusy(state) {
  session.busy = state;
  els.scanButton.disabled = state || !stream;
  els.priceButton.disabled = state;
  els.imageInput.disabled = state;
}
