// Sammlung teilen, exportieren, importieren und Preise aktualisieren

import { _t, _tn } from './i18n.js';
import {
  API_LANG, CONDITIONS, CONFIG, EDITIONS, el, els, IS_NATIVE, LANG_NAMES, localDay, pl, session,
  sleep, toPrice,
} from './core.js';
import { nativePlugin } from './recognition.js';
import { fetchCards, pickCard } from './price.js';
import { getHistory, renderHistory } from './history.js';
import {
  ALL, collectionName, entryValue, getCollection, getCollections, MARKS, sanitizeEntry,
  saveCollection, saveCollections, WISHLIST,
} from './collection.js';
import { showToast } from './ui.js';
import { getDecks, sanitizeDeck, saveDecks } from './decks.js';
import { backupNow, takeSnapshot } from './backup.js';
import { isPhoto, PhotoDB } from './photos.js';
import { recordPrices } from './values.js';
import { getProfile, PROFILE_KEY } from './rewards.js';
import { getSales, SALES_KEY } from './market.js';
import { getOpenings, OPENINGS_KEY } from './boosters.js';
import { filteredCollection, setCollectionStatus } from './collection-list.js';
import { save } from './store.js';

// Text teilen (Android-Teilen-Menü / Browser) oder notfalls in die Zwischenablage
export async function shareText(title, text) {
  try {
    if (IS_NATIVE && nativePlugin('Share')?.share) {
      await nativePlugin('Share').share({ title, text, dialogTitle: _t('Liste teilen') });
    } else if (navigator.share) {
      await navigator.share({ title, text });
    } else {
      await navigator.clipboard.writeText(text);
      showToast(_t('Liste in die Zwischenablage kopiert.'));
    }
  } catch (err) {
    if (err?.name !== 'AbortError' && !/cancel/i.test(err?.message ?? '')) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(_t('Liste in die Zwischenablage kopiert.'));
      } catch {
        setCollectionStatus(_t('Teilen nicht möglich.'));
      }
    }
  }
}

