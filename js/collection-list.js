// Sammlungsliste: Anzeige, Filter, seitenweises Laden, Sammlungen verwalten

import { _t, _tn } from './i18n.js';
import {
  clamp, CONDITIONS, CONFIG, editionNote, el, els, euro, LANG_NAMES, newId, priceText, session,
  targetClosest,
} from './core.js';
import { emptyState, withIcon } from './icons.js';
import {
  ALL, cardKeys, collectionName, defaultTarget, entryValue, fillCollectionOptions, getCollection,
  getCollections, MAIN_COLLECTION, MARKS, mergeInto, newEntry, PRODUCTS, sameCard, saveCollection,
  saveCollections, WISHLIST,
} from './collection.js';
import { takeSnapshot } from './backup.js';
import { PhotoDB } from './photos.js';
import { SHOP_TARGET } from './shopping.js';
import { aceEntryId } from './rewards.js';
import { openSellDialog } from './market.js';
import { openCardDialog } from './collection-dialog.js';
import { Events } from './events.js';
import { load, save } from './store.js';
import { showToast } from './toast.js';
import { getProfile } from './profile.js';
import { fitOrWiden, fitText, keepFitted, keepFittedOrWide } from './fit-text.js';
import { entryThumb, forgetThumbs } from './entry-thumbs.js';
import { CardViewer } from './cardview.js';
import { cardMetaReady, levelSection, loadCardMeta, typeSection } from './card-meta.js';

// Sammlungsname: erst kleiner, aber nie unter 70 % (bei großer Schrift sonst kleiner als normal);
// passt er dann nicht, steht die Auswahl allein in der Zeile und „+“ und „⋯“ darunter
const PICKER_FIT = 0.7;
const pickerRow = () => /** @type {HTMLElement} */ (els.collectionSelect.parentElement);
const fitPicker = () => fitOrWiden(els.collectionSelect, PICKER_FIT, pickerRow(), 'picker-wide');

function renderCollectionPicker() {
  if (session.activeCollection !== ALL && session.activeCollection !== WISHLIST && !getCollections().some((c) => c.id === session.activeCollection)) {
    session.activeCollection = MAIN_COLLECTION;
  }
  fillCollectionOptions(els.collectionSelect, { includeAll: true, value: session.activeCollection });
  fitPicker();
  const fixed = session.activeCollection === ALL || session.activeCollection === WISHLIST;
  els.collRename.disabled = fixed;
  const seriesTo = els.seriesTarget.value || load(CONFIG.storage.target, MAIN_COLLECTION);
  fillCollectionOptions(els.seriesTarget);
  els.seriesTarget.append(el('option', _t('Einkaufsliste'), { value: SHOP_TARGET }));
  if ([...els.seriesTarget.options].some((o) => o.value === seriesTo)) els.seriesTarget.value = seriesTo;
}

/** @param {string} text */
function setCollectionStatus(text) {
  els.collectionStatus.textContent = text;
}

export function filteredCollection() {
  const query = els.collectionSearch.value.trim().toLowerCase();
  const lang = els.filterLanguage.value;
  const sort = els.sortCollection.value;

  const mark = els.filterMark.value;
  const edition = els.filterEdition.value;
  const list = entriesInView().filter((e) => {
    if (edition && e.edition !== edition) return false;
    if (lang && e.language !== lang) return false;
    if (mark === 'none' ? e.mark : mark && e.mark !== mark) return false;
    if (!query) return true;
    return [e.name, e.code, e.rarity, e.note, e.location].some((v) => v.toLowerCase().includes(query));
  });

  /** @param {CollectionEntry} a @param {CollectionEntry} b */
  const byName = (a, b) => a.name.localeCompare(b.name, 'de');
  const sectionOf = SECTIONS[sort];
  if (sectionOf) {
    // Abschnitt einmal je Eintrag bestimmen (nicht bei jedem Vergleich), dann nach Abschnitt, Set-Code, Name
    const sections = new Map(list.map((e) => [e, sectionOf(e)]));
    const order = (/** @type {CollectionEntry} */ e) => /** @type {Section} */ (sections.get(e)).order;
    const byCode = (/** @type {CollectionEntry} */ a, /** @type {CollectionEntry} */ b) => (sort === 'set' ? (a.code || '~').localeCompare(b.code || '~') : 0);
    return list.sort((a, b) => order(a) - order(b) || byCode(a, b) || byName(a, b));
  }
  /** @type {Record<string, (a: CollectionEntry, b: CollectionEntry) => number>} */
  const sorters = {
    date: (a, b) => b.added.localeCompare(a.added),
    name: byName,
    value: (a, b) => entryValue(b) - entryValue(a) || byName(a, b),
  };
  return list.sort(sorters[sort] ?? sorters.date);
}

