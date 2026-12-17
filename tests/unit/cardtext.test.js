import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanName, detectEdition, extractPartialCode, extractPasscodes, extractSetCode, extractStats, guessName,
  normalizeName, plausibleName, sameSetNum, textOverlap, uniqueSetCodes,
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
  // kein Schriftzug gefunden beweist nicht Unlimited – ein überlesener „1st Edition“ fehlt genauso
  assert.equal(detectEdition('nichts davon'), 'unknown');
  assert.equal(detectEdition(''), 'unknown');
  assert.equal(detectEdition('lst Editlon'), 'unknown');
});

test('mehrere Texte: jeder Set-Code nur einmal', () => {
  const codes = uniqueSetCodes(['LOB-DE005', 'xx LOB-DE005', 'MRD-DE001', 'kein Code']);
  assert.deepEqual(codes.map((c) => c.full), ['LOB-DE005', 'MRD-DE001']);
});

test('Namen für den Vergleich vereinheitlichen', () => {
  assert.equal(normalizeName('Blauäugiger w. Drache!'), 'blauaugigerwdrache');
  assert.equal(normalizeName('Größe'), 'große');
});

test('Sonderdrucke: zwei Buchstaben + Ziffer (MVP1-DEGV4)', () => {
  assert.equal(extractSetCode('MVP1-DEGV4')?.full, 'MVP1-DEGV4');
  assert.equal(extractSetCode('MVP1-ENSE4')?.full, 'MVP1-ENSE4');
  assert.equal(extractSetCode('MVP1-DEG55')?.full, 'MVP1-DEG55'); // Gold Rare: Buchstabe + zwei Ziffern
});

test('Eigenschaft und Kartenart sind kein Name', () => {
  for (const word of ['LICHT', 'Finsternis', 'DARK', 'Lumière', 'TRAMPA']) assert.equal(plausibleName(word), false, word);
  assert.equal(plausibleName('Lichtpyramide'), true);
  assert.equal(guessName('LICHT\nGaia der Drachenchampion'), 'Gaia der Drachenchampion');
});

test('Angriff und Verteidigung', () => {
  assert.deepEqual(extractStats('ATK/3000 DEF/2500'), { atk: '3000', def: '2500' });
  assert.deepEqual(extractStats('atk / 25OO  def/ 2l00'), null); // zu verlesen, lieber nichts
  assert.deepEqual(extractStats('ATK/? DEF/0'), { atk: '?', def: '0' });
  assert.equal(extractStats('Link-2'), null);
});

test('Kartentext vergleichen', () => {
  const desc = 'Dieser legendäre Drache ist eine mächtige Zerstörungsmaschine. Er ist buchstäblich unbesiegbar, nur wenige haben diese '
    + 'Furcht einflößende Kreatur gesehen und lange genug gelebt, um davon zu berichten.';
  // so hat die Texterkennung eine doppelt gesleevte Gold Secret Rare gelesen
  const read = 'LICHT 344080DACHE E |DRACHE Dieser legendäre ce isteine mächtige Zerstörungsmaschine. Er ist bucistablich besiegbar, '
    + 'nur wenige haben diese Furcht einflößende Kreatu gesehen und lange genug gelebt, um davon zu berichten. ATK/3000 DEF/2500';
  assert.ok(textOverlap(read, desc) > 0.7);
  assert.ok(textOverlap(read, 'Kann nicht als Normalbeschwörung beschworen werden. Muss erst als Spezialbeschwörung beschworen werden.') < 0.2);
  assert.equal(textOverlap(read, ''), 0);
});