export async function updateAllPrices() {
  const collection = getCollection();
  // Gegradete Karten und versiegelte Produkte haben eigene Preise – nicht mit dem Kartenpreis überschreiben
  const targets = collection.filter((e) => !e.priceManual && !e.gradeCompany && e.kind !== 'sealed');
  if (!targets.length) {
    setCollectionStatus(_t('Alle Preise sind manuell gesetzt – nichts zu aktualisieren.'));
    return;
  }
  if (!navigator.onLine) {
    setCollectionStatus(_t('Keine Internetverbindung.'));
    return;
  }

  // Jede Karte nur einmal abfragen, auch wenn sie mehrfach in der Sammlung ist
  const groups = new Map();
  targets.forEach((e) => {
    const key = `${e.name.toLowerCase()}|${e.language}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });

  els.updatePrices.disabled = true;
  let done = 0;
  let updated = 0;
  let failed = 0;
  const now = new Date().toISOString();

  for (const entries of groups.values()) {
    done++;
    setCollectionStatus(_t('Aktualisiere Preise… {0}/{1}', done, groups.size));
    try {
      const { name, language } = entries[0];
      let cards = await fetchCards(name, language);
      if (!cards.length && API_LANG[language]) cards = await fetchCards(name, 'EN');
      const card = cards.length ? pickCard(cards, name) : null;
      const price = toPrice(card?.card_prices?.[0]?.cardmarket_price);
      if (price != null && price > 0) {
        entries.forEach((e) => { e.price = price; e.priceUpdated = now; });
        recordPrices(entries.map((e) => ({ card: e, price })));
        updated += entries.length;
      } else {
        failed += entries.length;
      }
    } catch {
      failed += entries.length;
    }
    await sleep(120); // API schonen (Limit: 20 Anfragen/Sekunde)
  }

  saveCollection(collection);
  els.updatePrices.disabled = false;
  setCollectionStatus(
    _tn(updated, '{0} Preis aktualisiert', '{0} Preise aktualisiert') +
    (failed ? _t(', {0} nicht gefunden', failed) : '') +
    _t('. Manuelle Preise wurden nicht verändert.'),
  );
}

// In der Android-App gibt es keine Browser-Downloads → Datei speichern und Teilen-Menü öffnen
async function shareFileNative(filename, content) {
  const { Filesystem, Share } = window.Capacitor.Plugins;
  const file = await Filesystem.writeFile({ path: filename, data: content, directory: 'CACHE', encoding: 'utf8' });
  await Share.share({ title: filename, files: [file.uri], dialogTitle: _t('Datei speichern oder teilen') });
}

export function downloadFile(filename, content, type) {
  if (IS_NATIVE) {
    shareFileNative(filename, content).catch((err) => {
      if (!/cancel/i.test(err?.message ?? '')) setCollectionStatus(_t('Export fehlgeschlagen: {0}', err.message));
    });
    return;
  }
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = el('a', null, { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  const collection = getCollection();
  if (!collection.length) return;

  const esc = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@]/.test(text)) text = `'${text}`; // schützt vor Formel-Ausführung in Excel
    return `"${text.replace(/"/g, '""')}"`;
  };
  const num = (value) => (value == null ? '' : value.toFixed(2).replace('.', ','));

  const header = [_t('Sammlung'), _t('Markierung'), _t('Name'), _t('Set-Code'), _t('Seltenheit'), _t('Sprache'), _t('Zustand'), _t('Auflage'), _t('Anzahl'), _t('Preis/Stück (€)'), _t('Gesamt (€)'), _t('Preis manuell'), _t('Preis vom'), _t('Echtheits-Check'), _t('Notiz'), _t('Hinzugefügt'), _t('Einkaufspreis/Stück (€)'), _t('Gekauft am'), _t('Lagerort')];
  const rows = collection.map((e) => [
    esc(collectionName(e.collectionId)), esc(MARKS[e.mark] ?? ''),
    esc(e.name), esc(e.code), esc(e.rarity), esc(LANG_NAMES[e.language]), esc(CONDITIONS[e.condition]),
    esc(EDITIONS[e.edition]), e.quantity, num(e.price), num(e.price == null ? null : entryValue(e)),
    e.priceManual ? _t('Ja') : _t('Nein'), e.priceUpdated ? e.priceUpdated.slice(0, 10) : '',
    esc(e.auth ? `${e.auth.verdict}${e.auth.score != null ? ` (${e.auth.score} %)` : ''}` : ''), esc(e.note), e.added.slice(0, 10),
    num(e.purchase), e.purchased ?? '', esc(e.location),
  ].join(';'));

  // BOM + Semikolon, damit Excel (deutsch) Umlaute und Spalten richtig erkennt
  downloadFile(`ygo-sammlung-${localDay()}.csv`, `﻿${[header.join(';'), ...rows].join('\r\n')}`, 'text/csv;charset=utf-8');
  setCollectionStatus(_t('CSV exportiert.'));
}

function exportBackup() {
  backupNow();
}

export async function importBackup(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  try {
    if (file.size > 80 * 1024 * 1024) throw new Error(_t('Datei ist zu groß.'));
    importBackupData(JSON.parse(await file.text()));
  } catch (err) {
    setCollectionStatus(_t('Import fehlgeschlagen: {0}', err instanceof SyntaxError ? _t('Datei ist kein gültiges JSON.') : err.message));
  }
}

// Backup-Inhalt übernehmen (aus Datei, Android-Sicherung oder Google Drive); wirft bei ungültigen Daten
// Listen mit ID zusammenführen: Vorhandenes bleibt, nur neue IDs kommen dazu
function mergeById(current, incoming) {
  const known = new Map(current.map((x) => [x.id, x]));
  incoming.forEach((x) => { if (x && typeof x.id === 'string' && !known.has(x.id)) known.set(x.id, x); });
  return [...known.values()];
}

// Nebendaten aus dem Backup: Spielstand, Verkäufe, Öffnungen, Fotos, Sammlungsnamen, Historie
function importBackupExtras(data, entries) {
  // Spielstand (Rang, Siege) übernehmen, wenn er weiter ist als der aktuelle
  if (data?.game && typeof data.game === 'object') {
    const incomingXp = Number.isInteger(data.game.xp) ? data.game.xp : 0;
    if (incomingXp > getProfile().xp) save(PROFILE_KEY, data.game);
  }
  if (Array.isArray(data?.sales)) save(SALES_KEY, mergeById(getSales(), data.sales));
  if (Array.isArray(data?.openings)) save(OPENINGS_KEY, mergeById(getOpenings(), data.openings));
  if (data?.photos && typeof data.photos === 'object') {
    entries.forEach((e) => { if (isPhoto(data.photos[e.id])) PhotoDB.set(e.id, data.photos[e.id]); });
  }
  // Sammlungs-Namen übernehmen (bestehende bleiben)
  if (Array.isArray(data?.collections)) {
    const known = getCollections();
    data.collections
      .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && ![WISHLIST, ALL].includes(c.id))
      .forEach((c) => {
        if (!known.some((k) => k.id === c.id)) known.push({ id: c.id.slice(0, 64), name: c.name.trim().slice(0, 40) || _t('Sammlung') });
      });
    saveCollections(known);
  }
  if (Array.isArray(data?.history) && !getHistory().length) {
    save(CONFIG.storage.history, data.history
      .filter((h) => h && typeof h.date === 'string' && !Number.isNaN(Date.parse(h.date)))
      .slice(0, CONFIG.maxHistory));
    renderHistory();
  }
}