/* Sortierungen mit Zwischenüberschriften: Abschnitt je Eintrag (Schlüssel, Reihenfolge, Überschrift) */
/** @typedef {import('./card-meta.js').Section} Section */
// Sprache: Reihenfolge wie in LANG_NAMES (Deutsch, Englisch, Französisch …)
const LANGUAGE_ORDER = Object.keys(LANG_NAMES);
/** @param {string} code */
const setPrefix = (code) => (code.includes('-') ? code.split('-')[0].trim().toUpperCase() : '');
/** @type {Partial<Record<string, (e: CollectionEntry) => Section>>} */
const SECTIONS = {
  language: (e) => ({ key: e.language, order: LANGUAGE_ORDER.indexOf(e.language), label: LANG_NAMES[e.language] ?? e.language }),
  // Set: nach Set-Kürzel (LOB-DE005 → LOB); Einträge ohne Set-Code zuletzt
  set: (e) => {
    const prefix = setPrefix(e.code);
    return { key: prefix, order: prefix ? 0 : 1, label: prefix || _t('Ohne Set-Code') };
  },
  level: levelSection,
  type: typeSection,
};
// brauchen die Kartendatenbank (Kartenart, Stufe) – wird beim ersten Wählen geladen
const NEEDS_CARD_DATA = new Set(['level', 'type']);

// Einträge der gewählten Sammlung ("Alle" = alle außer Wunschliste)
function entriesInView() {
  const all = getCollection();
  return session.activeCollection === ALL
    ? all.filter((e) => e.collectionId !== WISHLIST)
    : all.filter((e) => e.collectionId === session.activeCollection);
}

/* Sammlungswert: ändert er sich, zählt er vom alten zum neuen Betrag (0,45 s) – beim ersten Anzeigen,
   unsichtbar oder bei „Bewegung reduzieren“ steht er sofort da. Die Schrift wird vorher für den
   längeren der beiden Beträge angepasst, damit beim Zählen nichts gekürzt wird. */
/** @type {number | null} */
let shownValue = null;
let countFrame = 0;
const COUNT_MS = 450;

/** @param {number} value */
function showValue(value) {
  const from = shownValue;
  shownValue = value;
  cancelAnimationFrame(countFrame);
  const calm = from == null || from === value || !els.statValue.offsetParent || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const longer = from != null && euro.format(from).length > euro.format(value).length ? from : value;
  els.statValue.textContent = euro.format(calm ? value : longer);
  fitText(els.statValue, 0.5);
  if (calm || from == null) return;
  els.statValue.textContent = euro.format(from); // im selben Schritt zurück: der Endwert blitzt nicht auf
  const start = performance.now();
  /** @param {number} now */
  const step = (now) => {
    // der Zeitstempel eines Bilds kann vor „start“ liegen – nie unter 0, sonst sinkt der Wert kurz
    const k = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
    els.statValue.textContent = euro.format(from + (value - from) * (1 - (1 - k) ** 3));
    if (k < 1) countFrame = requestAnimationFrame(step);
    else fitText(els.statValue, 0.5);
  };
  countFrame = requestAnimationFrame(step);
}

function renderStats() {
  const collection = entriesInView();
  els.statValueLabel.textContent = session.activeCollection === WISHLIST ? _t('Kosten') : session.activeCollection === ALL ? _t('Gesamtwert (alle)') : _t('Wert');
  const cards = collection.reduce((sum, e) => sum + e.quantity, 0);
  const value = collection.reduce((sum, e) => sum + entryValue(e), 0);
  els.statCards.textContent = String(cards);
  els.statUnique.textContent = String(collection.length);
  showValue(value);

  const hasEntries = collection.length > 0;
  const hasAny = getCollection().length > 0;
  els.updatePrices.disabled = !hasAny;
  els.exportCsv.disabled = !hasAny;
  els.exportBackup.disabled = !hasAny;
  els.shareList.disabled = !hasEntries;
}

// Am Filter-Knopf: wie viele Filter gerade wirken (Sortierung zählt mit, wenn nicht „Neueste zuerst“)
function showFilterCount() {
  const active = [els.filterLanguage.value, els.filterEdition.value, els.filterMark.value, els.sortCollection.value !== 'date']
    .filter(Boolean).length;
  els.filterCount.textContent = String(active);
  els.filterCount.hidden = active === 0;
}

/* Große Sammlungen: nur eine Seite zeichnen, der Rest kommt beim Herunterscrollen dazu */
const COLLECTION_PAGE = 60;

let collectionShown = COLLECTION_PAGE;

let collectionViewKey = '';

