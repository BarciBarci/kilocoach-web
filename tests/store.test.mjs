// Tests für die Datenebene (js/store.js): Export/Import-Roundtrip (D-2/D-4),
// Merge-Konfliktregel (D-11), CSV-Export (CsvFormat) und ZIP-Struktur.
// localStorage wird für Node gestubbt. Aufruf: node --test tests/

import test from 'node:test';
import assert from 'node:assert/strict';

// localStorage-Stub VOR dem Import von store.js installieren
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};

const store = await import('../js/store.js');
const D = await import('../js/domain.js');

function freshStorage() {
  storage.clear();
  store.replaceState(store.emptyState());
}

const TODAY = '2026-06-10';

function onboardExample() {
  freshStorage();
  store.completeOnboarding({ heightCm: 180, birthYear: 1996, sex: 'm', weightKg: 85 }, TODAY);
}

test('Onboarding legt Profil, Startmessung, Periode und Seeds an (D-65/D-72)', () => {
  onboardExample();
  const s = store.getState();
  assert.equal(s.profile.heightCm, 180);
  assert.equal(s.settings.startDate, TODAY);
  assert.equal(s.weights.length, 1);
  assert.equal(s.weights[0].kg, 85);
  assert.equal(s.periods.length, 1);
  assert.equal(s.periods[0].baseFactor, 1.2);
  assert.equal(s.periods[0].targetDeficitKcal, 300);
  assert.equal(s.activityTypes.length, 3); // Seeds
  assert.equal(s.drinkTypes.length, 3);
});

test('JSON-Export enthält keine API-Keys (D-1)', () => {
  onboardExample();
  store.updateSettings({ openrouterKey: 'sk-or-geheim' });
  const json = store.exportJson();
  assert.ok(!json.includes('sk-or-geheim'));
  const parsed = JSON.parse(json);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.settings.openrouterKey, undefined);
});

test('Roundtrip: Export → Import (Ersetzen) reproduziert den Datenbestand (D-4)', () => {
  onboardExample();
  store.saveIntakeEntry({ logicalDate: TODAY, name: 'Quesadilla', kcal: 700, source: 'MANUAL' });
  store.saveWeight(TODAY, 84.5); // ersetzt Startmessung (D-72)
  store.tapDrink(store.getState().drinkTypes[0].id, 330, TODAY);
  const before = JSON.parse(store.exportJson());

  // In frischen Zustand importieren
  freshStorage();
  const { data, preview } = store.validateImport(JSON.stringify(before));
  assert.equal(preview.counts.intakeEntries, 2);
  store.applyImport(data, 'replace');
  const after = JSON.parse(store.exportJson());

  assert.deepEqual(after.profile, before.profile);
  assert.deepEqual(after.weights, before.weights);
  assert.deepEqual(after.periods, before.periods);
  assert.equal(after.intakeEntries.length, before.intakeEntries.length);
  assert.deepEqual(
    after.intakeEntries.map((e) => [e.name, e.kcal, e.source]),
    before.intakeEntries.map((e) => [e.name, e.kcal, e.source]),
  );
});

test('Import-Vorschau zählt die Collections', () => {
  onboardExample();
  store.saveIntakeEntry({ logicalDate: TODAY, name: 'Essen', kcal: 500, source: 'MANUAL' });
  const { preview } = store.validateImport(store.exportJson());
  assert.equal(preview.counts.profile, 1);
  assert.equal(preview.counts.intakeEntries, 1);
  assert.equal(preview.counts.weights, 1);
  assert.equal(preview.schemaVersion, 1);
});

test('Import validiert Format und Version', () => {
  assert.throws(() => store.validateImport('kein json'), /IMPORT_INVALID_JSON/);
  assert.throws(() => store.validateImport('{"foo": 1}'), /IMPORT_UNKNOWN_FORMAT/);
  assert.throws(() => store.validateImport('{"schemaVersion": 99}'), /IMPORT_UNSUPPORTED_VERSION/);
});

test('Merge-Regel D-11: neuere updatedAt gewinnt, Unbekanntes kommt hinzu', () => {
  onboardExample();
  store.saveDish({ name: 'Alt', kcal: 100 });
  const dishAlt = store.getState().dishes[0];
  const exported = JSON.parse(store.exportJson());

  // Import mit älterem und neuerem Datensatz derselben id
  const older = { ...dishAlt, name: 'Alt-older', kcal: 111, updatedAt: '2020-01-01T00:00:00.000Z' };
  const newer = { ...dishAlt, name: 'Alt-newer', kcal: 222, updatedAt: '2099-01-01T00:00:00.000Z' };
  const extra = { id: 'neu-1', name: 'Neu', kcal: 333, origin: 'MANUAL', favorite: false, updatedAt: '2026-01-01T00:00:00.000Z' };
  exported.dishes = [older, newer, extra];

  store.applyImport(exported, 'merge');
  const dishes = store.getState().dishes;
  const merged = dishes.find((d) => d.id === dishAlt.id);
  assert.equal(merged.kcal, 222); // neueres updatedAt gewinnt
  assert.ok(dishes.find((d) => d.id === 'neu-1')); // unbekannte id kommt hinzu
});

