import { _t, _tn } from './i18n.js';
import { $$, API_LANG, clamp, ctx2d, el, els, newId, priceText, takeFile, targetClosest } from './core.js';
import { loadImage } from './camera.js';
import { identifyCard } from './recognition.js';
import {
  collectionName, defaultTarget, fillCollectionOptions, getCollection, mergeInto, newEntry,
  removeFromWishlist, saveCollection, WISHLIST,
} from './collection.js';
import { addPhotoIfMissing, encodePhoto, photoQuality } from './photos.js';
import { recordPrices } from './values.js';
import { markNews } from './nav.js';
import { Events } from './events.js';
import { recognizeArtwork } from './artwork.js';
import { fetchCards, findPrint, pickCard, printPrice } from './cardapi.js';
import { detectQuad, grayOf, warpQuad } from './centering.js';
import { showToast } from './toast.js';

const PAGE = { cols: 3, rows: 3, cellW: 590, cellH: 860 };

/**
 * @typedef {object} CellResult
 * @property {number} n
 * @property {string} photo
 * @property {string} name
 * @property {import('./cardtext.js').SetCode | null} code
 * @property {string} source
 * @property {boolean} selected
 * @property {boolean} empty
 * @property {number | null} [cardId]
 * @property {number | null} [imageId]  alternatives Artwork laut Bilderkennung
 * @property {{ id: number, imageId?: number }[]} [imageCandidates]  Treffer der Bilderkennung
 * @property {number | null} [price]
 * @property {PriceKind} [priceKind]
 * @property {number | null} [cardPrice]  Kartenpreis über alle Ausgaben (für den Preisverlauf)
 * @property {string} [rarity]
 * @property {string} [archetype]
 * @property {string} [language]
 * @property {string} [edition]
 */

/** @type {{ img: HTMLCanvasElement | null, src: string, quad: number[][] | null, results: CellResult[], running: boolean }} */
export const pageScan = { img: null, src: '', quad: null, results: [], running: false };

/* Ecken festlegen */

