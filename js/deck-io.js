// Decks als .ydk-Datei exportieren und importieren (auch per QR-Code)

import { _t } from './i18n.js';
import { els, errorText, newId, present, sleep, takeFile } from './core.js';
import { Events } from './events.js';
import { cardsByIds } from './cardapi.js';
import { downloadFile } from './files.js';
import { deckCardFromApi, deckFrom, getDecks, sanitizeDeckCard, saveDecks } from './decks-data.js';

/** @param {string | null} deckId */
export function exportYdk(deckId) {
  const deck = getDecks().find((d) => d.id === deckId);
  if (!deck) return;
  /** @param {DeckCard[]} list @returns {number[]} */
  const ids = (list) => list.flatMap((c) => Array(c.qty).fill(c.id));
  const text = ['#created by YGO Scanner', '#main', ...ids(deck.main), '#extra', ...ids(deck.extra), '!side', ...ids(deck.side), ''].join('\n');
  const file = `${deck.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'deck'}.ydk`;
  downloadFile(file, text, 'text/plain');
}

// Karten-Daten in kleinen Gruppen laden (API-Limit 20 Anfragen/Sekunde)
/** @param {number[]} ids @param {string} lang @param {(done: number, total: number) => void} [onProgress] */
async function cardsByIdsThrottled(ids, lang, onProgress) {
  /** @type {Map<number, ApiCard>} */
  const result = new Map();
  for (let i = 0; i < ids.length; i += 8) {
    const chunk = ids.slice(i, i + 8);
    const cards = await cardsByIds(chunk, lang);
    cards.forEach((c) => result.set(c.id, c));
    onProgress?.(Math.min(ids.length, i + 8), ids.length);
    if (i + 8 < ids.length) await sleep(600);
  }
  return result;
}

/** @param {Event} event */
export async function importYdk(event) {
  const file = takeFile(event);
  if (!file) return;
  try {
    if (file.size > 200 * 1024) throw new Error(_t('Datei ist zu groß.'));
    await importYdkText(await file.text(), file.name.replace(/\.ydk$/i, ''));
  } catch (err) {
    els.deckListStatus.textContent = _t('Import fehlgeschlagen: {0}', errorText(err));
  }
}

/** @param {string} text  Inhalt der .ydk-Datei @param {string} [name] */
export async function importYdkText(text, name) {
  /** @type {Record<DeckPart, number[]>} */
  const parts = { main: [], extra: [], side: [] };
  /** @type {DeckPart} */
  let part = 'main';
  text.split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (/^#main/i.test(line)) part = 'main';
    else if (/^#extra/i.test(line)) part = 'extra';
    else if (/^!side/i.test(line)) part = 'side';
    else if (/^\d{1,10}$/.test(line)) parts[part].push(Number(line));
  });
  const all = [...new Set([...parts.main, ...parts.extra, ...parts.side])];
  if (!all.length) throw new Error(_t('Keine Karten in der Datei gefunden.'));

  const cards = await cardsByIdsThrottled(all, els.language.value, (done, total) => {
    els.deckListStatus.textContent = _t('Lade Karten… {0}/{1}', done, total);
  });
  /** @param {number[]} ids */
  const build = (ids) => {
    /** @type {Map<number, DeckCard>} */
    const map = new Map();
    ids.forEach((id) => {
      const card = cards.get(id);
      const item = map.get(id)
        ?? { ...(card ? deckCardFromApi(card) : { id, name: _t('Unbekannte Karte {0}', id), type: '', extra: false, price: null }), qty: 0 };
      item.qty += 1;
      map.set(id, item);
    });
    return [...map.values()].map(sanitizeDeckCard).filter(present);
  };
  const deck = deckFrom({
    id: newId(),
    name: String(name ?? '').slice(0, 60) || _t('Importiertes Deck'),
    main: build(parts.main),
    extra: build(parts.extra),
    side: build(parts.side),
  });
  saveDecks([deck, ...getDecks()]);
  const unknown = all.filter((id) => !cards.has(id)).length;
  els.deckListStatus.textContent = _t('„{0}“ importiert{1}.', deck.name, unknown ? _t(' – {0} Karte(n) unbekannt', unknown) : '');
  Events.emit('decks:changed');
  return deck;
}