/** @type {{ list: CollectionEntry[], items: EntryGroup[], ace: string | null, gameProfile: ReturnType<typeof getProfile>, copies: Map<string, number> } | null} */
let collectionPage = null;

/** @type {IntersectionObserver | null} */
let collectionObserver = null;
/** @type {string | null} Eintrag, dessen Anzahl gerade per +/− geändert wurde (hüpft einmal) */
let bumpId = null;

/* „Nach Karte zusammenfassen“: gleiche Karten (alle Sprachen, Zustände, Auflagen) als eine Zeile,
   die Einzeleinträge lassen sich aufklappen. Der Schalter wird gemerkt, aufgeklappte Karten nur bis zum Neuladen. */
const GROUP_KEY = 'ygo.groupCollection';
/** @type {Set<string>} */
const openGroups = new Set();

/** @typedef {{ key: string, entries: CollectionEntry[] }} EntryGroup */

/** @param {EntryGroup} g */
const groupValue = (g) => g.entries.reduce((sum, e) => sum + entryValue(e), 0);

/**
 * Gefilterte, sortierte Liste → Zeilen. Eine Gruppe steht dort, wo ihr erster Eintrag steht;
 * nach Wert sortiert zählt der Gesamtwert der Gruppe.
 * @param {CollectionEntry[]} list @returns {EntryGroup[]}
 */
function groupEntries(list) {
  if (!els.groupCollection.checked) return list.map((e) => ({ key: `entry:${e.id}`, entries: [e] }));
  const cardKey = cardKeys(getCollection());
  // mit Zwischenüberschriften: je Abschnitt zusammenfassen („Wiedergeburt“ unter Deutsch, „Monster Reborn“ unter
  // Englisch; nach Set: LOB und SDY getrennt), damit Zeile und Überschrift dieselben Karten zählen
  const sectionOf = SECTIONS[els.sortCollection.value];
  /** @param {CollectionEntry} e */
  const keyOf = (e) => (sectionOf ? `${cardKey(e)}|${sectionOf(e).key}` : cardKey(e));
  /** @type {Map<string, CollectionEntry[]>} */
  const groups = new Map();
  list.forEach((e) => {
    const key = keyOf(e);
    const group = groups.get(key);
    if (group) group.push(e);
    else groups.set(key, [e]);
  });
  const items = [...groups].map(([key, entries]) => ({ key, entries }));
  if (els.sortCollection.value === 'value') {
    items.sort((a, b) => groupValue(b) - groupValue(a) || a.entries[0].name.localeCompare(b.entries[0].name, 'de'));
  }
  return items;
}

export function renderCollection() {
  const gameProfile = getProfile();
  const ace = gameProfile ? aceEntryId(gameProfile) : null;
  renderCollectionPicker();
  renderStats();
  Events.emit('collection:shown'); // Ordner, Fortschritt und Wert zeichnen sich mit
  const list = filteredCollection();
  forgetThumbs(els.collectionList);
  els.collectionList.replaceChildren();
  collectionObserver?.disconnect();
  // Neuer Filter/Ordner → wieder oben mit der ersten Seite beginnen
  const viewKey = [session.activeCollection, els.collectionSearch.value, els.filterLanguage.value, els.sortCollection.value, els.filterMark.value, els.filterEdition.value, els.groupCollection.checked].join('|');
  if (viewKey !== collectionViewKey) {
    collectionViewKey = viewKey;
    collectionShown = COLLECTION_PAGE;
  }
  // Stufe/Kartenart: erst die Kartendatenbank laden, dann zeichnen
  if (NEEDS_CARD_DATA.has(els.sortCollection.value) && !cardMetaReady()) {
    collectionPage = null;
    els.collectionList.append(el('li', _t('Kartendaten werden geladen …'), { class: 'empty' }));
    loadCardMeta().then(() => { if (NEEDS_CARD_DATA.has(els.sortCollection.value)) renderCollection(); });
    return;
  }
  collectionPage = { list, items: groupEntries(list), ace, gameProfile, copies: sectionCopies(list) };
  showFilterCount();

  if (!list.length) {
    els.collectionList.append(emptyCollection());
    return;
  }

  appendCollectionItems(0, collectionShown);
  bumpId = null;
}

// leer: Sammlung (→ scannen), Wunschliste (→ fehlende Karten aus einem Deck) oder nur der Filter
function emptyCollection() {
  if (entriesInView().length) return el('li', _t('Keine Treffer für diesen Filter.'), { class: 'empty' });
  return session.activeCollection === WISHLIST
    ? emptyState(_t('Die Wunschliste ist leer. Füge Karten hinzu oder übernimm fehlende Karten aus einem Deck.'), 'star', { label: _t('Zu den Decks'), goto: 'decks' })
    : emptyState(_t('Noch keine Karten. Scanne eine Karte oder füge sie manuell hinzu.'), 'collection', { label: _t('Karte scannen'), goto: 'scan' });
}

