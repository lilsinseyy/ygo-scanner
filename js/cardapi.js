// Zugriff auf die Kartendatenbank (YGOPRODeck)

import { _t } from './i18n.js';
import { API_LANG, clamp, CONFIG, present, session, toPrice } from './core.js';
import { extractSetCode, rarityRank, sameSetNum, textOverlap } from './cardtext.js';

// Karten per ID laden (in der gewählten Sprache, sonst Englisch)
/** @param {number[]} ids @param {string} lang @returns {Promise<ApiCard[]>} */
export async function cardsByIds(ids, lang) {
  const cards = await Promise.all(ids.map(async (id) => {
    let json = API_LANG[lang] ? await apiGet('cardinfo.php', { id, language: API_LANG[lang] }).catch(() => null) : null;
    if (!json?.data?.length) json = await apiGet('cardinfo.php', { id }).catch(() => null);
    return json?.data?.[0] ?? null;
  }));
  return cards.filter(present); // Reihenfolge bleibt erhalten (wahrscheinlichste zuerst)
}

// Bild-IDs aller Artworks einer Karte, Standard-Artwork zuerst – leer, wenn die Datenbank nicht antwortet
/** @param {number} cardId @returns {Promise<number[]>} */
export async function artworksOf(cardId) {
  const json = await apiGet('cardinfo.php', { id: cardId }).catch(() => null);
  /** @type {ApiCard | undefined} */
  const card = json?.data?.[0];
  const ids = (card?.card_images ?? []).map((img) => img.id).filter(Number.isInteger);
  return ids.sort((a, b) => Number(b === cardId) - Number(a === cardId));
}

/** @param {string} endpoint @param {Record<string, string | number>} params @returns {Promise<any>} */
export async function apiGet(endpoint, params) {
  let res;
  try {
    const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
    res = await fetch(`${CONFIG.api}/${endpoint}?${query}`, {
      credentials: 'omit',          // keine Cookies mitsenden
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout?.(CONFIG.fetchTimeout),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new Error(_t('Zeitüberschreitung – Server antwortet nicht.'));
    }
    throw err;
  }
  if (res.status === 400) return null; // API meldet "nicht gefunden" mit 400
  if (!res.ok) throw new Error(_t('Server antwortet mit Fehler {0}.', res.status));
  return res.json();
}

/** @param {SetCode} code @param {string} lang */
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
/** @param {string[]} passcodes @param {string} lang */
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

// Angriff/Verteidigung + Kartentext → Name. Hilft, wenn Name und Set-Code glänzen oder
// verdeckt sind, der Kartentext aber gut lesbar ist (Gold- und Secret-Rares, doppelte Hüllen).
// Nur wenn ein Kartentext klar am besten passt.
/** @param {{ atk: string, def: string }} stats @param {string} read  gesamter gelesener Text @param {string} lang */
export async function nameFromStats(stats, read, lang) {
  const localized = API_LANG[lang] ? await apiGet('cardinfo.php', { ...stats, language: API_LANG[lang] }) : null;
  const cards = /** @type {ApiCard[]} */ (localized?.data ?? (await apiGet('cardinfo.php', stats))?.data ?? []);
  const scored = cards.map((c) => ({ name: c.name, score: textOverlap(read, c.desc ?? '') }))
    .sort((a, b) => b.score - a.score);
  const [best, next] = scored;
  if (!best || best.score < 0.5) return '';
  // gleicher Name = gleiche Karte (z. B. andere Bildvarianten)
  return !next || next.name === best.name || best.score - next.score >= 0.2 ? best.name : '';
}

/** @param {string} name @param {string} lang @returns {Promise<ApiCard[]>} */
export async function fetchCards(name, lang) {
  /** @type {Record<string, string>} */
  const params = { fname: name };
  if (API_LANG[lang]) params.language = API_LANG[lang];
  const json = await apiGet('cardinfo.php', params);
  return json?.data ?? [];
}

/** @param {ApiCard[]} cards @param {string} name */
export function pickCard(cards, name) {
  const lower = name.toLowerCase();
  return cards.find((c) => c.name.toLowerCase() === lower) ?? cards[0];
}

// Sortiert Treffer: passender Set-Code > exakter Name > Name beginnt mit Suche > Rest (A–Z)
/** @param {ApiCard[]} cards @param {string} query @param {SetCode | null} code */
export function rankCards(cards, query, code) {
  const q = query.toLowerCase();
  /** @param {ApiCard} c */
  const rank = (c) => {
    const n = c.name.toLowerCase();
    if (code && findPrint(c, code)) return -1;
    if (session.scanHints?.imageCandidates?.[0]?.id === c.id) return 0;
    if (n === q) return 1;
    if (n.startsWith(q)) return 2;
    return 3;
  };
  return [...cards].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'de'));
}

