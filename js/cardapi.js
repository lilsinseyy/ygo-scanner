// Zugriff auf die Kartendatenbank (YGOPRODeck)

import { _t } from './i18n.js';
import { API_LANG, CONFIG } from './core.js';

// Karten per ID laden (in der gewählten Sprache, sonst Englisch)
export async function cardsByIds(ids, lang) {
  const cards = await Promise.all(ids.map(async (id) => {
    let json = API_LANG[lang] ? await apiGet('cardinfo.php', { id, language: API_LANG[lang] }).catch(() => null) : null;
    if (!json?.data?.length) json = await apiGet('cardinfo.php', { id }).catch(() => null);
    return json?.data?.[0] ?? null;
  }));
  return cards.filter(Boolean); // Reihenfolge bleibt erhalten (wahrscheinlichste zuerst)
}

export async function apiGet(endpoint, params) {
  let res;
  try {
    res = await fetch(`${CONFIG.api}/${endpoint}?${new URLSearchParams(params)}`, {
      credentials: 'omit',          // keine Cookies mitsenden
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout?.(CONFIG.fetchTimeout),
    });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new Error(_t('Zeitüberschreitung – Server antwortet nicht.'));
    }
    throw err;
  }
  if (res.status === 400) return null; // API meldet "nicht gefunden" mit 400
  if (!res.ok) throw new Error(_t('Server antwortet mit Fehler {0}.', res.status));
  return res.json();
}

export async function nameFromSetCode(code, lang) {
  // Datenbank führt Codes auf Englisch: LOB-DE005 → LOB-EN005 (alte Karten: LOB-005)
  const nums = [code.num, code.alt].filter(Boolean);
  const candidates = [...new Set(nums.flatMap((num) => [`${code.set}-EN${num}`, `${code.set}-${num}`, `${code.set}-E${num}`]))];
  for (const setcode of candidates) {
    const info = await apiGet('cardsetsinfo.php', { setcode });
    if (!info?.id) continue;
    if (!API_LANG[lang]) return info.name;
    const localized = await apiGet('cardinfo.php', { id: info.id, language: API_LANG[lang] });
    return localized?.data?.[0]?.name ?? info.name;
  }
  return '';
}

// Kartennummer → Kartenname (die Datenbank nutzt die Kartennummer als ID)
export async function nameFromPasscode(passcodes, lang) {
  for (const id of passcodes.slice(0, 3)) {
    if (API_LANG[lang]) {
      const localized = await apiGet('cardinfo.php', { id, language: API_LANG[lang] });
      if (localized?.data?.[0]?.name) return localized.data[0].name;
    }
    const english = await apiGet('cardinfo.php', { id });
    if (english?.data?.[0]?.name) return english.data[0].name;
  }
  return '';
}