function renderPageStage() {
  const { quad } = pageScan;
  if (!quad) return;
  els.psQuad.setAttribute('points', quad.map(([x, y]) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`).join(' '));
  $$('[data-pcorner]', els.psStage).forEach((handle) => {
    const [x, y] = quad[Number(handle.dataset.pcorner)];
    handle.style.left = `${(x * 100).toFixed(2)}%`;
    handle.style.top = `${(y * 100).toFixed(2)}%`;
  });
  // Hilfslinien für die 3×3-Felder (bilinear zwischen den Ecken)
  const [tl, tr, br, bl] = quad;
  /** @param {Point} a @param {Point} b @param {number} t */
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  /** @type {Point[][]} */
  const lines = [];
  [1 / 3, 2 / 3].forEach((t) => {
    lines.push([lerp(tl, tr, t), lerp(bl, br, t)]);
    lines.push([lerp(tl, bl, t), lerp(tr, br, t)]);
  });
  els.psGrid.setAttribute('d', lines.map(([a, b]) => `M${a[0] * 100},${a[1] * 100} L${b[0] * 100},${b[1] * 100}`).join(' '));
}

function initPageDragging() {
  /** @type {number | null} */
  let dragging = null;
  els.psStage.addEventListener('pointerdown', (event) => {
    const handle = targetClosest(event, '[data-pcorner]');
    if (!handle) return;
    dragging = Number(handle.dataset.pcorner);
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  els.psStage.addEventListener('pointermove', (event) => {
    if (dragging == null || !pageScan.quad) return;
    const rect = els.psStage.getBoundingClientRect();
    pageScan.quad[dragging] = [clamp((event.clientX - rect.left) / rect.width, 0, 1), clamp((event.clientY - rect.top) / rect.height, 0, 1)];
    renderPageStage();
  });
  const stop = () => { dragging = null; };
  els.psStage.addEventListener('pointerup', stop);
  els.psStage.addEventListener('pointercancel', stop);
}

/** @param {Event} event */
async function startPageScan(event) {
  const file = takeFile(event);
  if (!file || !file.type.startsWith('image/')) return;
  const img = await loadImage(file);
  const scale = Math.min(1, (photoQuality().id === 'max' ? 4800 : 3200) / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  ctx2d(c).drawImage(img, 0, 0, c.width, c.height);
  pageScan.src = c.toDataURL('image/jpeg', 0.92);
  pageScan.img = c;
  pageScan.results = [];
  // Rand der Kartenfläche suchen – klappt nicht immer, dann grob vorbelegen
  pageScan.quad = detectQuad(c) ?? [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]];
  els.psImg.src = pageScan.src;
  els.pageScanSection.hidden = false;
  els.psSetup.hidden = false;
  els.psResults.replaceChildren();
  els.psFooter.hidden = true;
  els.psStatus.textContent = _t('Ziehe die vier Punkte auf die äußeren Ecken der 9 Karten, dann „Karten erkennen“.');
  renderPageStage();
  els.pageScanSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* Zerlegen und erkennen */

/** @param {HTMLCanvasElement} page @param {number} col @param {number} row */
function cellCanvas(page, col, row, cellW = PAGE.cellW, cellH = PAGE.cellH) {
  const c = document.createElement('canvas');
  c.width = cellW;
  c.height = cellH;
  ctx2d(c).drawImage(page, col * cellW, row * cellH, cellW, cellH, 0, 0, cellW, cellH);
  // Innerhalb der Hülle die Karte genauer finden (Hülle/Zwischenraum abschneiden)
  const inner = detectQuad(c);
  if (inner) {
    const tight = warpQuad(c, inner, cellW, cellH, 0);
    return { canvas: tight, tight: true };
  }
  return { canvas: c, tight: false };
}

/** @param {HTMLCanvasElement} canvas */
function isEmptyCell(canvas) {
  const G = grayOf(canvas, 120);
  let sum = 0;
  let sq = 0;
  for (const v of G.g) { sum += v; sq += v * v; }
  const mean = sum / G.g.length;
  return Math.sqrt(sq / G.g.length - mean * mean) < 16;
}

/** @param {CellResult} result @param {string} name */
async function lookupCell(result, name) {
  const lang = els.language.value;
  let cards = await fetchCards(name, lang).catch(() => []);
  if (!cards.length && API_LANG[lang]) cards = await fetchCards(name, 'EN').catch(() => []);
  const card = cards.length ? pickCard(cards, name) : null;
  if (!card) {
    result.cardId = null;
    result.price = null;
    return false;
  }
  const rarity = findPrint(card, result.code)?.set_rarity ?? '';
  const { price, priceKind, base } = printPrice(card, result.code, rarity);
  Object.assign(result, {
    name: card.name, cardId: card.id ?? null, price, priceKind, cardPrice: base,
    imageId: result.imageCandidates?.find((c) => c.id === card.id)?.imageId ?? null,
    rarity, archetype: card.archetype ?? '', language: lang,
  });
  return true;
}

async function recognizePage() {
  if (pageScan.running || !pageScan.img || !pageScan.quad) return;
  pageScan.running = true;
  els.psRecognize.disabled = true;
  els.psSetup.hidden = true;
  // Feldgröße nach Fotoqualität und vorhandener Auflösung (eine Karte ≈ ein Drittel der Seite)
  const available = Math.max(pageScan.img.width, pageScan.img.height) / PAGE.rows;
  const cellH = Math.round(clamp(Math.min(available, photoQuality().side), PAGE.cellH, 1600));
  const cellW = Math.round(cellH * PAGE.cellW / PAGE.cellH);
  const page = warpQuad(pageScan.img, pageScan.quad, cellW * PAGE.cols, cellH * PAGE.rows, 0);
  pageScan.results = [];
  els.psResults.replaceChildren();

  for (let row = 0; row < PAGE.rows; row++) {
    for (let col = 0; col < PAGE.cols; col++) {
      const n = row * PAGE.cols + col + 1;
      const { canvas } = cellCanvas(page, col, row, cellW, cellH);
      /** @type {CellResult} */
      const result = { n, photo: encodePhoto(canvas), name: '', code: null, source: '', selected: false, empty: false };
      pageScan.results.push(result);

      if (isEmptyCell(canvas)) {
        result.empty = true;
        renderPageResults();
        continue;
      }
      els.psStatus.textContent = _t('Karte {0} von 9 wird erkannt…', n);
      renderPageResults();
      try {
        /** @type {Awaited<ReturnType<typeof recognizeArtwork>>} */
        let art = { status: 'skipped', candidates: [] };
        try { art = await recognizeArtwork(canvas); } catch { /* ohne Bild-Datenbank weiter */ }
        result.imageCandidates = art.candidates;
        const card = await identifyCard(canvas, true, art, (step) => { els.psStatus.textContent = _t('Karte {0} von 9: {1}', n, step); });
        result.code = card.code ?? null;
        result.edition = card.edition ?? 'unlimited';
        result.source = card.nameSource;
        if (card.name) {
          const found = await lookupCell(result, card.name);
          result.selected = found && [_t('Set-Code'), _t('Kartennummer'), _t('Bilderkennung'), _t('Kartentext')].includes(card.nameSource);
          if (!found) result.name = card.name;
        }
      } catch (err) {
        console.warn(err);
      }
      renderPageResults();
    }
  }
  const found = pageScan.results.filter((r) => r.cardId != null).length;
  const empty = pageScan.results.filter((r) => r.empty).length;
  els.psStatus.textContent = _t('Fertig: {0} erkannt{1}{2}.', found, empty ? _t(', {0} leer', empty) : '', 9 - found - empty ? _t(', {0} unsicher – Namen prüfen', 9 - found - empty) : '');
  fillCollectionOptions(els.psTarget, { value: defaultTarget() });
  els.psFooter.hidden = false;
  els.psRecognize.disabled = false;
  pageScan.running = false;
  renderPageResults();
}

function renderPageResults() {
  els.psResults.replaceChildren();
  pageScan.results.forEach((r, index) => {
    const li = el('li', null, { class: r.empty ? 'empty-cell' : r.cardId != null ? (r.selected ? 'sure' : 'unsure') : 'unknown' });
    const img = el('img', null, { src: r.photo, alt: _t('Feld {0}', r.n) });
    const body = el('div');
    if (r.empty) {
      body.append(el('strong', _t('Feld {0}: leer', r.n)));
    } else {
      const input = el('input', null, { type: 'text', value: r.name, placeholder: _t('Name eingeben'), 'data-ps-name': String(index), 'aria-label': _t('Name Karte {0}', r.n) });
      body.append(input, el('small', [
        r.code?.full, r.rarity, r.price != null ? priceText(r.price, r.priceKind) : (r.cardId != null ? _t('kein Preis') : ''),
        r.source && _t('über {0}', r.source),
      ].filter(Boolean).join(' · ') || (pageScan.running ? _t('wird erkannt…') : _t('nicht erkannt'))));
    }
    const check = el('input', null, { type: 'checkbox', 'data-ps-pick': String(index), 'aria-label': _t('Karte {0} übernehmen', r.n) });
    check.checked = r.selected;
    check.disabled = r.empty || r.cardId == null;
    li.append(img, body, check);
    els.psResults.append(li);
  });
  const count = pageScan.results.filter((r) => r.selected).length;
  els.psAdd.textContent = _tn(count, '{0} Karte hinzufügen', '{0} Karten hinzufügen');
  els.psAdd.disabled = !count || pageScan.running;
}

/** @param {Event} event */
async function handlePageResultChange(event) {
  const pick = /** @type {HTMLInputElement | null} */ (targetClosest(event, '[data-ps-pick]'));
  if (pick) {
    pageScan.results[Number(pick.dataset.psPick)].selected = pick.checked;
    renderPageResults();
    return;
  }
  const input = /** @type {HTMLInputElement | null} */ (targetClosest(event, '[data-ps-name]'));
  if (input) {
    const result = pageScan.results[Number(input.dataset.psName)];
    const name = input.value.trim();
    if (name.length < 2) return;
    result.name = name;
    result.source = _t('von dir eingegeben');
    input.disabled = true;
    result.selected = await lookupCell(result, name);
    if (!result.selected) showToast(_t('„{0}“ nicht gefunden.', name));
    renderPageResults();
  }
}

function addPageCards() {
  const picked = pageScan.results.filter((r) => r.selected && r.cardId != null);
  if (!picked.length) return;
  const target = els.psTarget.value;
  let collection = getCollection();
  picked.forEach((r) => {
    const entry = mergeInto(collection, newEntry({
      id: newId(), name: r.name, cardId: r.cardId, imageId: r.imageId, code: r.code?.full ?? '', rarity: r.rarity, language: r.language,
      edition: r.edition, quantity: 1, price: r.price, priceKind: r.priceKind, condition: 'NM', collectionId: target, archetype: r.archetype,
    }));
    addPhotoIfMissing(entry.id, r.photo);
    Events.emit('card:added', { entry: { ...entry, quantity: 1, price: r.price ?? null, rarity: r.rarity ?? '' }, qty: 1 });
    if (target !== WISHLIST) collection = removeFromWishlist(collection, r, 1).list;
  });
  recordPrices(picked.flatMap((r) => (r.cardPrice ? [{ card: r, price: r.cardPrice }] : [])));
  saveCollection(collection);
  showToast(_tn(picked.length, '{0} Karte zu „{1}“ hinzugefügt – mit Foto im Ordner.', '{0} Karten zu „{1}“ hinzugefügt – mit Foto im Ordner.', collectionName(target)));
  markNews('sammlung');
  closePageScan();
}

function closePageScan() {
  els.pageScanSection.hidden = true;
  pageScan.results = [];
  pageScan.img = null;
}

export function initPageScan() {
  els.pageScanInput.addEventListener('change', (event) => startPageScan(event).catch((err) => showToast(err.message)));
  els.psRecognize.addEventListener('click', () => recognizePage());
  els.psResults.addEventListener('change', handlePageResultChange);
  els.psAdd.addEventListener('click', addPageCards);
  els.psClose.addEventListener('click', closePageScan);
  initPageDragging();
}
