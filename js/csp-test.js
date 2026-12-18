import { el, IS_NATIVE } from './core.js';

// Nur in der Test-APK „CSP-Test“ (patch_android.py setzt data-csp-test): sie ist ohne die Ausnahme
// 'unsafe-inline' gebaut. Der Balken zeigt, ob Capacitor seine Brücke zu Android trotzdem einrichten konnte –
// ohne Brücke hält sich die App für die Web-Version (keine Google-Texterkennung, kein natives Teilen).
function showCspTest() {
  if (!('cspTest' in document.documentElement.dataset)) return;
  // native-bridge.js legt isPluginAvailable an; Android meldet darüber auch das eigene Plugin CardOcr
  const ok = IS_NATIVE && Boolean(window.Capacitor?.isPluginAvailable?.('CardOcr'));
  const text = ok
    ? 'CSP-Test: Android-Verbindung OK ✓ – bitte eine Karte scannen und die Vitrine teilen.'
    : 'CSP-Test: Android-Verbindung FEHLT ✗ – bitte Bescheid geben und die normale App wieder installieren.';
  document.body.prepend(el('div', text, { class: `csp-test-banner ${ok ? 'csp-test-ok' : 'csp-test-bad'}`, role: 'status' }));
}

showCspTest(); // Module laufen erst nach dem Einlesen der Seite: body ist da
