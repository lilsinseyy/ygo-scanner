/** @type {Record<string, string>} */
const APP_LANGS = { de: 'Deutsch', en: 'English', fr: 'Français', it: 'Italiano', es: 'Español', pt: 'Português' };
const APP_LANG_KEY = 'ygo.lang';

// Gewählte Sprache, sonst die Handysprache, sonst Englisch
export const LANG = (() => {
  try {
    const chosen = localStorage.getItem(APP_LANG_KEY);
    if (chosen && APP_LANGS[chosen]) return chosen;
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

/** @param {string} lang @returns {Promise<Record<string, string> | null>} */
async function loadDictionary(lang) {
  if (lang === 'de') return null;
  try {
    return (await import(`./lang-${lang}.js`)).default;
  } catch {
    return null; // z. B. offline und noch nicht zwischengespeichert: dann eben deutsch
  }
}

// Nur das Wörterbuch der App-Sprache laden (Deutsch braucht keins). Das await hält jedes Modul,
// das i18n.js importiert, so lange an, bis die Texte da sind – auch Texte, die schon beim Laden
// eines Moduls übersetzt werden (z. B. die Rangnamen).
const DICT = await loadDictionary(LANG);

// Zahlen, Datum und Euro im Format der Sprache
export const LOCALE = { de: 'de-LU', en: 'en-GB', fr: 'fr-LU', it: 'it-IT', es: 'es-ES', pt: 'pt-PT' }[LANG];

/** @param {string} text @param {unknown[]} args */
export function _t(text, ...args) {
  const out = DICT?.[text] || text.split('§')[0]; // „Wort§n“: Zusatz nur zur Unterscheidung
  return args.length ? out.replace(/\{(\d)\}/g, (_, i) => String(args[i] ?? '')) : out;
}

// Statische Texte aus index.html übersetzen (Textknoten und einige Attribute)
const I18N_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
function translateDom(root = document.body) {
  document.documentElement.lang = DICT ? LANG : 'de'; // ohne Wörterbuch ist der Text deutsch
  if (!DICT) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('script, style, [data-no-i18n]')) continue;
    const raw = node.nodeValue ?? '';
    const key = raw.trim().replace(/\s+/g, ' ');
    if (key && DICT[key]) node.nodeValue = raw.replace(raw.trim(), DICT[key]);
  }
  root.querySelectorAll(I18N_ATTRS.map((a) => `[${a}]`).join(',')).forEach((node) => {
    I18N_ATTRS.forEach((a) => {
      const value = node.getAttribute(a);
      if (value && DICT[value]) node.setAttribute(a, DICT[value]);
    });
  });
  const title = DICT[document.title];
  if (title) document.title = title;
}

/** @param {string} code */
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
/** @param {number} n @param {string} one @param {string} many @param {unknown[]} args */
export function _tn(n, one, many, ...args) {
  return _t(n === 1 ? one : many, n, ...args);
}

export function initLanguage() {
  translateDom();
  const select = /** @type {HTMLSelectElement} */ (document.getElementById('appLanguage'));
  if (select) {
    select.replaceChildren(...Object.entries(APP_LANGS).map(([code, name]) => new Option(name, code)));
    select.value = LANG;
    select.addEventListener('change', () => setAppLanguage(select.value));
  }
  const cardLang = /** @type {HTMLSelectElement} */ (document.getElementById('language'));
  if (cardLang) cardLang.value = LANG.toUpperCase();
}