/** @param {number} from @param {number} to */
function appendCollectionItems(from, to) {
  if (!collectionPage) return;
  const { items: rows, ace, gameProfile } = collectionPage;
  els.collectionList.querySelector('.load-more')?.remove();
  const frag = document.createDocumentFragment();
  const sectionOf = SECTIONS[els.sortCollection.value];
  // beim Nachladen: Überschrift nur, wenn der Abschnitt nicht schon auf der vorigen Seite begonnen hat
  let current = sectionOf && from > 0 ? sectionOf(rows[from - 1].entries[0]).key : null;
  rows.slice(from, to).forEach((g) => {
    const section = sectionOf?.(g.entries[0]);
    if (section && section.key !== current) {
      current = section.key;
      frag.append(sectionHeading(section));
    }
    frag.append(rowFor(g, ace, gameProfile));
  });
  els.collectionList.append(frag);
  const rest = rows.length - to;
  if (rest <= 0) return;
  const more = el('li', null, { class: 'load-more' });
  more.append(el('button', _t('Weitere {0} anzeigen ({1} übrig)', Math.min(COLLECTION_PAGE, rest), rest), { type: 'button', 'data-action': 'more' }));
  els.collectionList.append(more);
  if ('IntersectionObserver' in window) {
    collectionObserver?.disconnect();
    collectionObserver = new IntersectionObserver((items) => {
      if (items.some((i) => i.isIntersecting)) showMoreCollection();
    }, { rootMargin: '600px 0px' });
    collectionObserver.observe(more);
  }
}

function showMoreCollection() {
  if (!collectionPage) return;
  collectionObserver?.disconnect();
  const from = collectionShown;
  collectionShown += COLLECTION_PAGE;
  appendCollectionItems(from, collectionShown);
}

// Karten je Abschnitt im aktuellen Filter – einmal je Zeichnen, nicht je Überschrift
/** @param {CollectionEntry[]} list @returns {Map<string, number>} */
function sectionCopies(list) {
  const sectionOf = SECTIONS[els.sortCollection.value];
  /** @type {Map<string, number>} */
  const copies = new Map();
  if (sectionOf) list.forEach((e) => { const { key } = sectionOf(e); copies.set(key, (copies.get(key) ?? 0) + e.quantity); });
  return copies;
}

// Zwischenüberschrift: „Deutsch · 12 Karten“, „Stufe 4 · 30 Karten“, „LOB · 5 Karten“ (Anzahl im aktuellen Filter)
/** @param {Section} section */
function sectionHeading(section) {
  const copies = collectionPage?.copies.get(section.key) ?? 0;
  return el('li', `${section.label} · ${_tn(copies, '{0} Karte', '{0} Karten')}`, { class: 'collection-heading' });
}

/** @param {EntryGroup} g @param {string | null} ace @param {Profile} gameProfile */
function rowFor(g, ace, gameProfile) {
  return g.entries.length === 1 ? collectionItem(g.entries[0], ace, gameProfile) : groupItem(g, ace, gameProfile);
}

// „Monster Reborn · 3 Karten · 2× Englisch · 1× Deutsch“, Gesamtwert, aufklappbar zu den Einzeleinträgen
/** @param {EntryGroup} g @param {string | null} ace @param {Profile} gameProfile */
function groupItem(g, ace, gameProfile) {
  const [first] = g.entries;
  const qty = g.entries.reduce((sum, e) => sum + e.quantity, 0);
  /** @type {Map<string, number>} */
  const byLanguage = new Map();
  g.entries.forEach((e) => byLanguage.set(e.language, (byLanguage.get(e.language) ?? 0) + e.quantity));
  const languages = [...byLanguage].sort((a, b) => b[1] - a[1]).map(([lang, n]) => `${n}× ${LANG_NAMES[lang] ?? lang}`).join(' · ');
  const otherNames = [...new Set(g.entries.map((e) => e.name))].filter((name) => name !== first.name);

  const info = el('div', null, { class: 'card-info' });
  info.append(el('strong', first.name));
  if (otherNames.length) info.append(el('small', _t('auch: {0}', otherNames.join(', '))));
  info.append(el('small', languages));

  const value = el('div', null, { class: 'card-value' });
  const priced = g.entries.some((e) => e.price != null);
  value.append(el('strong', priced ? euro.format(groupValue(g)) : '–'), el('small', _tn(qty, '{0} Karte', '{0} Karten')));

  const open = openGroups.has(g.key);
  const actions = el('div', null, { class: 'card-actions' });
  actions.append(el('button', open ? _t('Einzeln zuklappen') : _tn(g.entries.length, '{0} Eintrag zeigen', '{0} Einträge zeigen'), {
    type: 'button', 'data-action': 'group', 'data-key': g.key, 'aria-expanded': String(open),
  }));

  const li = el('li', null, { class: 'card-entry card-group', 'data-key': g.key });
  li.append(entryThumb(first), info, value, actions);
  if (open) {
    const sub = el('ul', null, { class: 'group-entries', 'aria-label': _t('Einträge von {0}', first.name) });
    g.entries.forEach((e) => sub.append(collectionItem(e, ace, gameProfile)));
    li.append(sub);
  }
  return li;
}

