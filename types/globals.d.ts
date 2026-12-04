// Browser- und App-Erweiterungen, die nicht in den Standard-Typen stehen.

interface Window {
  /** Capacitor-Brücke, nur in der Android-App vorhanden */
  Capacitor?: any;
  /** Tesseract.js, wird bei Bedarf nachgeladen */
  Tesseract?: any;
  /** ältere Safari-Versionen */
  webkitAudioContext?: typeof AudioContext;
  /** Barcode-Erkennung von Chrome (QR-Codes) */
  BarcodeDetector?: any;
}

/** Daten haben sich in einem anderen Tab geändert (js/core.js) */
interface WindowEventMap {
  'ygo-store': CustomEvent<{ key: string }>;
}

/** Kamera-Erweiterungen von Chrome auf Android (Licht, Belichtung) */
interface MediaTrackCapabilities {
  torch?: boolean;
  exposureCompensation?: DoubleRange & { step?: number };
  exposureTime?: DoubleRange;
  exposureMode?: string[];
}

interface MediaTrackSettings {
  exposureTime?: number;
  iso?: number;
}

interface MediaTrackConstraintSet {
  torch?: boolean;
  exposureMode?: string;
  exposureCompensation?: number;
  exposureTime?: number;
  iso?: number;
}

/** Tesseract.js-Worker (die Bibliothek wird nachgeladen und bringt keine Typen mit) */
type TesseractWorker = any;
