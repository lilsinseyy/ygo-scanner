import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './setup.js';
import { buildBackup, dataHash, importBackupData, mergeById, upsertById } from '../../js/backup.js';
import { getCollection, getCollections, saveCollection, saveCollections, sanitizeEntry } from '../../js/collection.js';
import { getDecks, saveDecks, sanitizeDeck } from '../../js/decks-data.js';
import { getProfile, saveProfile } from '../../js/profile.js';
import { getSales, SALES_KEY } from '../../js/sales.js';
import { save } from '../../js/store.js';

const card = (id, name, quantity = 1) => sanitizeEntry({ id, name, quantity, added: '2026-01-01T00:00:00.000Z' });

beforeEach(resetStorage);

test('Listen zusammenführen: Vorhandenes bleibt, nur neue IDs kommen dazu', () => {
  const merged = mergeById([{ id: 'a', v: 1 }], [{ id: 'a', v: 2 }, { id: 'b', v: 3 }, { v: 4 }, null]);
  assert.deepEqual(merged, [{ id: 'a', v: 1 }, { id: 'b', v: 3 }]);
});

test('Einträge aktualisieren: gleiche ID überschreibt, Zählung stimmt', () => {
  const r = upsertById([{ id: 'a', v: 1 }, { id: 'b', v: 1 }], [{ id: 'a', v: 2 }, { id: 'c', v: 1 }]);
  assert.deepEqual(r.list, [{ id: 'a', v: 2 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }]);
  assert.equal(r.added, 1);
  assert.equal(r.replaced, 1);
});

test('Sicherung und Wiederherstellen ergeben denselben Stand', () => {
  saveCollection([card('a', 'Kuriboh', 2), card('b', 'Raigeki')]);
  saveDecks([sanitizeDeck({ id: 'd1', name: 'Test', main: [{ id: 40640057, name: 'Kuriboh', qty: 3 }] })]);
  const backup = JSON.parse(JSON.stringify(buildBackup()));
  resetStorage();
  assert.equal(getCollection().length, 0);
  importBackupData(backup);
  assert.deepEqual(getCollection().map((e) => [e.id, e.name, e.quantity]).sort(), [['a', 'Kuriboh', 2], ['b', 'Raigeki', 1]]);
  assert.equal(getDecks()[0].name, 'Test');
  assert.equal(getDecks()[0].main[0].qty, 3);
});

test('zweimal dasselbe Backup laden erzeugt keine doppelten Karten', () => {
  saveCollection([card('a', 'Kuriboh')]);
  const backup = buildBackup();
  importBackupData(backup);
  importBackupData(backup);
  assert.equal(getCollection().length, 1);
});

test('Backup ergänzt: hiesige Karten bleiben, neue kommen dazu', () => {
  saveCollection([card('a', 'Kuriboh')]);
  importBackupData({ collection: [card('b', 'Raigeki')] });
  assert.deepEqual(getCollection().map((e) => e.id).sort(), ['a', 'b']);
});

test('Spielstand wird nur übernommen, wenn er weiter ist', () => {
  saveProfile({ xp: 500, wins: 5 });
  importBackupData({ collection: [card('a', 'Kuriboh')], game: { xp: 100, wins: 1 } });
  assert.equal(getProfile().xp, 500);
  importBackupData({ collection: [card('a', 'Kuriboh')], game: { xp: 900, wins: 9 } });
  assert.equal(getProfile().wins, 9);
});

test('Verkäufe: vorhandene bleiben unverändert, neue kommen dazu', () => {
  save(SALES_KEY, [{ id: 's1', name: 'Kuriboh', qty: 1, price: 2, date: '2026-01-01' }]);
  importBackupData({ collection: [card('a', 'Kuriboh')], sales: [{ id: 's1', name: 'Kuriboh', qty: 1, price: 99 }, { id: 's2', name: 'Raigeki', qty: 1, price: 5 }] });
  assert.deepEqual(getSales().map((s) => [s.id, s.price]), [['s1', 2], ['s2', 5]]);
});

test('Sammlungsnamen: bestehende bleiben, Wunschliste wird nicht als Sammlung angelegt', () => {
  saveCollections([{ id: 'main', name: 'Meine Sammlung' }]);
  importBackupData({ collection: [card('a', 'Kuriboh')], collections: [{ id: 'main', name: 'Anders' }, { id: 'o1', name: 'Ordner 1' }, { id: 'wishlist', name: 'x' }] });
  assert.deepEqual(getCollections().map((c) => [c.id, c.name]), [['main', 'Meine Sammlung'], ['o1', 'Ordner 1']]);
});

test('ungültige Dateien werden abgelehnt, ohne etwas zu verändern', () => {
  saveCollection([card('a', 'Kuriboh')]);
  assert.throws(() => importBackupData({ hallo: 1 }), /Keine gültige Backup-Datei/);
  assert.throws(() => importBackupData({ collection: [{ quantity: 2 }] }), /keine Karten und keine Decks/);
  assert.equal(getCollection().length, 1);
});

test('alte Backups (nur eine Kartenliste) funktionieren weiter', () => {
  importBackupData([card('a', 'Kuriboh', 3)]);
  assert.equal(getCollection()[0].quantity, 3);
});

test('Fingerabdruck ändert sich nur mit dem Inhalt', () => {
  saveCollection([card('a', 'Kuriboh')]);
  const first = dataHash(buildBackup());
  assert.equal(dataHash(buildBackup()), first); // anderer Zeitstempel, gleicher Inhalt
  saveCollection([card('a', 'Kuriboh', 2)]);
  assert.notEqual(dataHash(buildBackup()), first);
});