/** @param {ApiCard} card */
export function cardMeta(card) {
  const stats = card.atk != null
    ? (card.def != null ? _t('ATK {0} / DEF {1}', card.atk, card.def) : _t('ATK {0}', card.atk))
    : null;
  return [
    card.type,
    card.attribute,
    card.level != null && _t('Stufe {0}', card.level),
    card.linkval != null && _t('Link {0}', card.linkval),
    stats,
  ].filter(Boolean).join(' · ');
}

// Alle Drucke mit dieser Setnummer, je Seltenheit einer – die häufigste zuerst
// (eine Nummer gibt es oft in mehreren Seltenheiten; die häufigste hält man am ehesten in der Hand)
/** @param {ApiCard} card @param {SetCode | null} code */
export function printsOf(card, code) {
  if (!code || !card.card_sets) return [];
  /** @type {Map<string, ApiCardSet>} */
  const byRarity = new Map();
  for (const s of card.card_sets) {
    const parsed = extractSetCode(s.set_code);
    if (parsed && sameSetNum(code, parsed) && !byRarity.has(s.set_rarity)) byRarity.set(s.set_rarity, s);
  }
  const rank = (/** @type {ApiCardSet} */ s) => rarityRank(s.set_rarity) ?? 9;
  return [...byRarity.values()].sort((a, b) => rank(a) - rank(b));
}

/** @param {ApiCard} card @param {SetCode | null} code */
export function findPrint(card, code) {
  return printsOf(card, code)[0] ?? null;
}

/**
 * Preis einer bestimmten Ausgabe in Euro.
 * Cardmarket liefert nur einen Preis pro Karte; die App nimmt an, dass er zur günstigsten Ausgabe passt.
 * Für teurere Seltenheiten wird er mit dem Preis dieser Ausgabe bei TCGplayer hochgerechnet
 * (priceKind 'estimate'). Fehlt der oder ist unklar, welche Ausgabe es ist, gilt er nur als Untergrenze ('min').
 * base ist der Kartenpreis selbst (für den Preisverlauf der Karte).
 * @param {ApiCard | null} card @param {SetCode | null} code @param {string} rarity
 * @returns {{ price: number | null, priceKind: PriceKind, base: number | null }}
 */
export function printPrice(card, code, rarity) {
  const base = toPrice(card?.card_prices?.[0]?.cardmarket_price) || null;
  /** @param {number | null} price @param {PriceKind} [priceKind] */
  const result = (price, priceKind = '') => ({ price, priceKind, base });
  if (!card || !base) return result(null);
  const prints = card.card_sets ?? [];
  const nameOf = (/** @type {ApiCardSet} */ s) => String(s.set_rarity ?? '').trim().toLowerCase();
  const wanted = rarity.trim().toLowerCase();
  // Nach Namen zählen: auch gleich eingestufte (Super/Gold) und unbekannte Seltenheiten kosten verschieden
  if (new Set(prints.map(nameOf)).size <= 1) return result(base);

  const priced = (/** @type {ApiCardSet[]} */ list) => list.map((s) => toPrice(s.set_price) || 0).filter((p) => p > 0);
  const cheapest = Math.min(...priced(prints));
  const own = printsOf(card, code).filter((s) => nameOf(s) === wanted);
  // Ohne passende Setnummer ist unklar, welches Set es ist: dann zählt die günstigste Ausgabe dieser Seltenheit
  const sameRarity = priced(own.length ? own : prints.filter((s) => nameOf(s) === wanted));
  if (sameRarity.length && Number.isFinite(cheapest)) {
    const ownUsd = Math.min(...sameRarity);
    const unsure = !own.length && Math.max(...sameRarity) >= ownUsd * 1.5;
    // kleine Unterschiede sind Rauschen zwischen den Märkten
    if (ownUsd / cheapest < 1.5) return result(base, unsure ? 'min' : '');
    // Umrechnung TCGplayer → Cardmarket, begrenzt: ein Ausreißer bei der günstigsten Ausgabe soll nicht alles vervielfachen
    const factor = clamp(base / cheapest, 0.5, 2);
    return result(toPrice(ownUsd * factor), unsure ? 'min' : 'estimate');
  }
  // Ohne Preise je Ausgabe: genau nur für die einzige Seltenheit der untersten Stufe
  const rankOf = (/** @type {ApiCardSet} */ s) => rarityRank(s.set_rarity);
  const ranks = prints.map(rankOf).filter((r) => r != null);
  const lowest = Math.min(...ranks);
  const atLowest = new Set(prints.filter((s) => rankOf(s) === lowest).map(nameOf));
  const rank = rarityRank(rarity);
  return result(base, rank != null && rank <= lowest && atLowest.size <= 1 ? '' : 'min');
}
