import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanName, detectEdition, extractPartialCode, extractPasscodes, extractSetCode, guessName,
  normalizeName, plausibleName, sameSetNum, uniqueSetCodes,
} from '../../js/cardtext.js';

test('Set-Code im Normalfall', () => {
  assert.deepEqual(extractSetCode('LOB-DE005'), { full: 'LOB-DE005', set: 'LOB', lang: 'DE', num: '005', alt: null });
  assert.equal(extractSetCode('mams-en122')?.full, 'MAMS-EN122');
  assert.equal(extractSetCode('LOB-005')?.full, 'LOB-005');
});

test('Set-Code trotz verschluckter oder falscher Striche', () => {
  assert.equal(extractSetCode('MAMSEN122')?.full, 'MAMS-EN122');
  assert.equal(extractSetCode('LOB – DE005')?.full, 'LOB-DE005');
  assert.equal(extractSetCode('LOB_DE005')?.full, 'LOB-DE005');
});

test('typische Lesefehler im Zahlenteil werden korrigiert', () => {
  assert.equal(extractSetCode('LOB-DE0O5')?.num, '005');
  assert.equal(extractSetCode('LOB-DE1I2')?.num, '112');
});

test('Speed Duel: Buchstabe vor der Nummer', () => {
  assert.equal(extractSetCode('SGX1-DEA01')?.num, 'A01');
  // S/B/G vorn: eher Speed-Duel-Buchstabe, die Ziffernfassung bleibt als Alternative
  const code = extractSetCode('SS01-DEB12');
  assert.equal(code.num, 'B12');
  assert.equal(code.alt, '812');
  assert.ok(sameSetNum(code, { set: 'SS01', num: '812' }));
  assert.ok(!sameSetNum(code, { set: 'SS02', num: 'B12' }));
});

test('kein Set-Code im Text', () => {
  assert.equal(extractSetCode('Dunkler Magier'), null);
  assert.equal(extractSetCode(''), null);
});

test('Kartennummern: acht Zeichen, Lesefehler korrigiert, ohne Doppelte', () => {
  assert.deepEqual(extractPasscodes('46986414 und nochmal 46986414'), ['46986414']);
  assert.deepEqual(extractPasscodes('4698641A'), []);
  assert.deepEqual(extractPasscodes('469864I4'), ['46986414']);
  assert.deepEqual(extractPasscodes('123'), []);
});

test('Teil-Code ohne Set', () => {
  assert.deepEqual(extractPartialCode('…EN12Z'), { lang: 'EN', num: '122' });
  assert.equal(extractPartialCode('ohne Code'), null);
});

test('Namen bereinigen und erkennen', () => {
  assert.equal(cleanName('  Dunkler   Magier®  '), 'Dunkler Magier');
  assert.equal(guessName('12\n@@\nBlauäugiger w. Drache\nNormal'), 'Blauäugiger w. Drache');
  assert.ok(plausibleName('Topf der Gier'));
  assert.ok(!plausibleName('1234 56'));
  assert.ok(!plausibleName('ab'));
});

test('Auflage aus dem Kartentext', () => {
  assert.equal(detectEdition('LOB-DE005 1. Auflage'), 'first');
  assert.equal(detectEdition('1st Edition'), 'first');
  assert.equal(detectEdition('Limited Edition'), 'limited');
  assert.equal(detectEdition('nichts davon'), 'unlimited');
});

test('mehrere Texte: jeder Set-Code nur einmal', () => {
  const codes = uniqueSetCodes(['LOB-DE005', 'xx LOB-DE005', 'MRD-DE001', 'kein Code']);
  assert.deepEqual(codes.map((c) => c.full), ['LOB-DE005', 'MRD-DE001']);
});

test('Namen für den Vergleich vereinheitlichen', () => {
  assert.equal(normalizeName('Blauäugiger w. Drache!'), 'blauaugigerwdrache');
  assert.equal(normalizeName('Größe'), 'große');
});
