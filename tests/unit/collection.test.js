import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './setup.js';
import {
  cardKeys, getCollection, mergeInto, mergeKey, ownedSummary, removeFromWishlist, sameCard, sanitizeEntry, sanitizeGrading,
  saveCollection, WISHLIST,
} from '../../js/collection.js';
import { CONFIG } from '../../js/core.js';
import { save } from '../../js/store.js';

test('Eintrag ohne Namen wird verworfen', () => {
  assert.equal(sanitizeEntry({ quantity: 2 }), null);
  assert.equal(sanitizeEntry(null), null);
  assert.equal(sanitizeEntry('Text'), null);
});

test('Standardwerte für fehlende Felder', () => {
  const e = sanitizeEntry({ name: 'Kuriboh' });
  assert.equal(e.quantity, 1);
  assert.equal(e.language, 'EN');
  assert.equal(e.condition, 'NM');
  assert.equal(e.edition, 'unlimited');
  assert.equal(e.collectionId, 'main');
  assert.equal(e.kind, 'card');
  assert.equal(e.price, null);
  assert.ok(e.id && e.added);
});

test('unsinnige Werte werden begrenzt oder ersetzt', () => {
  const e = sanitizeEntry({ name: ' x'.repeat(100), quantity: 50000, price: '-3', language: 'XX', condition: 'kaputt', code: 'lob-de005 ' });
  assert.equal(e.name.length, 120);
  assert.equal(e.quantity, 999);
  assert.equal(e.price, null);
  assert.equal(e.language, 'EN');
  assert.equal(e.condition, 'NM');
  assert.equal(e.code, 'LOB-DE005');
});

test('Preise mit Komma, gerundet auf Cent', () => {
  assert.equal(sanitizeEntry({ name: 'a', price: '12,345' }).price, 12.35);
});

test('alte Einträge: „1. Auflage ja/nein“ wird zur Auflage', () => {
  assert.equal(sanitizeEntry({ name: 'a', firstEdition: true }).edition, 'first');
});

test('Grading nur für bekannte Firmen, Note als Zahl', () => {
  const ok = sanitizeEntry({ name: 'a', gradeCompany: 'PSA', grade: '9,5', cert: '12-34 ab!' });
  assert.equal(ok.grade, '9.5');
  assert.equal(ok.cert, '12-34ab');
  const bad = sanitizeEntry({ name: 'a', gradeCompany: 'Fantasie', grade: '10' });
  assert.equal(bad.gradeCompany, '');
  assert.equal(bad.grade, '');
});

test('Zentrierungsergebnis wird geprüft', () => {
  assert.equal(sanitizeGrading({ lr: 55 }), null); // ohne Höchstnote ungültig
  assert.deepEqual(sanitizeGrading({ lr: 55.4, tb: 120, ceiling: 9 }), { lr: 55, tb: null, backLr: null, backTb: null, ceiling: 9, date: null });
});

test('gleiche Karte → Anzahl erhöhen, Einkaufspreis gewichtet mitteln', () => {
  const list = [sanitizeEntry({ name: 'Raigeki', code: 'LOB-DE053', quantity: 1, purchase: 2 })];
  mergeInto(list, sanitizeEntry({ name: 'Raigeki', code: 'LOB-DE053', quantity: 3, purchase: 4 }));
  assert.equal(list.length, 1);
  assert.equal(list[0].quantity, 4);
  assert.equal(list[0].purchase, 3.5);
});

test('andere Sprache oder anderer Zustand → eigener Eintrag', () => {
  const a = sanitizeEntry({ name: 'Raigeki', code: 'LOB-DE053', language: 'DE' });
  const b = sanitizeEntry({ name: 'Raigeki', code: 'LOB-DE053', language: 'EN' });
  assert.notEqual(mergeKey(a), mergeKey(b));
  const list = [a];
  mergeInto(list, b);
  assert.equal(list.length, 2);
  assert.equal(list[0], b); // neue Einträge stehen oben
});

test('andere Seltenheit oder anderes Artwork → eigener Eintrag', () => {
  const entry = (fields) => sanitizeEntry({ name: 'Dark Magician', code: 'RA01-DE001', cardId: 46986414, ...fields });
  assert.notEqual(mergeKey(entry({ rarity: 'Super Rare' })), mergeKey(entry({ rarity: 'Secret Rare' })));
  assert.equal(mergeKey(entry({ rarity: 'Super Rare' })), mergeKey(entry({ rarity: 'super rare' })));
  assert.notEqual(mergeKey(entry({})), mergeKey(entry({ imageId: 46986415 })));
});

