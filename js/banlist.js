// Bannliste: laden, Status je Karte, Anzeige

import { _t, LOCALE } from './i18n.js';
import { API_LANG, CONFIG, el, els } from './core.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { apiGet } from './cardapi.js';

/** @type {Record<string, number>} */
export const BAN_LIMIT = { Forbidden: 0, Limited: 1, 'Semi-Limited': 2 };

/** @type {Record<string, string>} */
export const BAN_LABEL = { Forbidden: _t('Verboten'), Limited: _t('Limitiert'), 'Semi-Limited': _t('Semi-limitiert') };

/** @type {{ updated: string, dbDate: string | null, cards: Record<string, { name: string, status: string }> } | null} */
let banlist = null;

/** @param {number} id */
export function banStatus(id) {
  return banlist?.cards?.[id]?.status ?? null;
}

export async function loadBanlist(force = false) {
  const cached = load(CONFIG.storage.banlist, null);
  if (cached?.cards) banlist = cached;
  const fresh = cached?.updated && Date.now() - Date.parse(cached.updated) < 24 * 3600e3;
  if (fresh && !force) return banlist;
  try {
    const data = await fetchBanlist();
    if (!data.length) return banlist;
    const version = await apiGet('checkDBVer.php', {}).catch(() => null);
    const cards = bannedCards(data);
    const dbDate = Array.isArray(version) ? version[0]?.last_update ?? null : null;
    banlist = { updated: new Date().toISOString(), dbDate, cards };
    save(CONFIG.storage.banlist, banlist);
    // Banlist-Wächter (banwatch.js): nur wenn es schon eine ältere Liste gab
    if (cached?.cards) Events.emit('banlist:changed', { before: cached.cards, after: cards, dbDate });
  } catch (err) {
    console.warn('Bannliste nicht geladen', err);
  }
  return banlist;
}

// Karten der TCG-Liste, mit Namen in der Kartensprache – sonst auf Englisch
/** @returns {Promise<ApiCard[]>} */
async function fetchBanlist() {
  const lang = API_LANG[els.language.value];
  const localized = lang ? await apiGet('cardinfo.php', { banlist: 'tcg', language: lang }) : null;
  if (localized?.data?.length) return localized.data;
  return (await apiGet('cardinfo.php', { banlist: 'tcg' }))?.data ?? [];
}

/** @param {ApiCard[]} data */
function bannedCards(data) {
  /** @type {Record<string, { name: string, status: string }>} */
  const cards = {};
  data.forEach((c) => {
    const status = c.banlist_info?.ban_tcg;
    if (status && BAN_LIMIT[status] !== undefined) cards[c.id] = { name: c.name, status };
  });
  return cards;
}

export function renderBanlist() {
  if (!banlist) {
    els.banlistInfo.textContent = navigator.onLine ? _t('Bannliste wird geladen…') : _t('Keine Internetverbindung – Bannliste nicht verfügbar.');
    els.banlistGroups.replaceChildren();
    return;
  }
  const fmt = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' });
  const date = banlist.dbDate ? fmt.format(new Date(banlist.dbDate.replace(' ', 'T'))) : null;
  els.banlistInfo.textContent = _t('Offizielle TCG-Liste (gilt für Europa). {0} Karten', Object.keys(banlist.cards).length)
    + (date ? _t(' · Datenbank-Stand {0}', date) : '') + '.';

  const query = els.banlistSearch.value.trim().toLowerCase();
  const cards = Object.values(banlist.cards);
  els.banlistGroups.replaceChildren();
  Object.keys(BAN_LIMIT).forEach((status) => {
    const names = cards
      .filter((c) => c.status === status && (!query || c.name.toLowerCase().includes(query)))
      .map((c) => c.name)
      .sort((a, b) => a.localeCompare(b, 'de'));
    const group = el('details', null, { class: `ban-group ban-${status.toLowerCase()}` });
    if (query || status === 'Forbidden') group.open = true;
    group.append(el('summary', _t('{0} (max. {1}) – {2}', BAN_LABEL[status], BAN_LIMIT[status], names.length)));
    const list = el('ul');
    names.forEach((n) => list.append(el('li', n)));
    if (!names.length) list.append(el('li', _t('Keine Treffer.'), { class: 'empty' }));
    group.append(list);
    els.banlistGroups.append(group);
  });
}