test('Merge-Regel D-11: Stammdaten werden über den Namen abgeglichen', () => {
  onboardExample();
  store.saveDish({ name: 'Brot', kcal: 250 });
  const exported = JSON.parse(store.exportJson());
  // Gleiches Gericht mit anderer id, aber gleichem Namen (Groß-/Kleinschreibung egal)
  exported.dishes.push({ id: 'andere-id', name: 'brot', kcal: 300, origin: 'MANUAL', favorite: false, updatedAt: '2099-01-01T00:00:00.000Z' });
  store.applyImport(exported, 'merge');
  const brote = store.getState().dishes.filter((d) => d.name.toLowerCase() === 'brot');
  assert.equal(brote.length, 1); // keine Dublette
  assert.equal(brote[0].kcal, 300); // neuere Version gewonnen
});

test('Sicherheits-Backup vor Import, maximal 5 (D-11)', () => {
  onboardExample();
  for (let i = 0; i < 7; i++) {
    store.safetyBackup();
  }
  const backups = store.listSafetyBackups();
  assert.equal(backups.length, 5);
});

test('CSV-Export liefert die vier Original-Dateien mit deutscher Formatierung (D-27)', () => {
  onboardExample();
  store.saveIntakeEntry({ logicalDate: TODAY, name: 'Essen; mit Semikolon', kcal: 700, source: 'MANUAL' });
  const files = store.exportCsvFiles(TODAY);
  assert.deepEqual(Object.keys(files).sort(), ['aktivitaeten.csv', 'gewichte.csv', 'mahlzeiten.csv', 'tage.csv']);
  assert.ok(files['tage.csv'].startsWith('﻿Datum;Status;Zufuhr_kcal;Aktivität_kcal;TDEE_kcal;Bilanz_kcal;Trendgewicht_kg\r\n'));
  assert.ok(files['tage.csv'].includes('10.06.2026;OFFEN;'));
  // Semikolon im Namen wird in Anführungszeichen gesetzt
  assert.ok(files['mahlzeiten.csv'].includes('"Essen; mit Semikolon"'));
  // Dezimalkomma beim Gewicht
  assert.ok(files['gewichte.csv'].includes('85,0'));
});

test('ZIP-Writer erzeugt eine lesbare ZIP-Struktur (store)', () => {
  const zip = store.buildZip({ 'a.txt': 'Hallo', 'b.txt': 'Welt' });
  // End-of-Central-Directory-Signatur am Ende
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(zip.length - 22 + 8, true), 2); // zwei Einträge
  // Lokale Datei-Header-Signatur am Anfang
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // Inhalt auffindbar
  const text = new TextDecoder().decode(zip);
  assert.ok(text.includes('Hallo'));
  assert.ok(text.includes('a.txt'));
});

test('Getränke-Klickzähler: Liter maßgeblich, kcal je Eintrag gerundet (D-101)', () => {
  onboardExample();
  const cola = store.getState().drinkTypes.find((t) => t.name === 'Cola');
  store.tapDrink(cola.id, 330, TODAY);
  store.tapDrink(cola.id, 330, TODAY);
  const entries = store.getState().intakeEntries.filter((e) => e.source === 'DRINK');
  assert.equal(entries.length, 1); // ein Eintrag pro Getränk und Tag
  assert.equal(entries[0].liters, 0.66);
  assert.equal(entries[0].kcal, Math.round(0.66 * 420));
  assert.equal(entries[0].drinkTaps[330], 2);
});

