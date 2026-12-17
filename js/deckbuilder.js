import { _t } from './i18n.js';
import { el, els, errorText, pl, targetClosest } from './core.js';
import { getCollection, WISHLIST } from './collection.js';
import { createDeck, openDeck } from './decks.js';
import { fillArchetypes } from './binder.js';
import { markNews } from './nav.js';
import { apiGet } from './cardapi.js';
import { normalizeName } from './cardtext.js';
import { BAN_LIMIT, banStatus, loadBanlist } from './banlist.js';
import { showToast } from './toast.js';
import { deckCardFromApi, isExtraCard, ownedCount, updateDeck } from './decks-data.js';
import { emptyState } from './icons.js';

const AUTO_DECK_SIZE = 40;
const AUTO_EXTRA_MAX = 15;
// Bekannte Allrounder (englische Namen; werden nur genommen, wenn du sie besitzt)
const STAPLES = [
  'Ash Blossom & Joyous Spring', 'Maxx "C"', 'Effect Veiler', 'Infinite Impermanence', 'Ghost Ogre & Snow Rabbit',
  'Ghost Belle & Haunted Mansion', 'Nibiru, the Primal Being', 'Droll & Lock Bird', 'Called by the Grave',
  'Crossout Designator', 'Triple Tactics Talent', 'Pot of Prosperity', 'Pot of Desires', 'Pot of Extravagance',
  'Monster Reborn', 'Dark Hole', 'Raigeki', 'Harpie\'s Feather Duster', 'Lightning Storm', 'Forbidden Droplet',
  'Cosmic Cyclone', 'Twin Twisters', 'Mystical Space Typhoon', 'Book of Moon', 'Solemn Judgment', 'Torrential Tribute',
  'Mirror Force', 'Dark Ruler No More', 'Evenly Matched',
];

/** @param {ApiCard} card */
const cardViews = (card) => card.misc_info?.[0]?.views ?? 0;

// Besitzte Archetypen (ohne Wunschliste) – meiste verschiedene Karten zuerst
function ownedArchetypes() {
  const groups = new Map();
  getCollection()
    .filter((e) => e.collectionId !== WISHLIST && e.kind !== 'sealed' && e.archetype)
    .forEach((e) => {
      if (!groups.has(e.archetype)) groups.set(e.archetype, { name: e.archetype, cards: new Set(), copies: 0 });
      const g = groups.get(e.archetype);
      g.cards.add(e.cardId ?? normalizeName(e.name));
      g.copies += e.quantity;
    });
  return [...groups.values()].sort((a, b) => b.cards.size - a.cards.size || b.copies - a.copies);
}

// Englische Liste: sie ist vollständig (übersetzte Listen lassen nicht erschienene Karten weg)
/** @param {Record<string, string>} params @returns {Promise<ApiCard[]>} */
async function fetchCardList(params) {
  const json = await apiGet('cardinfo.php', { ...params, misc: 'yes' });
  return json?.data ?? [];
}

/* Kern: aus Kartenliste + Besitz ein Deck zusammenstellen (ohne Netz, gut testbar) */
/**
 * @param {ApiCard[]} archetypeCards @param {ApiCard[]} stapleCards
 * @param {(card: { id: number, name: string }) => number} owned  wie oft die Karte in der Sammlung ist
 */
function planDeck(archetypeCards, stapleCards, owned) {
  /** @param {ApiCard} card */
  const limit = (card) => {
    const status = banStatus(card.id);
    return status ? BAN_LIMIT[status] : 3;
  };
  const have = owned;
  /** @type {DeckCard[]} */
  const main = [];
  /** @type {DeckCard[]} */
  const extra = [];
  const used = new Set();
  const mainCount = () => main.reduce((s, c) => s + c.qty, 0);
  const extraCount = () => extra.reduce((s, c) => s + c.qty, 0);
  /** @param {DeckCard[]} list @param {ApiCard} card @param {number} qty */
  const add = (list, card, qty) => {
    if (qty <= 0 || used.has(card.id)) return;
    used.add(card.id);
    list.push({ ...deckCardFromApi(card), qty });
  };
  const byViews = [...archetypeCards].sort((a, b) => cardViews(b) - cardViews(a));
  const mainCards = byViews.filter((c) => !isExtraCard(c));
  const extraCards = byViews.filter((c) => isExtraCard(c));

  // 1. Archetyp-Karten, die du hast
  mainCards.forEach((c) => {
    if (mainCount() < 60) add(main, c, Math.min(have(c), limit(c), 60 - mainCount()));
  });
  extraCards.forEach((c) => {
    if (extraCount() < AUTO_EXTRA_MAX) add(extra, c, Math.min(have(c), limit(c), AUTO_EXTRA_MAX - extraCount()));
  });
  const ownedMain = mainCount();
  // 2. Allrounder, die du hast
  stapleCards.forEach((c) => {
    if (mainCount() < AUTO_DECK_SIZE && !isExtraCard(c)) add(main, c, Math.min(have(c), limit(c), AUTO_DECK_SIZE - mainCount()));
  });
  // 3. Fehlende beliebte Archetyp-Karten bis 40
  mainCards.forEach((c) => {
    if (mainCount() < AUTO_DECK_SIZE) add(main, c, Math.min(limit(c), AUTO_DECK_SIZE - mainCount()));
  });
  // 4. Extra-Deck: fehlende beliebte Archetyp-Karten, bis mindestens 6 drin sind
  extraCards.forEach((c) => {
    if (extraCount() < Math.min(6, extraCards.length)) add(extra, c, 1);
  });
  const total = mainCount() + extraCount();
  const ownedTotal = [...main, ...extra].reduce((s, c) => s + Math.min(c.qty, have({ id: c.id, name: c.name })), 0);
  return { main, extra, ownedMain, ownedTotal, total };
}

