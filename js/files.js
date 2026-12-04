// Dateien speichern und Texte teilen (Browser-Download oder Android-Teilen-Menü)

import { _t } from './i18n.js';
import { el, IS_NATIVE, nativePlugin } from './core.js';
import { showToast } from './toast.js';

// Text teilen (Android-Teilen-Menü / Browser) oder notfalls in die Zwischenablage
export async function shareText(title, text) {
  try {
    if (IS_NATIVE && nativePlugin('Share')?.share) {
      await nativePlugin('Share').share({ title, text, dialogTitle: _t('Liste teilen') });
    } else if (navigator.share) {
      await navigator.share({ title, text });
    } else {
      await navigator.clipboard.writeText(text);
      showToast(_t('Liste in die Zwischenablage kopiert.'));
    }
  } catch (err) {
    if (err?.name !== 'AbortError' && !/cancel/i.test(err?.message ?? '')) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(_t('Liste in die Zwischenablage kopiert.'));
      } catch {
        showToast(_t('Teilen nicht möglich.'));
      }
    }
  }
}

// In der Android-App gibt es keine Browser-Downloads → Datei speichern und Teilen-Menü öffnen
async function shareFileNative(filename, content) {
  const { Filesystem, Share } = window.Capacitor.Plugins;
  const file = await Filesystem.writeFile({ path: filename, data: content, directory: 'CACHE', encoding: 'utf8' });
  await Share.share({ title: filename, files: [file.uri], dialogTitle: _t('Datei speichern oder teilen') });
}

export function downloadFile(filename, content, type) {
  if (IS_NATIVE) {
    shareFileNative(filename, content).catch((err) => {
      if (!/cancel/i.test(err?.message ?? '')) showToast(_t('Export fehlgeschlagen: {0}', err.message));
    });
    return;
  }
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = el('a', null, { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
