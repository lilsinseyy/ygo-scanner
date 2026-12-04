/* =========================================================
   YGO Scanner – js/i18n.js
   Mehrsprachigkeit. Der deutsche Text ist zugleich der Schlüssel:
     _t('Karte hinzufügen')            → „Add card“ (auf Englisch)
     _t('{0} Karten gefunden', n)      → Platzhalter {0}, {1} … werden ersetzt
   Fehlt eine Übersetzung, bleibt der deutsche Text stehen.
   Ein Zusatz nach „§“ unterscheidet gleiche deutsche Wörter (z. B. Mehrzahl).
   Neue Texte: in allen js/lang-xx.js ergänzen – tools/i18n_check.py zeigt, was fehlt.
   Die Wörterbücher liegen in js/lang-xx.js und werden vor dem
   übrigen Code geladen. Die Sprache gilt je Gerät (localStorage).
   ========================================================= */

const APP_LANGS = { de: 'Deutsch', en: 'English', fr: 'Français', it: 'Italiano', es: 'Español', pt: 'Português' };
const APP_LANG_KEY = 'ygo.lang';
export const I18N_DATA = {};

// Gewählte Sprache, sonst die Handysprache, sonst Englisch
export const LANG = (() => {
  try {
    const chosen = localStorage.getItem(APP_LANG_KEY);
    if (APP_LANGS[chosen]) return chosen;
  } catch {
    /* kein Speicher – Handysprache nehmen */
  }
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = String(tag).slice(0, 2).toLowerCase();
    if (APP_LANGS[code]) return code;
    if (code === 'lb') return 'de'; // Lëtzebuergesch → Deutsch
  }
  return 'en';
})();

// Zahlen, Datum und Euro im Format der Sprache
export const LOCALE = { de: 'de-LU', en: 'en-GB', fr: 'fr-LU', it: 'it-IT', es: 'es-ES', pt: 'pt-PT' }[LANG];

export function _t(text, ...args) {
  const dict = I18N_DATA[LANG];
  const out = (dict && dict[text]) || text.split('§')[0]; // „Wort§n“: Zusatz nur zur Unterscheidung
  return args.length ? out.replace(/\{(\d)\}/g, (match, i) => String(args[i] ?? '')) : out;
}

// Statische Texte aus index.html übersetzen (Textknoten und einige Attribute)
const I18N_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
function translateDom(root = document.body) {
  const dict = I18N_DATA[LANG];
  document.documentElement.lang = LANG;
  if (!dict) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('script, style, [data-no-i18n]')) continue;
    const raw = node.nodeValue;
    const key = raw.trim().replace(/\s+/g, ' ');
    if (key && dict[key]) node.nodeValue = raw.replace(raw.trim(), dict[key]);
  }
  root.querySelectorAll(I18N_ATTRS.map((a) => `[${a}]`).join(',')).forEach((node) => {
    I18N_ATTRS.forEach((a) => {
      const value = node.getAttribute(a);
      if (value && dict[value]) node.setAttribute(a, dict[value]);
    });
  });
  const title = dict[document.title];
  if (title) document.title = title;
}

export function setAppLanguage(code) {
  if (!APP_LANGS[code] || code === LANG) return;
  try {
    localStorage.setItem(APP_LANG_KEY, code);
  } catch {
    return;
  }
  location.reload();
}

// Einzahl/Mehrzahl: _tn(n, '{0} Karte', '{0} Karten') → „1 Karte“ / „3 Karten“ ({0} = n)
export function _tn(n, one, many, ...args) {
  return _t(n === 1 ? one : many, n, ...args);
}

// Sprachwahl in den Einstellungen; die Kartensuche startet in der App-Sprache
export function initLanguage() {
  translateDom();
  const select = document.getElementById('appLanguage');
  if (select) {
    select.replaceChildren(...Object.entries(APP_LANGS).map(([code, name]) => new Option(name, code)));
    select.value = LANG;
    select.addEventListener('change', () => setAppLanguage(select.value));
  }
  const cardLang = document.getElementById('language');
  if (cardLang) cardLang.value = LANG.toUpperCase();
}