/** @param {string} key */
function toggleGroup(key) {
  if (!collectionPage) return;
  const { items, ace, gameProfile } = collectionPage;
  const group = items.find((g) => g.key === key);
  const row = [.../** @type {NodeListOf<HTMLElement>} */ (els.collectionList.querySelectorAll('.card-group'))].find((li) => li.dataset.key === key);
  if (!group || !row) return;
  if (openGroups.has(key)) openGroups.delete(key);
  else openGroups.add(key);
  const fresh = groupItem(group, ace, gameProfile);
  row.replaceWith(fresh);
  /** @type {HTMLElement | null} */ (fresh.querySelector('[data-action="group"]'))?.focus();
}

/** @param {CollectionEntry} e @param {string | null} ace  Eintrag mit den meisten Siegen im Kartenspiel @param {Profile} gameProfile */
function collectionItem(e, ace, gameProfile) {
  const info = el('div', null, { class: 'card-info' });
  info.append(el('strong', e.name));
  const meta = [e.code, e.rarity, LANG_NAMES[e.language], CONDITIONS[e.condition], editionNote(e.edition)].filter(Boolean).join(' · ');
  if (meta) info.append(el('small', meta));
  const tags = entryTags(e, ace, gameProfile);
  if (tags.childElementCount) info.append(tags);
  info.append(...entryNotes(e));

  const li = el('li', null, { class: 'card-entry' });
  li.append(entryThumb(e), info, entryValueBox(e), entryActions(e));
  return li;
}

// Markierungen: Sammlung, Tausch/Verkauf, Ass, Versiegelt, Grading, Siege im Kartenspiel
/** @param {CollectionEntry} e @param {string | null} ace @param {Profile} gameProfile */
function entryTags(e, ace, gameProfile) {
  const tags = el('div', null, { class: 'entry-tags' });
  if (session.activeCollection === ALL) tags.append(el('span', collectionName(e.collectionId), { class: 'tag' }));
  if (e.mark) tags.append(el('span', MARKS[e.mark], { class: `tag tag-${e.mark}` }));
  if (e.id === ace) tags.append(withIcon(el('span', _t('Ass'), { class: 'tag tag-ace' }), 'crown'));
  if (e.kind === 'sealed') tags.append(withIcon(el('span', PRODUCTS[e.product] ?? _t('Versiegelt'), { class: 'tag tag-sealed' }), 'box'));
  if (e.gradeCompany) tags.append(gradedTag(e));
  const cardWins = gameProfile?.cardWins[e.id];
  if (cardWins) tags.append(withIcon(el('span', _tn(cardWins, '{0} Sieg', '{0} Siege'), { class: 'tag tag-wins' }), 'swords'));
  return tags;
}

