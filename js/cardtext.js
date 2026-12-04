// Karteninfos aus gelesenem Text: Set-Code, Kartennummer, Name, Auflage. Reine Textlogik ohne Browser.

// Typische OCR-Verwechslungen im Zahlenteil des Set-Codes korrigieren
/** @type {Record<string, string>} */
const DIGIT_FIX = { O: '0', D: '0', Q: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6' };

/** @param {string} text */
const fixDigits = (text) => text.replace(/[ODQILZSBG]/g, (c) => DIGIT_FIX[c]);

// Nummernteil: drei Ziffern (LOB-DE005) oder – bei Speed Duel – Buchstabe + zwei Ziffern
// (SGX1-DEA01 aus Box A, SGX1-DES01 = Skill-Karte, SS01-DEB12 aus Starter-Deck B)
const SET_NUM = '([0-9ODQILZSBG]{3}|[A-Z][0-9ODQILZSBG]{2})';

/** @typedef {{ full: string, set: string, lang: string, num: string, alt: string | null }} SetCode */

/** @param {string} text @returns {SetCode | null} */
export function extractSetCode(text) {
  const t = text.toUpperCase().replace(/[–—_~]/g, '-');
  // Normalfall mit Bindestrich: MAMS-EN122, LOB-DE005, LOB-005, SGX1-DEA01
  let match = t.match(new RegExp(`\\b([A-Z0-9]{2,5}) ?- ?([A-Z]{0,2})${SET_NUM}\\b`));
  // OCR hat den Bindestrich verschluckt, aber ein Sprachkürzel ist da: MAMSEN122
  if (!match) match = t.match(new RegExp(`\\b([A-Z0-9]{3,4})(EN|DE|FR|IT|SP|PT)${SET_NUM}\\b`));
  if (!match) return null;
  const [, set, lang, raw] = match;
  const lead = raw[0];
  let num;
  /** @type {string | null} */
  let alt = null;
  if (/[0-9]/.test(lead)) {
    num = fixDigits(raw);
  } else if (DIGIT_FIX[lead] && /^[0-9ODQILZSBG]{3}$/.test(raw)) {
    // „S01“ kann eine Skill-Karte sein oder ein verlesenes „501“ – beides merken, die Datenbank entscheidet.
    // Nummern ab 500 gibt es praktisch nicht: S/B/G vorn ist also eher der Speed-Duel-Buchstabe.
    const digits = fixDigits(raw);
    const letter = lead + fixDigits(raw.slice(1));
    [num, alt] = 'SBG'.includes(lead) ? [letter, digits] : [digits, letter];
  } else {
    num = lead + fixDigits(raw.slice(1)); // Speed-Duel-Nummer mit Buchstabe
  }
  return { full: `${set}-${lang}${num}`, set, lang, num, alt };
}

// Gleiche Karte? (Nummer oder – bei Speed Duel – die Buchstaben-Variante)
/** @param {SetCode} code @param {SetCode} parsed */
export const sameSetNum = (code, parsed) => parsed.set === code.set && (parsed.num === code.num || (code.alt != null && parsed.num === code.alt));

// Kartennummer (Passcode): 8 Ziffern unten links auf der Karte, eindeutig pro Karte
/** @param {string} text */
export function extractPasscodes(text) {
  const tokens = text.toUpperCase().match(/(?<![0-9A-Z])[0-9ODQILZSBG]{8}(?![0-9A-Z])/g) ?? [];
  const codes = tokens
    .filter((tok) => tok.replace(/\D/g, '').length >= 6)
    .map(fixDigits);
  return [...new Set(codes)];
}

/** @param {string} text */
export function cleanName(text) {
  return text
    .replace(/[^A-Za-zÀ-ÿß0-9 '\-&.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** @param {string} text */
export function guessName(text) {
  return text
    .split('\n')
    .map(cleanName)
    .find((line) => line.replace(/[^A-Za-zÀ-ÿß]/g, '').length >= 4) ?? '';
}

// Teil-Code ohne Set-Kürzel, z. B. "EN122" – hilft bei der Auswahl ähnlicher Karten
/** @param {string} text */
export function extractPartialCode(text) {
  const match = text.toUpperCase().match(/(EN|DE|FR|IT|SP|PT)([0-9ODQILZSBG]{3})(?![0-9A-Z])/);
  return match ? { lang: match[1], num: fixDigits(match[2]) } : null;
}

/** @param {string} text */
export function plausibleName(text) {
  const name = cleanName(text);
  const letters = name.replace(/[^A-Za-zÀ-ÿß]/g, '').length;
  return name.length >= 3 && letters / name.length >= 0.6;
}

const FIRST_EDITION = /1\.\s*Auflage|1st\s*Edition|1(?:re|ère)\s*[ÉE]dition|1a\s*Edizione|1\.?\s*Edici[oó]n/i;

const LIMITED_EDITION = /Limited\s*Edition|Limitierte\s*Auflage|[ÉE]dition\s*Limit[ée]e|Edizione\s*Limitata|Edici[oó]n\s*Limitada/i;

// Ohne Schriftzug ist die Karte Unlimited
/** @param {string} text */
export function detectEdition(text) {
  if (FIRST_EDITION.test(text)) return 'first';
  if (LIMITED_EDITION.test(text)) return 'limited';
  return 'unlimited';
}

// Set-Codes aus mehreren gelesenen Texten, ohne Doppelte
/** @param {string[]} texts */
export function uniqueSetCodes(texts) {
  /** @type {SetCode[]} */
  const codes = [];
  texts.forEach((t) => {
    const c = extractSetCode(t);
    if (c && !codes.some((x) => x.full === c.full)) codes.push(c);
  });
  return codes;
}

/** @param {string} text */
export function normalizeName(text) {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ß]/g, '');
}

// Seltenheit → grobe Preisstufe (0 = Common … 5 = Starlight & Co.), null bei Unbekanntem
/** @param {string} [rarity] @returns {number | null} */
export function rarityRank(rarity = '') {
  const r = String(rarity).toLowerCase();
  if (/starlight|collector|quarter|platinum|prismatic|grand master|pharaoh/.test(r)) return 5;
  if (/secret|ghost|ultimate/.test(r)) return 4;
  if (/ultra/.test(r)) return 3;
  if (/super|gold|starfoil|mosaic|shatterfoil|parallel/.test(r)) return 2;
  if (/^rare$/.test(r)) return 1;
  if (/common|short print/.test(r)) return 0;
  return null;
}

// Seltenheit → Glanz: 'secret' (ganze Karte + Funkeln), 'holo' (Bildfeld), 'plain' (nur Lichtreflex)
export function foilOf(rarity = '') {
  const r = String(rarity).toLowerCase();
  if (/secret|starlight|ghost|ultimate|collector|quarter|platinum|prismatic|pharaoh/.test(r)) return 'secret';
  if (/ultra|super|gold|holo/.test(r)) return 'holo';
  return 'plain';
}