test('Artwork: Standard (= Karten-ID) und ungültige Werte werden zu null', () => {
  const imageId = (fields) => sanitizeEntry({ name: 'Dark Magician', cardId: 46986414, ...fields }).imageId;
  assert.equal(imageId({ imageId: 46986415 }), 46986415);
  assert.equal(imageId({ imageId: 46986414 }), null); // Standard-Artwork
  assert.equal(imageId({ imageId: '46986415' }), null);
  assert.equal(imageId({}), null);
});

test('gleiche Karte erkennen: per Datenbank-ID, sonst am Namen', () => {
  assert.ok(sameCard({ cardId: 1, name: 'A' }, { cardId: 1, name: 'B' }));
  assert.ok(!sameCard({ cardId: 1, name: 'A' }, { cardId: 2, name: 'A' }));
  assert.ok(sameCard({ cardId: null, name: 'Blauäugiger w. Drache' }, { cardId: 5, name: 'blauaugiger W Drache' }));
});

test('Karte bekommen → verschwindet in dieser Anzahl von der Wunschliste', () => {
  const list = [
    sanitizeEntry({ name: 'Kuriboh', cardId: 7, quantity: 3, collectionId: WISHLIST }),
    sanitizeEntry({ name: 'Kuriboh', cardId: 7, quantity: 1 }),
  ];
  const r = removeFromWishlist(list, { cardId: 7, name: 'Kuriboh' }, 2);
  assert.equal(r.removed, 2);
  assert.equal(r.list.find((e) => e.collectionId === WISHLIST).quantity, 1);
  const all = removeFromWishlist(r.list, { cardId: 7, name: 'Kuriboh' }, 5);
  assert.equal(all.removed, 1);
  assert.equal(all.list.filter((e) => e.collectionId === WISHLIST).length, 0);
});

test('Einträge ohne Datum behalten im selben Einlesen ihre Reihenfolge (gleiche Zeit)', async () => {
  // Uhr, die bei jedem Ablesen eine Millisekunde weiterspringt – wie beim Einlesen über eine Millisekundengrenze
  const RealDate = globalThis.Date;
  let tick = 0;
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [RealDate.UTC(2026, 0, 1) + tick++])); }
  };
  try {
    const first = [{ name: 'a' }, { name: 'b' }, { name: 'c' }].map(sanitizeEntry);
    assert.equal(new Set(first.map((e) => e.added)).size, 1);
    await Promise.resolve(); // nächstes Einlesen bekommt eine neue Zeit
    assert.notEqual(sanitizeEntry({ name: 'd' }).added, first[0].added);
    assert.equal(sanitizeEntry({ name: 'e', added: '2020-01-01T00:00:00.000Z' }).added, '2020-01-01T00:00:00.000Z');
  } finally {
    globalThis.Date = RealDate;
  }
});

/** @param {Record<string, any>} fields */
const eintrag = (fields) => sanitizeEntry({ quantity: 1, ...fields });

test('Gesamtzahl: gleiche Karte in mehreren Sprachen zählt zusammen (über die Karten-ID)', () => {
  const sammlung = [
    eintrag({ name: 'Wiedergeburt', cardId: 83764718, language: 'DE' }),
    eintrag({ name: 'Monster Reborn', cardId: 83764718, language: 'EN', quantity: 2 }),
    eintrag({ name: 'Monster Reborn', cardId: 83764718, language: 'EN', condition: 'LP', collectionId: 'ordner' }),
    eintrag({ name: 'Spiegelkraft', cardId: 44095762, language: 'DE' }),             // andere Karte
    eintrag({ name: 'Monster Reborn', cardId: 83764718, language: 'FR', collectionId: WISHLIST }), // nur gewünscht
  ];
  const r = ownedSummary({ cardId: 83764718, name: 'Monster Reborn' }, sammlung);
  assert.equal(r.total, 4);
  assert.deepEqual(r.byLanguage, [['EN', 3], ['DE', 1]]);
  // Gegenprobe: die andere Karte zählt nur sich selbst, eine unbekannte gar nicht
  assert.deepEqual(ownedSummary({ cardId: 44095762, name: 'Mirror Force' }, sammlung), { total: 1, byLanguage: [['DE', 1]] });
  assert.deepEqual(ownedSummary({ cardId: 1, name: 'Kuriboh' }, sammlung), { total: 0, byLanguage: [] });
});

