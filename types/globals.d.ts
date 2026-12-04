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
