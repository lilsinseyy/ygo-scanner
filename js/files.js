// Dateien speichern und Texte teilen (Browser-Download oder Android-Teilen-Menü)

import { _t } from './i18n.js';
import { el, errorText, IS_NATIVE, nativePlugin } from './core.js';
import { showToast } from './toast.js';

// Text teilen (Android-Teilen-Menü / Browser) oder notfalls in die Zwischenablage
/** @param {string} title @param {string} text */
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
    if (!(err instanceof Error) || (err.name !== 'AbortError' && !/cancel/i.test(err.message))) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(_t('Liste in die Zwischenablage kopiert.'));
      } catch {
        showToast(_t('Teilen nicht möglich.'));
      }
    }
  }
}

// Große Texte stückweise in eine Android-Datei schreiben. Ein einziger writeFile-Aufruf schickt den ganzen Text auf
// einmal über die Brücke zu Android; Android legt davon mehrere Kopien an. Bei einer Sicherung mit vielen Fotos
// (Dutzende MB) reicht der Arbeitsspeicher der App dafür nicht, und Android beendet sie ohne Meldung.
export const NATIVE_CHUNK = 1_000_000; // Zeichen je Aufruf (≈ 1–2 MB)

/**
 * @param {any} fs  Capacitor-Filesystem
 * @param {{ path: string, directory: string, text: string, recursive?: boolean }} file
 * @param {number} [chunk]
 * @returns {Promise<{ uri?: string }>} Ergebnis des ersten Aufrufs (enthält die Adresse der Datei)
 */
export async function writeTextInChunks(fs, { path, directory, text, recursive = false }, chunk = NATIVE_CHUNK) {
  let result = {};
  let from = 0;
  do {
    let to = Math.min(from + chunk, text.length);
    // ein Zeichen aus zwei Hälften (z. B. Emoji) nicht zerteilen – sonst stünde in der Datei Unsinn
    const last = text.charCodeAt(to - 1);
    if (to < text.length && to - from > 1 && last >= 0xd800 && last <= 0xdbff) to -= 1;
    const data = text.slice(from, to);
    if (from === 0) result = (await fs.writeFile({ path, directory, data, encoding: 'utf8', recursive })) ?? {};
    else await fs.appendFile({ path, directory, data, encoding: 'utf8' });
    from = to;
  } while (from < text.length);
  return result;
}

// In der Android-App gibt es keine Browser-Downloads → Datei speichern und Teilen-Menü öffnen
/** @param {string} filename @param {string} content */
async function shareFileNative(filename, content) {
  const { Filesystem, Share } = window.Capacitor.Plugins;
  const file = await writeTextInChunks(Filesystem, { path: filename, directory: 'CACHE', text: content });
  await Share.share({ title: filename, files: [file.uri], dialogTitle: _t('Datei speichern oder teilen') });
}

/** @param {string} filename @param {string} content @param {string} type  MIME-Typ */
export function downloadFile(filename, content, type) {
  if (IS_NATIVE) {
    shareFileNative(filename, content).catch((err) => {
      if (!/cancel/i.test(errorText(err))) showToast(_t('Export fehlgeschlagen: {0}', errorText(err)));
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
