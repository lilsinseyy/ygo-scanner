// Sammlung teilen, exportieren, importieren und Preise aktualisieren

import { _t, _tn } from './i18n.js';
import {
  API_LANG, CONDITIONS, editionNote, EDITIONS, els, LANG_NAMES, localDay, session, sleep,
} from './core.js';
import { collectionName, entryValue, getCollection, MARKS, saveCollection, WISHLIST } from './collection.js';
import { backupNow, importBackup } from './backup.js';
import { recordPrices } from './values.js';
import { filteredCollection } from './collection-list.js';
import { fetchCards, pickCard, printPrice } from './cardapi.js';
import { extractSetCode } from './cardtext.js';
import { downloadFile, shareText } from './files.js';

export async function updateAllPrices() {
  const collection = getCollection();
  // Gegradete Karten und versiegelte Produkte haben eigene Preise – nicht mit dem Kartenpreis überschreiben
  const targets = collection.filter((e) => !e.priceManual && !e.gradeCompany && e.kind !== 'sealed');
  if (!targets.length) {
    els.collectionStatus.textContent = _t('Alle Preise sind manuell gesetzt – nichts zu aktualisieren.');
    return;
  }
  if (!navigator.onLine) {
    els.collectionStatus.textContent = _t('Keine Internetverbindung.');
    return;
  }

  // Jede Karte nur einmal abfragen, auch wenn sie mehrfach in der Sammlung ist
  /** @type {Map<string, CollectionEntry[]>} */
  const groups = new Map();
  targets.forEach((e) => {
    const key = `${e.name.toLowerCase()}|${e.language}`;
    const group = groups.get(key) ?? [];
    group.push(e);
    groups.set(key, group);
  });

  els.updatePrices.disabled = true;
  let done = 0;
  let updated = 0;
  let failed = 0;
  const now = new Date().toISOString();

  for (const entries of groups.values()) {
    done++;
    els.collectionStatus.textContent = _t('Aktualisiere Preise… {0}/{1}', done, groups.size);
    try {
      const { name, language } = entries[0];
      let cards = await fetchCards(name, language);
      if (!cards.length && API_LANG[language]) cards = await fetchCards(name, 'EN');
      const card = cards.length ? pickCard(cards, name) : null;
      let base = null;
      for (const e of entries) {
        // jede Ausgabe einzeln: dieselbe Karte kann als Common und als Starlight in der Sammlung sein
        const found = printPrice(card, extractSetCode(e.code), e.rarity);
        if (found.price == null) { failed++; continue; }
        Object.assign(e, { price: found.price, priceKind: found.priceKind, priceUpdated: now });
        base = found.base;
        updated++;
      }
      if (base) recordPrices([{ card: entries[0], price: base }]); // Verlauf gilt für die Karte, nicht die Ausgabe
    } catch {
      failed += entries.length;
    }
    await sleep(120); // API schonen (Limit: 20 Anfragen/Sekunde)
  }

  saveCollection(collection);
  els.updatePrices.disabled = false;
  els.collectionStatus.textContent = _tn(updated, '{0} Preis aktualisiert', '{0} Preise aktualisiert') +
    (failed ? _t(', {0} nicht gefunden', failed) : '') +
    _t('. Manuelle Preise wurden nicht verändert.');
}

function exportCsv() {
  const collection = getCollection();
  if (!collection.length) return;

  /** @param {unknown} value */
  const esc = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@]/.test(text)) text = `'${text}`; // schützt vor Formel-Ausführung in Excel
    return `"${text.replace(/"/g, '""')}"`;
  };
  /** @param {number | null} value */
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
  els.collectionStatus.textContent = _t('CSV exportiert.');
}

function exportBackup() {
  backupNow();
}

async function shareList() {
  const list = filteredCollection();
  if (!list.length) return;
  const mark = els.filterMark.value;
  const title = session.activeCollection === WISHLIST
    ? _t('Suche (Wunschliste)')
    : MARKS[mark] ? `${MARKS[mark]} (${collectionName(session.activeCollection)})` : collectionName(session.activeCollection);
  const lines = [...list].sort((a, b) => a.name.localeCompare(b.name, 'de')).map((e) => {
    const details = [e.code, LANG_NAMES[e.language], CONDITIONS[e.condition], editionNote(e.edition)].filter(Boolean).join(', ');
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
