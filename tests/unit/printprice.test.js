import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPrint, printPrice, printsOf } from '../../js/cardapi.js';
import { extractSetCode, rarityRank } from '../../js/cardtext.js';
import { priceText } from '../../js/core.js';

const code = (text) => extractSetCode(text);

// So liefert die Datenbank „Red Nova Dragon - Burning Soul“: vier Seltenheiten, keine Preise je Ausgabe
const redNova = {
  id: 65541655,
  name: 'Red Nova Dragon - Burning Soul',
  card_prices: [{ cardmarket_price: '0.02' }],
  card_sets: [
    { set_name: 'Magnificent Maestros', set_code: 'MAMS-EN008', set_rarity: 'Grand Master Rare', set_price: '0' },
    { set_name: 'Magnificent Maestros', set_code: 'MAMS-EN008', set_rarity: 'New', set_price: '0' },
    { set_name: 'Magnificent Maestros', set_code: 'MAMS-EN008', set_rarity: 'Starlight Rare', set_price: '0' },
    { set_name: 'Magnificent Maestros', set_code: 'MAMS-EN008', set_rarity: 'Ultra Rare', set_price: '0' },
  ],
};

// Karte mit Preisen je Ausgabe bei TCGplayer (US-Dollar)
const withPrints = {
  id: 1,
  name: 'Testdrache',
  card_prices: [{ cardmarket_price: '2.00' }],
  card_sets: [
    { set_name: 'Set A', set_code: 'AAA-EN001', set_rarity: 'Common', set_price: '1.00' },
    { set_name: 'Set B', set_code: 'BBB-EN010', set_rarity: 'Super Rare', set_price: '1.30' },
    { set_name: 'Set C', set_code: 'CCC-EN005', set_rarity: 'Secret Rare', set_price: '40.00' },
    { set_name: 'Set C', set_code: 'CCC-EN005', set_rarity: 'Quarter Century Secret Rare', set_price: '0' },
  ],
};

test('Seltenheiten werden grob nach Preisstufe geordnet', () => {
  assert.ok(rarityRank('Common') < rarityRank('Rare'));
  assert.ok(rarityRank('Rare') < rarityRank('Super Rare'));
  assert.ok(rarityRank('Ultra Rare') < rarityRank('Secret Rare'));
  assert.ok(rarityRank('Secret Rare') < rarityRank('Starlight Rare'));
  assert.equal(rarityRank('Grand Master Rare'), rarityRank('Quarter Century Secret Rare'));
  assert.equal(rarityRank('New'), null); // kein echter Seltenheitsname
});

test('gleiche Setnummer in mehreren Seltenheiten: die häufigste zuerst', () => {
  assert.deepEqual(printsOf(redNova, code('MAMS-DE008')).map((s) => s.set_rarity), ['Ultra Rare', 'Grand Master Rare', 'Starlight Rare', 'New']);
  assert.equal(findPrint(redNova, code('MAMS-EN008'))?.set_rarity, 'Ultra Rare');
  assert.deepEqual(printsOf(redNova, null), []);
});

test('ohne Preis je Ausgabe: günstigste Seltenheit genau, teurere nur „ab“', () => {
  assert.deepEqual(printPrice(redNova, code('MAMS-EN008'), 'Ultra Rare'), { price: 0.02, priceKind: '', base: 0.02 });
  assert.deepEqual(printPrice(redNova, code('MAMS-EN008'), 'Grand Master Rare'), { price: 0.02, priceKind: 'min', base: 0.02 });
  assert.equal(printPrice(redNova, code('MAMS-EN008'), '').priceKind, 'min'); // Seltenheit unbekannt
});

test('mit Preisen je Ausgabe wird hochgerechnet', () => {
  // Secret kostet bei TCGplayer 40× so viel wie die günstigste Ausgabe
  assert.deepEqual(printPrice(withPrints, code('CCC-EN005'), 'Secret Rare'), { price: 80, priceKind: 'estimate', base: 2 });
  // kleiner Unterschied (1,3×) gilt als gleicher Preis
  assert.deepEqual(printPrice(withPrints, code('BBB-EN010'), 'Super Rare'), { price: 2, priceKind: '', base: 2 });
  assert.equal(printPrice(withPrints, code('AAA-EN001'), 'Common').priceKind, '');
  // gleiche Nummer, aber für diese Seltenheit kein Preis
  assert.equal(printPrice(withPrints, code('CCC-EN005'), 'Quarter Century Secret Rare').priceKind, 'min');
});

