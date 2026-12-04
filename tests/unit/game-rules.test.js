import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardKind, compactInfo, spellBonus, spellFit } from '../../js/game-rules.js';

const monster = (race, attr, arch = '', atk = 1500, lv = 4) => ({ info: compactInfo({ type: 'Normal Monster', race, attribute: attr, archetype: arch, atk, def: 1000, level: lv }) });
const spell = (desc, race = 'Equip', arch) => ({ info: compactInfo({ type: 'Spell Card', frameType: 'spell', race, desc, archetype: arch }) });

test('Kartenart aus den Datenbankfeldern', () => {
  assert.equal(cardKind({ type: 'Effect Monster' }), 'monster');
  assert.equal(cardKind({ frameType: 'spell', type: 'Spell Card' }), 'spell');
  assert.equal(cardKind({ type: 'Trap Card' }), 'trap');
  assert.equal(cardKind({ type: 'Skill Card' }), 'other');
});

test('Zauber passt: Archetyp > Typ/Attribut > allgemein', () => {
  const blueEyes = monster('Dragon', 'LIGHT', 'Blue-Eyes');
  assert.equal(spellFit(spell('A "Blue-Eyes" monster gains 500 ATK.'), blueEyes).mult, 2);
  assert.deepEqual(spellFit(spell('A Dragon monster gains 500 ATK.'), blueEyes), { mult: 1, label: 'passt (Drache)' });
  assert.equal(spellFit(spell('A LIGHT monster gains 500 ATK.'), blueEyes).mult, 1);
  assert.equal(spellFit(spell('A Warrior monster gains 500 ATK.'), blueEyes).mult, 0);
  assert.equal(spellFit(spell('Draw 2 cards.'), blueEyes).mult, 0.5);
});

test('„Winged Beast“ zählt nicht zusätzlich als „Beast“', () => {
  const beast = monster('Beast', 'EARTH');
  assert.equal(spellFit(spell('A Winged Beast monster gains 300 ATK.'), beast).mult, 0);
});

test('Bonus: Ausrüstung auf passendes Monster, nichts bei unpassendem', () => {
  const dragon = monster('Dragon', 'LIGHT');
  const equip = spell('A Dragon monster gains 1000 ATK.');
  const fits = spellBonus(equip, dragon, 'atk');
  assert.ok(fits.usable && fits.value > 0);
  assert.equal(spellBonus(equip, monster('Warrior', 'EARTH'), 'atk').usable, false);
});