test('Einstellungsperioden: Änderung ab heute, Vergangenheit bleibt stabil (D-8/D-69)', () => {
  onboardExample();
  // Änderung am selben Tag wie die Startperiode ersetzt diese (D-69)
  store.updatePeriod({ baseFactor: 1.4, targetDeficitKcal: 500 }, TODAY);
  let s = store.getState();
  assert.equal(s.periods.length, 1);
  assert.equal(s.periods[0].baseFactor, 1.4);

  // Änderung an einem späteren Tag legt eine neue Periode an, Vergangenheit bleibt stabil
  const later = D.addDays(TODAY, 5);
  store.updatePeriod({ baseFactor: 1.3, targetDeficitKcal: 400 }, later);
  s = store.getState();
  assert.equal(s.periods.length, 2);
  const oldPeriod = D.settingsAt(TODAY, s.periods);
  const newPeriod = D.settingsAt(later, s.periods);
  assert.equal(oldPeriod.baseFactor, 1.4);
  assert.equal(newPeriod.baseFactor, 1.3);
  assert.equal(newPeriod.targetDeficitKcal, 400);
  // Erneute Änderung am selben Tag ersetzt die heutige Periode (D-69)
  store.updatePeriod({ baseFactor: 1.5, targetDeficitKcal: 450 }, later);
  assert.equal(store.getState().periods.length, 2);
  assert.equal(D.settingsAt(later, store.getState().periods).baseFactor, 1.5);
});

test('Startmessung ist löschgesperrt, andere Messungen nicht (D-72/D-79)', () => {
  onboardExample();
  const startId = store.getState().weights[0].id;
  assert.throws(() => store.deleteWeight(startId), /START_MEASUREMENT_LOCKED/);
  store.saveWeight(D.addDays(TODAY, 1), 84.0, null, D.addDays(TODAY, 1));
  const other = store.getState().weights.find((w) => w.id !== startId);
  store.deleteWeight(other.id);
  assert.equal(store.getState().weights.length, 1);
});

test('JSON-Export enthält keine API-Keys irgendeines Providers (D-1)', () => {
  onboardExample();
  store.updateSettings({
    openrouterKey: 'or-key', geminiKey: 'gem-key', mistralKey: 'mis-key', deepseekKey: 'ds-key',
  });
  const json = store.exportJson();
  for (const secret of ['or-key', 'gem-key', 'mis-key', 'ds-key']) {
    assert.ok(!json.includes(secret), `Export enthält ${secret}`);
  }
  const parsed = JSON.parse(json);
  for (const field of store.API_KEY_FIELDS) {
    assert.equal(parsed.settings[field], undefined);
  }
});

test('Import übernimmt keine API-Keys aus der Datei (D-1)', () => {
  onboardExample();
  store.updateSettings({ geminiKey: 'lokaler-key' });
  const exported = JSON.parse(store.exportJson());
  exported.settings.geminiKey = 'fremder-key';
  exported.settings.mistralKey = 'fremder-key-2';
  store.applyImport(exported, 'merge');
  assert.equal(store.getState().settings.geminiKey, 'lokaler-key');
  assert.equal(store.getState().settings.mistralKey, '');
  store.applyImport(exported, 'replace');
  assert.equal(store.getState().settings.geminiKey, 'lokaler-key');
  assert.equal(store.getState().settings.mistralKey, '');
});

// ---------- Export-Erinnerung ----------

test('Export-Erinnerung: Schwelle 30 Tage, Referenz ohne bisherigen Export', () => {
  freshStorage();
  const now = Date.parse('2026-07-01T12:00:00');
  const ref = Date.parse('2026-06-01T12:00:00'); // Profil vor 30 Tagen angelegt
  // Noch nie exportiert → Referenz (Profil-Anlage) zählt
  assert.equal(store.lastExportAt(), null);
  assert.equal(store.daysSinceLastExport(ref, now), 30);
  assert.equal(store.exportReminderDue(ref, now), 30); // genau an der Schwelle fällig
  // 29 Tage → nicht fällig
  const now29 = Date.parse('2026-06-30T12:00:00');
  assert.equal(store.exportReminderDue(ref, now29), null);
});

test('Export-Erinnerung: markExportDone setzt den Zeitpunkt zurück', () => {
  freshStorage();
  const ref = Date.parse('2026-06-01T12:00:00');
  const now = Date.parse('2026-07-15T12:00:00');
  assert.equal(store.exportReminderDue(ref, now), 44); // fällig
  store.markExportDone(now);
  assert.equal(store.lastExportAt(), now);
  assert.equal(store.daysSinceLastExport(ref, now), 0);
  assert.equal(store.exportReminderDue(ref, now), null); // nicht mehr fällig
  // Nach weiteren 30 Tagen wieder fällig
  const later = now + 30 * 86400000;
  assert.equal(store.exportReminderDue(ref, later), 30);
});

test('Export-Erinnerung: Tage werden nie negativ', () => {
  freshStorage();
  const future = Date.parse('2027-01-01T12:00:00');
  store.markExportDone(future);
  assert.equal(store.daysSinceLastExport(null, Date.parse('2026-06-01T12:00:00')), 0);
});