/** @param {string} archetype */
async function buildDeckFromCollection(archetype) {
  els.autoDeckStatus.textContent = _t('Lade Karten des Archetyps „{0}“…', archetype);
  els.autoDeckList.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    const [archetypeCards, stapleCards] = await Promise.all([
      fetchCardList({ archetype }),
      fetchCardList({ name: STAPLES.join('|') }).catch(() => []),
    ]);
    if (!archetypeCards.length) throw new Error(_t('Keine Karten zu diesem Archetyp gefunden.'));
    await loadBanlist().catch(() => null);
    const collection = getCollection();
    const plan = planDeck(archetypeCards, stapleCards, (card) => ownedCount(card, collection));
    const deck = createDeck(_t('{0} (aus Sammlung)', archetype));
    updateDeck(deck.id, (d) => {
      d.main = plan.main;
      d.extra = plan.extra;
    });
    els.autoDeckDialog.close();
    openDeck(deck.id);
    markNews('decks');
    const missing = plan.total - plan.ownedTotal;
    showToast(missing
      ? _t('Deck gebaut: {0} von {1} Karten hast du schon. Die fehlenden kannst du unten auf die Wunschliste setzen.', plan.ownedTotal, plan.total)
      : _t('Deck gebaut – du hast schon alle {0} Karten!', plan.total));
  } catch (error) {
    els.autoDeckStatus.textContent = navigator.onLine ? errorText(error) : _t('Keine Internetverbindung.');
  } finally {
    els.autoDeckList.querySelectorAll('button').forEach((b) => { b.disabled = false; });
  }
}

async function openAutoDeck() {
  els.autoDeckStatus.textContent = '';
  els.autoDeckList.replaceChildren(el('li', _t('Suche Archetypen in deiner Sammlung…'), { class: 'empty' }));
  els.autoDeckDialog.showModal();
  // ältere Einträge kennen ihren Archetyp evtl. noch nicht
  if (navigator.onLine) await fillArchetypes().catch(() => false);
  const list = ownedArchetypes();
  els.autoDeckList.replaceChildren();
  if (!list.length) {
    els.autoDeckList.append(emptyState(_t('Noch keine Archetypen in deiner Sammlung – scanne ein paar Karten, dann geht es los.'), 'sparkle'));
    return;
  }
  list.slice(0, 30).forEach((g) => {
    const button = el('button', null, { type: 'button', 'data-archetype': g.name });
    button.append(el('strong', g.name), el('small', _t('{0} verschiedene · {1}', g.cards.size, pl(g.copies, 'Karte', 'Karten'))));
    const li = el('li');
    li.append(button);
    els.autoDeckList.append(li);
  });
}

export function initDeckBuilder() {
  if (!els.autoDeckOpen) return;
  els.autoDeckOpen.addEventListener('click', openAutoDeck);
  els.autoDeckCancel.addEventListener('click', () => els.autoDeckDialog.close());
  els.autoDeckDialog.addEventListener('click', (event) => {
    if (event.target === els.autoDeckDialog) els.autoDeckDialog.close();
  });
  els.autoDeckList.addEventListener('click', (event) => {
    const button = /** @type {HTMLButtonElement | null} */ (targetClosest(event, 'button[data-archetype]'));
    if (button?.dataset.archetype && !button.disabled) buildDeckFromCollection(button.dataset.archetype);
  });
}