// Gleiche ID → überschreiben, neue ID → hinzufügen (mehrfacher Import erzeugt keine Duplikate)
function upsertById(current, incoming) {
  const byId = new Map(current.map((x) => [x.id, x]));
  let added = 0;
  incoming.forEach((x) => {
    if (!byId.has(x.id)) added++;
    byId.set(x.id, x);
  });
  return { list: [...byId.values()], added, replaced: incoming.length - added };
}

export function importBackupData(data) {
  const incoming = Array.isArray(data) ? data : data?.collection;
  const incomingDecks = Array.isArray(data?.decks) ? data.decks.map(sanitizeDeck).filter(Boolean) : [];
  if (!Array.isArray(incoming) && !incomingDecks.length) throw new Error(_t('Keine gültige Backup-Datei.'));
  const entries = (incoming ?? []).map(sanitizeEntry).filter(Boolean);
  if (!entries.length && !incomingDecks.length) throw new Error(_t('Backup enthält keine Karten und keine Decks.'));
  takeSnapshot('vor Import'); // falls der Import etwas durcheinanderbringt

  const cards = upsertById(getCollection(), entries);
  importBackupExtras(data, entries);
  const decks = upsertById(getDecks(), incomingDecks);
  if (incomingDecks.length) saveDecks(decks.list);
  saveCollection(cards.list);

  const message = _t('Backup geladen: {0} neu, {1} aktualisiert', pl(cards.added, 'Karte', 'Karten'), cards.replaced)
    + (incomingDecks.length ? `, ${pl(incomingDecks.length, 'Deck', 'Decks')} (${decks.added} neu)` : '') + '.';
  setCollectionStatus(message);
  showToast(message);
  return message;
}

async function shareList() {
  const list = filteredCollection();
  if (!list.length) return;
  const mark = els.filterMark.value;
  const title = session.activeCollection === WISHLIST
    ? _t('Suche (Wunschliste)')
    : MARKS[mark] ? `${MARKS[mark]} (${collectionName(session.activeCollection)})` : collectionName(session.activeCollection);
  const lines = [...list].sort((a, b) => a.name.localeCompare(b.name, 'de')).map((e) => {
    const details = [e.code, LANG_NAMES[e.language], CONDITIONS[e.condition], EDITIONS[e.edition]].filter(Boolean).join(', ');
    return `${e.quantity}× ${e.name}${details ? ` (${details})` : ''}`;
  });
  const text = [`${title}:`, ...lines, '', _t('– erstellt mit YGO Scanner')].join('\n');
  await shareText(title, text);
}

export function initCollectionIO() {
  els.shareList.addEventListener('click', shareList);
  els.updatePrices.addEventListener('click', updateAllPrices);
  els.exportCsv.addEventListener('click', exportCsv);
  els.exportBackup.addEventListener('click', exportBackup);
  els.importBackup.addEventListener('change', importBackup);
}