test('nur eine Seltenheit: Kartenpreis passt immer', () => {
  const single = { ...withPrints, card_sets: [withPrints.card_sets[0]] };
  assert.deepEqual(printPrice(single, null, ''), { price: 2, priceKind: '', base: 2 });
});

test('ohne Karte oder Preis: nichts', () => {
  assert.deepEqual(printPrice(null, null, 'Ultra Rare'), { price: null, priceKind: '', base: null });
  assert.equal(printPrice({ ...redNova, card_prices: [] }, null, 'Ultra Rare').price, null);
});

test('Preistext zeigt, wie sicher der Preis ist', () => {
  assert.match(priceText(12, ''), /^12,00\s€$/);
  assert.match(priceText(80, 'estimate'), /^≈ 80,00\s€$/);
  assert.match(priceText(0.02, 'min'), /^ab 0,02\s€$/);
});

// Fälle aus dem Audit (Dezember 2026): jeder lieferte vorher einen falschen Preis
const sets = (...list) => list.map(([set_code, set_rarity, set_price]) => ({ set_name: set_code.slice(0, 3), set_code, set_rarity, set_price }));

test('ohne Setnummer: nicht das teuerste Set derselben Seltenheit nehmen', () => {
  const card = { card_prices: [{ cardmarket_price: '0.50' }],
    card_sets: sets(['AAA-EN001', 'Common', '0.20'], ['BBB-EN010', 'Secret Rare', '2.00'], ['LOB-EN005', 'Secret Rare', '200.00']) };
  // vorher 500 € („≈“); jetzt die günstigste Secret-Ausgabe, und nur als Untergrenze, weil das Set unklar ist
  assert.deepEqual(printPrice(card, null, 'Secret Rare'), { price: 4, priceKind: 'min', base: 0.5 });
  // mit Setnummer bleibt es die Schätzung für genau dieses Set
  assert.deepEqual(printPrice(card, code('LOB-DE005'), 'Secret Rare'), { price: 400, priceKind: 'estimate', base: 0.5 });
});

test('Ausreißer bei der günstigsten Ausgabe vervielfacht den Preis nicht beliebig', () => {
  const card = { card_prices: [{ cardmarket_price: '0.10' }],
    card_sets: sets(['CCC-EN001', 'Common', '0.01'], ['DDD-EN002', 'Ultra Rare', '5.00']) };
  // vorher 50 € (0,10 € × 500); die Umrechnung ist jetzt auf das Doppelte begrenzt
  assert.deepEqual(printPrice(card, code('DDD-DE002'), 'Ultra Rare'), { price: 10, priceKind: 'estimate', base: 0.1 });
});

test('gleich eingestufte Seltenheiten (Super und Gold) werden trotzdem unterschieden', () => {
  const card = { card_prices: [{ cardmarket_price: '1.00' }],
    card_sets: sets(['EEE-EN001', 'Super Rare', '1.00'], ['FFF-EN001', 'Premium Gold Rare', '30.00']) };
  assert.deepEqual(printPrice(card, code('FFF-DE001'), 'Premium Gold Rare'), { price: 30, priceKind: 'estimate', base: 1 });
  // ohne Preise je Ausgabe: zwei Seltenheiten auf der untersten Stufe → keine davon ist sicher die günstige
  const unpriced = { ...card, card_sets: card.card_sets.map((s) => ({ ...s, set_price: '0' })) };
  assert.equal(printPrice(unpriced, code('EEE-DE001'), 'Super Rare').priceKind, 'min');
});

test('unbekannte Seltenheit wird nicht übergangen', () => {
  const card = { card_prices: [{ cardmarket_price: '1.00' }],
    card_sets: sets(['GGG-EN001', 'Common', '1.00'], ['HHH-EN001', 'Holographic Rare', '80.00']) };
  assert.deepEqual(printPrice(card, code('HHH-DE001'), 'Holographic Rare'), { price: 80, priceKind: 'estimate', base: 1 });
});

test('„Super Short Print“ ist keine Super Rare', () => {
  assert.equal(rarityRank('Super Short Print'), 0);
  assert.equal(rarityRank('Short Print'), 0);
  assert.equal(rarityRank('Super Rare'), 2);
});