test('Gesamtzahl: Einträge ohne ID zählen über den Namen mit', () => {
  const sammlung = [
    eintrag({ name: 'Monster Reborn', cardId: 83764718, language: 'EN' }),
    eintrag({ name: 'monster reborn', language: 'DE' }),          // von Hand, ohne ID – gleicher Name
    eintrag({ name: 'Wiedergeburt', language: 'DE' }),            // ohne ID, anderer Name: nicht erkennbar
  ];
  assert.equal(ownedSummary({ cardId: 83764718, name: 'Monster Reborn' }, sammlung).total, 2);
  assert.equal(ownedSummary({ cardId: null, name: 'Monster Reborn' }, sammlung).total, 2);
  // nur von Hand eingetragen (keine ID in der Sammlung), der Scan liefert die Karte mit ID
  const vonHand = [eintrag({ name: 'Monster Reborn', language: 'DE' }), eintrag({ name: 'Kuriboh', language: 'DE' })];
  assert.deepEqual(ownedSummary({ cardId: 83764718, name: 'Monster Reborn' }, vonHand), { total: 1, byLanguage: [['DE', 1]] });
  // Gegenprobe: ein Name, der zu zwei verschiedenen IDs gehört, wird nicht geraten
  const zweideutig = [
    eintrag({ name: 'Doppelt', cardId: 1 }), eintrag({ name: 'Doppelt', cardId: 2 }), eintrag({ name: 'Doppelt' }),
  ];
  const keyOf = cardKeys(zweideutig);
  assert.deepEqual(zweideutig.map(keyOf), ['id:1', 'id:2', 'name:doppelt']);
});

test('Kartenschlüssel: versiegelte Produkte bleiben einzeln', () => {
  const a = eintrag({ name: 'Booster', kind: 'sealed', product: 'booster' });
  const b = eintrag({ name: 'Booster', kind: 'sealed', product: 'booster' });
  const keyOf = cardKeys([a, b]);
  assert.notEqual(keyOf(a), keyOf(b));
  // Gegenprobe: zwei Karten ohne ID mit gleichem Namen gehören zusammen
  const c = eintrag({ name: 'Kuriboh', language: 'DE' });
  const d = eintrag({ name: 'Kuriboh', language: 'EN' });
  assert.equal(cardKeys([c, d])(c), cardKeys([c, d])(d));
});

test('Sammlung wird nur neu eingelesen, wenn sich der gespeicherte Stand ändert', () => {
  resetStorage();
  saveCollection([sanitizeEntry({ id: 'a', name: 'Kuriboh', added: '2026-01-01T00:00:00.000Z' })]);
  const realParse = JSON.parse;
  let parses = 0;
  JSON.parse = (...args) => { parses++; return realParse(...args); };
  try {
    getCollection(); getCollection(); getCollection();
    assert.equal(parses, 1, 'dreimal lesen, einmal entpacken');
    saveCollection([...getCollection(), sanitizeEntry({ id: 'b', name: 'Raigeki', added: '2026-01-02T00:00:00.000Z' })]);
    assert.deepEqual(getCollection().map((e) => e.id), ['a', 'b']);
    assert.equal(parses, 2, 'nach dem Speichern genau einmal neu');
    save(CONFIG.storage.collection, [{ id: 'c', name: 'Pot of Greed', added: '2026-01-03T00:00:00.000Z' }]); // z. B. anderer Tab
    assert.deepEqual(getCollection().map((e) => e.id), ['c']);
  } finally {
    JSON.parse = realParse;
  }
});

test('Gelesene Einträge sind Kopien: Ändern ohne Speichern lässt den Stand unberührt', () => {
  resetStorage();
  saveCollection([sanitizeEntry({ id: 'a', name: 'Kuriboh', quantity: 2, added: '2026-01-01T00:00:00.000Z',
    auth: { verdict: 'echt', level: 'good', score: 90 }, grading: { ceiling: 9, lr: 55 } })]);
  const first = getCollection();
  first[0].quantity = 99;
  first[0].auth.score = 1;
  first[0].grading.ceiling = 1;
  first.push(sanitizeEntry({ id: 'x', name: 'Fremd' }));
  const again = getCollection();
  assert.equal(again.length, 1);
  assert.equal(again[0].quantity, 2);
  assert.equal(again[0].auth.score, 90);
  assert.equal(again[0].grading.ceiling, 9);
});