// PSA-Zertifikate lassen sich online nachprüfen → als Link
/** @param {CollectionEntry} e */
function gradedTag(e) {
  const label = `${e.gradeCompany}${e.grade ? ` ${e.grade}` : ''}`;
  if (e.gradeCompany === 'PSA' && e.cert) {
    return el('a', `${label} · #${e.cert}`, { class: 'tag tag-graded', href: `https://www.psacard.com/cert/${encodeURIComponent(e.cert)}`, target: '_blank', rel: 'noopener' });
  }
  return el('span', `${label}${e.cert ? ` · #${e.cert}` : ''}`, { class: 'tag tag-graded' });
}

// Zusatzzeilen: Echtheits-Check, Grading-Einschätzung, Lagerort, Einkauf, Notiz
/** @param {CollectionEntry} e */
function entryNotes(e) {
  const lines = [];
  if (e.auth) {
    const score = e.auth.score != null ? ` (${e.auth.score} %)` : '';
    lines.push(el('small', _t('Check: {0}{1}', e.auth.verdict, score), { class: `auth-badge auth-${e.auth.level ?? 'none'}` }));
  }
  if (e.grading) {
    const g = e.grading;
    const lvl = g.ceiling >= 9 ? 'good' : g.ceiling >= 7 ? 'warn' : 'bad';
    lines.push(el('small', _t('Grading: max. PSA {0}{1}', g.ceiling, g.lr ? ` · ${g.lr}/${100 - g.lr}` : ''), { class: `auth-badge auth-${lvl}` }));
  }
  if (e.location) lines.push(withIcon(el('small', e.location, { class: 'location' }), 'pin'));
  if (e.purchase != null && e.collectionId !== WISHLIST) lines.push(purchaseLine(e, e.purchase));
  if (e.note) lines.push(el('small', e.note, { class: 'note' }));
  return lines;
}

// „Gekauft für 3,00 € · +4,00 €“ – Gewinn oder Verlust auf dem Papier
/** @param {CollectionEntry} e @param {number} purchase */
function purchaseLine(e, purchase) {
  const diff = e.price != null ? (e.price - purchase) * e.quantity : null;
  const change = diff != null ? ` · ${diff >= 0 ? '+' : '−'}${euro.format(Math.abs(diff))}` : '';
  const trend = diff == null ? '' : diff >= 0 ? ' up' : ' down';
  return el('small', _t('Gekauft für {0}{1}', euro.format(purchase), change), { class: `purchase${trend}` });
}

/** @param {CollectionEntry} e */
function entryValueBox(e) {
  const value = el('div', null, { class: 'card-value' });
  if (e.price != null) {
    value.append(
      el('strong', priceText(entryValue(e), e.priceKind)),
      el('small', `${e.quantity} × ${priceText(e.price, e.priceKind)}${e.priceManual ? ` ${_t('(manuell)')}` : ''}`),
    );
  } else {
    value.append(el('strong', '–'), el('small', _t('{0} × kein Preis', e.quantity)));
  }
  return value;
}

// Unter jeder Karte: Anzahl ändern, rechts „⋯“ mit Bearbeiten/Verschieben/Löschen.
// Auf der Wunschliste bleibt „Habe ich ✓“ sichtbar – dort ist das die Hauptaktion.
/** @param {CollectionEntry} e */
function entryActions(e) {
  const wish = e.collectionId === WISHLIST;
  /** @param {string} label @param {string} action @param {Record<string, string>} [extra] */
  const item = (label, action, extra = {}) => el('button', label, { type: 'button', role: 'menuitem', 'data-action': action, 'data-id': e.id, ...extra });
  const menu = el('div', null, { class: 'pop-menu', role: 'menu', hidden: '' });
  menu.append(item(_t('Bearbeiten'), 'edit'), ...(wish ? [] : [item(_t('Verschieben'), 'move')]), item(_t('Löschen'), 'delete', { class: 'danger' }));
  const more = el('div', null, { class: 'menu-wrap' });
  more.append(withIcon(el('button', null, {
    type: 'button', class: 'icon-button quiet', 'aria-label': _t('Aktionen für {0}', e.name), 'aria-haspopup': 'menu', 'aria-expanded': 'false',
  }), 'more'), menu);

  const actions = el('div', null, { class: 'card-actions' });
  actions.append(
    el('button', '−', { type: 'button', 'data-action': 'dec', 'data-id': e.id, 'aria-label': _t('Anzahl von {0} verringern', e.name) }),
    el('span', String(e.quantity), { class: e.id === bumpId ? 'qty bump' : 'qty', 'aria-label': _t('Anzahl') }),
    el('button', '+', { type: 'button', 'data-action': 'inc', 'data-id': e.id, 'aria-label': _t('Anzahl von {0} erhöhen', e.name) }),
    ...(wish ? [el('button', _t('Habe ich ✓'), { type: 'button', 'data-action': 'move', 'data-id': e.id })] : []),
    more,
  );
  return actions;
}

/** @param {Event} event */
function handleCollectionClick(event) {
  const button = targetClosest(event, 'button[data-action]');
  if (!button) return;
  const { action, id = '' } = button.dataset;
  if (action === 'more') {
    showMoreCollection();
    return;
  }
  if (action === 'group') {
    toggleGroup(button.dataset.key ?? '');
    return;
  }
  const collection = getCollection();
  const entry = collection.find((e) => e.id === id);
  if (!entry) return;

  switch (action) {
    case 'inc':
      entry.quantity = Math.min(999, entry.quantity + 1);
      bumpId = id;
      saveCollection(collection);
      break;
    case 'dec':
      if (entry.quantity > 1) {
        entry.quantity -= 1;
        bumpId = id;
        saveCollection(collection);
      } else if (window.confirm(_t('„{0}“ aus der Sammlung entfernen?', entry.name))) {
        saveCollection(collection.filter((e) => e.id !== id));
        setCollectionStatus(_t('„{0}“ entfernt.', entry.name));
        PhotoDB.remove(id);
      }
      break;
    case 'view': // Großansicht; die Pfeile blättern durch die Liste, wie sie gerade gefiltert ist
      CardViewer.open(entry, { list: collectionPage?.list });
      break;
    case 'edit':
      openCardDialog(entry, entry.id);
      break;
    case 'move':
      openMoveDialog(entry);
      break;
    case 'delete':
      if (window.confirm(_t('„{0}“ ({1}×) aus der Sammlung löschen?', entry.name, entry.quantity))) {
        saveCollection(collection.filter((e) => e.id !== id));
        setCollectionStatus(_t('„{0}“ gelöscht.', entry.name));
        PhotoDB.remove(id);
      }
      break;
  }
}

/** @type {string | null} */
let movingId = null;

/** @param {CollectionEntry} entry */
function openMoveDialog(entry) {
  movingId = entry.id;
  const fromWishlist = entry.collectionId === WISHLIST;
  els.moveTitle.textContent = fromWishlist ? _t('Karte bekommen – wohin?') : _t('Verschieben');
  els.moveCard.textContent = `${entry.name} · ${entry.quantity}× in „${collectionName(entry.collectionId)}“`;
  fillCollectionOptions(els.moveTarget, { exclude: entry.collectionId, includeWishlist: !fromWishlist, value: defaultTarget() });
  els.moveQty.max = String(entry.quantity);
  els.moveQty.value = String(entry.quantity);
  els.moveSell.hidden = fromWishlist;
  els.moveDialog.showModal();
}

/** @param {Event} event */
function handleMove(event) {
  event.preventDefault();
  const collection = getCollection();
  const entry = collection.find((e) => e.id === movingId);
  const target = els.moveTarget.value;
  const qty = clamp(Number.parseInt(els.moveQty.value, 10) || 1, 1, entry?.quantity ?? 1);
  if (!entry || !target) return;
  entry.quantity -= qty;
  mergeInto(collection, newEntry({ ...entry, id: newId(), quantity: qty, collectionId: target, added: new Date().toISOString() }));
  saveCollection(collection.filter((e) => e.quantity > 0));
  els.moveDialog.close();
  showToast(`${qty}× ${entry.name} → ${collectionName(target)}`);
}

let collDialogMode = 'new';

/** @param {string} mode  new oder rename */
function openCollDialog(mode) {
  collDialogMode = mode;
  els.collDialogTitle.textContent = mode === 'new' ? _t('Neue Sammlung') : _t('Sammlung umbenennen');
  els.collName.value = mode === 'new' ? '' : collectionName(session.activeCollection);
  els.collError.textContent = '';
  els.collDialog.showModal();
  els.collName.focus();
}

/** @param {Event} event */
function handleCollSubmit(event) {
  event.preventDefault();
  const name = els.collName.value.trim().slice(0, 40);
  const list = getCollections();
  if (!name) {
    els.collError.textContent = _t('Bitte einen Namen eingeben.');
    return;
  }
  const clash = list.find((c) => c.name.toLowerCase() === name.toLowerCase()
    && (collDialogMode === 'new' || c.id !== session.activeCollection)); // beim Umbenennen darf der eigene Name bleiben
  if (clash || [_t('Wunschliste'), 'wunschliste'].some((w) => w.toLowerCase() === name.toLowerCase())) {
    els.collError.textContent = _t('Diesen Namen gibt es schon.');
    return;
  }
  if (collDialogMode === 'new') {
    const id = newId();
    list.push({ id, name });
    session.activeCollection = id;
  } else {
    const current = list.find((c) => c.id === session.activeCollection);
    if (current) current.name = name;
  }
  saveCollections(list);
  save(CONFIG.storage.activeCollection, session.activeCollection);
  els.collDialog.close();
  renderCollection();
}

function deleteActiveCollection() {
  // Feste Sammlungen: erklären statt still nichts zu tun
  const why = {
    [ALL]: _t('„Alle Sammlungen“ ist nur eine Ansicht. Wähle oben die Sammlung, die du löschen willst.'),
    [WISHLIST]: _t('Die Wunschliste kann nicht gelöscht werden – du kannst aber einzelne Karten daraus entfernen.'),
    [MAIN_COLLECTION]: _t('„{0}“ ist deine Hauptsammlung und bleibt immer bestehen. Du kannst sie umbenennen; löschen lassen sich nur selbst angelegte Sammlungen.', collectionName(MAIN_COLLECTION)),
  }[session.activeCollection];
  if (why) {
    window.alert(why);
    return;
  }
  const name = collectionName(session.activeCollection);
  const count = getCollection().filter((e) => e.collectionId === session.activeCollection).length;
  const question = count
    ? _tn(count, 'Sammlung „{1}“ löschen? Ihr Eintrag wird nach „Meine Sammlung“ verschoben.', 'Sammlung „{1}“ löschen? Ihre {0} Einträge werden nach „Meine Sammlung“ verschoben.', name)
    : _t('Sammlung „{0}“ löschen?', name);
  if (!window.confirm(question)) return;
  takeSnapshot('vor Löschen einer Sammlung');
  const collection = getCollection();
  /** @type {CollectionEntry[]} */
  const moved = [];
  collection.forEach((e) => {
    if (e.collectionId === session.activeCollection) moved.push({ ...e, collectionId: MAIN_COLLECTION });
  });
  const rest = collection.filter((e) => e.collectionId !== session.activeCollection);
  moved.forEach((e) => mergeInto(rest, e));
  saveCollections(getCollections().filter((c) => c.id !== session.activeCollection));
  session.activeCollection = MAIN_COLLECTION;
  save(CONFIG.storage.activeCollection, session.activeCollection);
  saveCollection(rest);
  setCollectionStatus(_t('Sammlung „{0}“ gelöscht.', name));
}

export function initCollection() {
  // Wert und Sammlungsname nicht abschneiden: bei großer Schrift wird ihre Schrift etwas kleiner
  keepFitted(els.statValue, 0.5);
  keepFittedOrWide(els.collectionSelect, PICKER_FIT, pickerRow(), 'picker-wide');
  els.groupCollection.checked = Boolean(load(GROUP_KEY, false)); // vor dem ersten Zeichnen
  renderCollection();
  Events.on('collection:changed', renderCollection);
  Events.on('looks:changed', renderCollection); // Bildwahl oder neues eigenes Foto → Vorschaubilder
  els.collectionSearch.addEventListener('input', renderCollection);
  els.filterLanguage.addEventListener('change', renderCollection);
  els.sortCollection.addEventListener('change', renderCollection);
  els.groupCollection.addEventListener('change', () => {
    save(GROUP_KEY, els.groupCollection.checked);
    renderCollection();
  });
  els.collectionList.addEventListener('click', handleCollectionClick);
  els.collectionSelect.addEventListener('change', () => {
    session.activeCollection = els.collectionSelect.value;
    save(CONFIG.storage.activeCollection, session.activeCollection);
    renderCollection();
  });
  els.filterToggle.addEventListener('click', () => {
    els.filterBox.hidden = !els.filterBox.hidden;
    els.filterToggle.setAttribute('aria-expanded', String(!els.filterBox.hidden));
  });
  els.collNew.addEventListener('click', () => openCollDialog('new'));
  els.collRename.addEventListener('click', () => openCollDialog('rename'));
  els.collDelete.addEventListener('click', deleteActiveCollection);
  els.collForm.addEventListener('submit', handleCollSubmit);
  els.collCancel.addEventListener('click', () => els.collDialog.close());
  els.moveForm.addEventListener('submit', handleMove);
  els.moveSell.addEventListener('click', () => openSellDialog(movingId));
  els.moveCancel.addEventListener('click', () => els.moveDialog.close());
  els.filterMark.addEventListener('change', renderCollection);
  els.filterEdition.addEventListener('change', renderCollection);
  els.seriesTarget.addEventListener('change', () => save(CONFIG.storage.target, els.seriesTarget.value));
  // Änderungen aus einem anderen Tab übernehmen
  window.addEventListener('ygo-store', ({ detail }) => {
    if (detail.key === CONFIG.storage.collection) renderCollection();
  });
}

/** @param {{ name: string, id: number, code?: string, rarity?: string, archetype?: string, price?: number | null }[]} cards */
export function wishCards(cards) {
  const collection = getCollection();
  let added = 0;
  cards.forEach((c) => {
    const wished = collection.some((e) => e.collectionId === WISHLIST && sameCard(e, { name: c.name, cardId: c.id }));
    if (wished) return;
    mergeInto(collection, newEntry({
      id: newId(), name: c.name, cardId: c.id, code: c.code, rarity: c.rarity, archetype: c.archetype,
      quantity: 1, price: c.price, language: els.language.value, condition: 'NM', collectionId: WISHLIST,
    }));
    added++;
  });
  saveCollection(collection);
  showToast(added ? _tn(added, '★ {0} Karte auf die Wunschliste gesetzt', '★ {0} Karten auf die Wunschliste gesetzt') : _t('Steht schon auf der Wunschliste.'));
}
