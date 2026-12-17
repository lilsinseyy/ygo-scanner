import { _t, _tn } from './i18n.js';
import { asArray, clamp, ctx2d, el, els, errorText, nativePlugin, newId, pl, takeFile, targetClosest } from './core.js';
import { loadImage } from './camera.js';
import { getCollection, mergeInto, newEntry, saveCollection, WISHLIST } from './collection.js';
import { currentDeckId } from './decks.js';
import { addTradeItem } from './trade.js';
import { QR } from './qr.js';
import { apiGet } from './cardapi.js';
import { normalizeName } from './cardtext.js';
import { importYdkText } from './deck-io.js';
import { showToast } from './toast.js';
import { shareText } from './files.js';
import { getDecks } from './decks-data.js';
import { openSubView } from './subviews.js';

const SHARE_URL = 'https://lilsinseyy.github.io/ygo-scanner/';
const SHARE_MAX_BYTES = 1800; // darüber werden QR-Codes zu dicht zum Abfotografieren

/* ---------- Verpacken ---------- */

/** @param {Uint8Array} bytes */
const toB64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** @param {string} text */
const fromB64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** @param {string} text */
async function deflate(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/** @param {Uint8Array<ArrayBuffer>} bytes */
async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

/** @param {object} obj */
async function packPayload(obj) {
  return `${SHARE_URL}#s=${toB64Url(await deflate(JSON.stringify(obj)))}`;
}

/** @param {unknown} text */
export async function unpackPayload(text) {
  const match = /#s=([A-Za-z0-9_-]+)/.exec(String(text ?? ''));
  if (!match) throw new Error(_t('Das ist kein QR-Code der YGO-Scanner-App.'));
  let data;
  try {
    data = JSON.parse(await inflate(fromB64Url(match[1])));
  } catch {
    throw new Error(_t('Der Code ist beschädigt oder unvollständig.'));
  }
  if (!data || data.v !== 1 || !['d', 'w', 't'].includes(data.t)) throw new Error(_t('Unbekanntes Format – bitte die App aktualisieren.'));
  return sanitizePayload(data);
}

/**
 * @typedef {{ t: 'd', n: string, m: number[], e: number[], s: number[] }} SharedDeck
 * @typedef {{ id: number | null, name: string, qty: number, code: string }} SharedCard
 * @typedef {{ t: 'w' | 't', n: string, from: string, c: SharedCard[] }} SharedList  Wunsch- oder Tauschliste
 */

// Alles, was von außen kommt, streng prüfen
/** @param {any} data @returns {SharedDeck | SharedList} */
function sanitizePayload(data) {
  /** @param {unknown} v @param {number} n */
  const str = (v, n) => String(v ?? '').slice(0, n);
  /** @param {any} v @param {number} max */
  const int = (v, max) => clamp(Number.parseInt(v, 10) || 0, 0, max);
  if (data.t === 'd') {
    /** @param {unknown} list */
    const ids = (list) => asArray(list).slice(0, 200).map((n) => int(n, 999_999_999)).filter(Boolean);
    return { t: 'd', n: str(data.n, 60) || _t('Geteiltes Deck'), m: ids(data.m), e: ids(data.e), s: ids(data.s) };
  }
  /** @type {any[]} */
  const rawCards = Array.isArray(data.c) ? data.c : [];
  const cards = rawCards.slice(0, 300).map((c) => ({
    id: int(c?.[0], 999_999_999) || null, name: str(c?.[1], 120), qty: Math.max(1, int(c?.[2], 99)), code: str(c?.[3], 20).toUpperCase(),
  })).filter((c) => c.id || c.name);
  return { t: data.t, n: str(data.n, 60), from: str(data.f, 40), c: cards };
}

/* ---------- QR anzeigen ---------- */

export let currentShareLink = '';

/**
 * @param {{ v: number, t: string, n: string, c?: (string | number)[][], m?: number[], e?: number[], s?: number[] }} obj  Inhalt (kurze Schlüssel, damit der Code klein bleibt)
 * @param {string} title @param {string} hint
 */
async function showQr(obj, title, hint) {
  let link = await packPayload(obj);
  // zu groß? Namen weglassen, wo die Kartennummer reicht
  if (link.length > SHARE_MAX_BYTES && obj.c) {
    obj = { ...obj, c: obj.c.map((c) => (c[0] ? [c[0], '', c[2], c[3]] : c)) };
    link = await packPayload(obj);
  }
  if (link.length > SHARE_MAX_BYTES) {
    showToast(_t('Die Liste ist zu lang für einen QR-Code – teile sie stattdessen als Link.'));
  }
  currentShareLink = link;
  els.qrTitle.textContent = title;
  els.qrHint.textContent = hint;
  els.qrBox.replaceChildren();
  try {
    const qr = QR.encode([...new TextEncoder().encode(link)], link.length > 1200 ? 'L' : 'M');
    const canvas = QR.toCanvas(qr, Math.max(3, Math.floor(720 / (qr.size + 8))), 4);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', _t('QR-Code: {0}', title));
    els.qrBox.append(canvas);
  } catch (err) {
    els.qrBox.append(el('p', errorText(err), { class: 'hint' }));
  }
  els.qrDialog.showModal();
}

function shareDeckQr() {
  const deck = getDecks().find((d) => d.id === currentDeckId);
  if (!deck) return;
  /** @param {DeckCard[]} list @returns {number[]} */
  const ids = (list) => list.flatMap((c) => Array(c.qty).fill(c.id));
  showQr({ v: 1, t: 'd', n: deck.name, m: ids(deck.main), e: ids(deck.extra), s: ids(deck.side) },
    _t('Deck „{0}“', deck.name), _t('Dein Gegenüber scannt den Code mit der YGO-Scanner-App (Decks → + Neues Deck → QR-Code einlesen) und bekommt das Deck als Kopie.'));
}

/** @param {'w' | 't'} kind  Wunsch- oder Tauschliste */
function shareListQr(kind) {
  const all = getCollection();
  const list = kind === 'w'
    ? all.filter((e) => e.collectionId === WISHLIST)
    : all.filter((e) => e.collectionId !== WISHLIST && e.mark === 'trade');
  if (!list.length) {
    showToast(kind === 'w' ? _t('Deine Wunschliste ist leer.') : _t('Keine Karten mit der Markierung „Zum Tauschen“.'));
    return;
  }
  const cards = list.map((e) => [e.cardId ?? 0, e.name, e.quantity, e.code]);
  const title = kind === 'w' ? _t('Meine Wunschliste') : _t('Meine Tauschkarten');
  showQr({ v: 1, t: kind, n: title, c: cards }, title, kind === 'w'
    ? _t('Dein Tauschpartner sieht sofort, welche deiner gesuchten Karten er hat.')
    : _t('Dein Tauschpartner sieht sofort, welche deiner Tauschkarten auf seiner Wunschliste stehen.'));
}

/* ---------- QR-Code einlesen ---------- */

/** @param {Blob} file @returns {Promise<string[]>} */
async function readQrFromFile(file) {
  const img = await loadImage(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  ctx2d(c).drawImage(img, 0, 0, c.width, c.height);
  const plugin = nativePlugin('CardOcr');
  if (plugin?.scanQr) {
    const res = await plugin.scanQr({ image: c.toDataURL('image/jpeg', 0.92).split(',')[1] });
    return Array.isArray(res?.codes) ? res.codes : [];
  }
  if ('BarcodeDetector' in window) {
    const found = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(c);
    return found.map((/** @type {{ rawValue: string }} */ f) => f.rawValue);
  }
  throw new Error(_t('QR-Codes lesen geht hier nicht – öffne den Code mit der Handykamera.'));
}

/** @param {Event} event */
async function handleQrFile(event) {
  const file = takeFile(event);
  if (!file) return;
  try {
    const codes = await readQrFromFile(file);
    const ours = codes.find((c) => /#s=/.test(c));
    if (!ours) throw new Error(codes.length ? _t('Das ist kein QR-Code der YGO-Scanner-App.') : _t('Kein QR-Code gefunden – näher rangehen und scharf stellen.'));
    openImport(await unpackPayload(ours));
  } catch (err) {
    showToast(errorText(err));
  }
}

/* ---------- Geteilte Liste ansehen und übernehmen ---------- */

/** @type {SharedDeck | SharedList | null} */
let importData = null;

/** @param {SharedCard} card @param {CollectionEntry[]} collection */
function ownedMatch(card, collection) {
  return collection.filter((e) => e.collectionId !== WISHLIST && (card.id ? e.cardId === card.id : normalizeName(e.name) === normalizeName(card.name)))
    .reduce((s, e) => s + e.quantity, 0);
}
/** @param {SharedCard} card @param {CollectionEntry[]} collection */
function wishedMatch(card, collection) {
  return collection.some((e) => e.collectionId === WISHLIST && (card.id ? e.cardId === card.id : normalizeName(e.name) === normalizeName(card.name)));
}

/** @param {SharedCard[]} cards */
async function fillMissingNames(cards) {
  const missing = cards.filter((c) => !c.name && c.id).map((c) => c.id);
  if (!missing.length) return;
  const res = await apiGet('cardinfo.php', { id: [...new Set(missing)].join(',') }).catch(() => null);
  const names = new Map((res?.data ?? []).map((/** @type {ApiCard} */ c) => [c.id, c.name]));
  cards.forEach((c) => { if (!c.name) c.name = names.get(c.id) ?? _t('Karte {0}', c.id); });
}

/** @param {SharedDeck | SharedList} data */
async function openImport(data) {
  importData = data;
  els.importActions.replaceChildren();
  els.importList.replaceChildren();
  if (data.t === 'd') {
    const count = data.m.length + data.e.length + data.s.length;
    els.importTitle.textContent = _t('Deck „{0}“', data.n);
    els.importInfo.textContent = _t('{0} im Main-Deck, {1} im Extra-Deck, {2} im Side-Deck ({3} insgesamt).', pl(data.m.length, 'Karte', 'Karten'), data.e.length, data.s.length, count);
    els.importActions.append(el('button', _t('Als Deck speichern'), { type: 'button', class: 'primary', 'data-import': 'deck' }));
  } else {
    await fillMissingNames(data.c);
    const collection = getCollection();
    const isWish = data.t === 'w';
    els.importTitle.textContent = isWish ? _t('Geteilte Wunschliste') : _t('Geteilte Tauschkarten');
    let hits = 0;
    data.c.forEach((c) => {
      const have = isWish ? ownedMatch(c, collection) : 0;
      const want = !isWish && wishedMatch(c, collection);
      if (have || want) hits++;
      const li = el('li', null, { class: have || want ? 'hit' : '' });
      const text = el('div');
      text.append(el('strong', `${c.qty}× ${c.name}`), el('small', [c.code, have ? _t('✓ du hast {0}×', have) : '', want ? _t('★ steht auf deiner Wunschliste') : ''].filter(Boolean).join(' · ')));
      li.append(text);
      els.importList.append(li);
    });
    els.importInfo.textContent = isWish
      ? `${_tn(data.c.length, '{0} Karte wird gesucht', '{0} Karten werden gesucht')} – ${hits ? _tn(hits, 'davon hast du eine.', 'davon hast du {0}.') : _t('davon hast du keine.')}`
      : `${_tn(data.c.length, '{0} Karte wird angeboten', '{0} Karten werden angeboten')} – ${hits ? _tn(hits, '{0} davon steht auf deiner Wunschliste.', '{0} davon stehen auf deiner Wunschliste.') : _t('keine davon steht auf deiner Wunschliste.')}`;
    if (hits) {
      els.importActions.append(el('button', isWish ? _t('Passende Karten → Tausch („Ich gebe“)') : _t('Gesuchte Karten → Tausch („Ich bekomme“)'), { type: 'button', class: 'primary', 'data-import': 'trade' }));
    }
    if (!isWish) els.importActions.append(el('button', _t('Alle auf meine Wunschliste'), { type: 'button', 'data-import': 'wish' }));
  }
  els.importDialog.showModal();
}

/** @param {Event} event */
async function handleImportAction(event) {
  const action = targetClosest(event, '[data-import]')?.dataset.import;
  if (!action || !importData) return;
  const data = importData;
  if (action === 'deck') {
    if (data.t !== 'd') return;
    const ydk = ['#main', ...data.m, '#extra', ...data.e, '!side', ...data.s].join('\n');
    els.importDialog.close();
    openSubView('decks');
    try {
      const deck = await importYdkText(ydk, data.n);
      showToast(_t('Deck „{0}“ gespeichert.', deck.name));
    } catch (err) {
      showToast(_t('Deck konnte nicht gespeichert werden: {0}', errorText(err)));
    }
    return;
  }
  if (data.t === 'd') return;
  const collection = getCollection();
  if (action === 'trade') {
    if (data.t === 'w') {
      data.c.forEach((c) => {
        const mine = collection.find((e) => e.collectionId !== WISHLIST && (c.id ? e.cardId === c.id : normalizeName(e.name) === normalizeName(c.name)));
        if (!mine) return;
        addTradeItem('give', { entryId: mine.id, name: mine.name, cardId: mine.cardId, code: mine.code, rarity: mine.rarity, language: mine.language, price: mine.price, edition: mine.edition, maxQty: mine.quantity });
      });
    } else {
      data.c.filter((c) => wishedMatch(c, collection)).forEach((c) => addTradeItem('get', { name: c.name, cardId: c.id, code: c.code, price: null }));
    }
    els.importDialog.close();
    openSubView('trade');
    showToast(_t('Zum Tausch-Rechner hinzugefügt.'));
  }
  if (action === 'wish') {
    const list = collection;
    data.c.forEach((c) => {
      if (wishedMatch(c, list)) return;
      mergeInto(list, newEntry({ id: newId(), name: c.name, cardId: c.id, code: c.code, quantity: c.qty, collectionId: WISHLIST, note: _t('aus geteilter Liste') }));
    });
    saveCollection(list);
    els.importDialog.close();
    showToast(_t('Auf deine Wunschliste gesetzt.'));
  }
}

// Geteilter Link im Browser geöffnet (Handykamera) → Liste direkt anzeigen
async function checkSharedLink() {
  if (!/#s=/.test(location.hash)) return;
  try {
    const data = await unpackPayload(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    openImport(data);
  } catch (err) {
    showToast(errorText(err));
  }
}

export function initShare() {
  els.qrShareLink.addEventListener('click', () => shareText(els.qrTitle.textContent, currentShareLink));
  els.qrClose.addEventListener('click', () => els.qrDialog.close());
  els.importClose.addEventListener('click', () => els.importDialog.close());
  els.importActions.addEventListener('click', handleImportAction);
  els.deckQr.addEventListener('click', shareDeckQr);
  els.qrWish.addEventListener('click', () => shareListQr('w'));
  els.qrTrade.addEventListener('click', () => shareListQr('t'));
  [els.qrScanTrade, els.qrScanDecks].forEach((input) => input.addEventListener('change', handleQrFile));
  window.addEventListener('hashchange', checkSharedLink);
  checkSharedLink();
}
