// Datenebene der Kilocoach-Webapp: Zustand, localStorage-Persistenz, JSON-Export/Import
// und CSV-Export. Fachregeln aus dem Original dgi-ct/kilocoach (MIT, (c) 2026 dgi-ct):
// D-2/D-4 (Backup mit Schema-Version, Import mit Vorschau, Ersetzen/Zusammenführen),
// D-11 (Konfliktregel), CsvFormat/CsvExporter (CSV-Layout), D-1 (API-Key nie im Export).
// Adaption: localStorage statt Room/DataStore; Sicherheits-Backup vor Import als Download.

import * as D from './domain.js';
import { ACTIVITY_TYPE_SEEDS, DRINK_TYPE_SEEDS, DEFAULT_OPENROUTER_MODEL } from './seeds.js';

export const SCHEMA_VERSION = 1;
const STORAGE_KEY = 'kilocoach-web-v1';
const SAFETY_BACKUP_KEY = 'kilocoach-web-safety-backups';
const MAX_SAFETY_BACKUPS = 5; // D-11: die letzten 5 bleiben erhalten

export function newId() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

/** Leerer Ausgangszustand. */
export function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    profile: null, // {heightCm, birthYear, sex, createdDate, updatedAt}
    settings: {
      startDate: null,
      targetWeightKg: null,
      portionFactorSmall: D.PORTION_SMALL_DEFAULT,
      portionFactorLarge: D.PORTION_LARGE_DEFAULT,
      eveningReminderEnabled: true,
      eveningReminderTime: D.EVENING_TIME_DEFAULT,
      // Foto-KI: aktiver Provider + Key/Modell je Provider (nur lokal, nie im Export, D-1)
      aiProvider: 'openrouter',
      openrouterKey: '',
      openrouterModel: DEFAULT_OPENROUTER_MODEL,
      geminiKey: '',
      geminiModel: 'gemini-3.5-flash-lite',
      mistralKey: '',
      mistralModel: 'mistral-small-latest',
      deepseekKey: '',
      deepseekModel: 'deepseek-flash',
      updatedAt: nowIso(),
    },
    periods: [], // [{id, validFrom, baseFactor, targetDeficitKcal, updatedAt}]
    dishes: [], // [{id, name, kcal, lastUsedAt, origin, favorite, updatedAt}]
    activityTypes: [], // [{id, name, met, updatedAt}]
    drinkTypes: [], // [{id, name, kcalPerLiter, amountsMl, favorite, updatedAt}]
    intakeEntries: [], // [{id, logicalDate, timestamp, name, kcal, source, dishId, drinkTypeId, liters, drinkTaps, composition, updatedAt}]
    activityEntries: [], // [{id, logicalDate, typeId, durationMin, distanceKm, excluded, source, updatedAt}]
    weights: [], // [{id, logicalDate, timestamp, kg, updatedAt}]
  };
}

/** Erstbefüllung mit den Startdaten (beim Onboarding). */
export function seedDefaults(state) {
  if (state.activityTypes.length === 0) {
    state.activityTypes = ACTIVITY_TYPE_SEEDS.map((t) => ({ ...t, updatedAt: nowIso() }));
  }
  if (state.drinkTypes.length === 0) {
    state.drinkTypes = DRINK_TYPE_SEEDS.map((t) => ({ ...t, updatedAt: nowIso() }));
  }
  return state;
}

// ---------- Persistenz ----------

let state = null;
const listeners = new Set();

export function getState() {
  if (!state) state = load();
  return state;
}

export function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    return migrate(parsed);
  } catch {
    return emptyState();
  }
}

export function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  emit();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn(state);
}

/** Ersetzt den kompletten Zustand (Import „Ersetzen“, Reset). */
export function replaceState(next) {
  state = next;
  save();
}

export function resetAll() {
  state = emptyState();
  save();
}

/** Migration älterer Schema-Versionen (D-4). Aktuell gibt es nur Version 1. */
export function migrate(data) {
  if (!data || typeof data !== 'object') return emptyState();
  const base = emptyState();
  const merged = { ...base, ...data };
  merged.settings = { ...base.settings, ...(data.settings ?? {}) };
  if (data.schemaVersion === SCHEMA_VERSION) return merged;
  // Zukünftige Migrationen hier als Kette eintragen (Vorbild: MigrationChain.kt).
  return merged;
}

// ---------- Export ----------

/** Alle API-Key-Felder der Einstellungen (D-1: nie exportieren, nie aus Import übernehmen). */
export const API_KEY_FIELDS = ['openrouterKey', 'geminiKey', 'mistralKey', 'deepseekKey'];

/** Vollständiges JSON-Backup mit Schema-Version, ohne API-Keys (D-1/D-2). */
export function exportJson() {
  const s = getState();
  const copy = JSON.parse(JSON.stringify(s));
  for (const field of API_KEY_FIELDS) delete copy.settings[field];
  copy.exportedAt = nowIso();
  copy.app = 'kilocoach-web';
  return JSON.stringify(copy, null, 2);
}

// ---------- CSV-Export (CsvFormat/CsvExporter) ----------

const CSV_SEPARATOR = ';';
const CSV_LINE_END = '\r\n';
const CSV_BOM = '﻿';

function csvField(text) {
  const t = String(text);
  if (t.includes(CSV_SEPARATOR) || t.includes('"') || t.includes('\n') || t.includes('\r')) {
    return '"' + t.replaceAll('"', '""') + '"';
  }
  return t;
}

function csvRow(fields) {
  return fields.map(csvField).join(CSV_SEPARATOR) + CSV_LINE_END;
}

function csvFile(header, rows) {
  return CSV_BOM + header.join(CSV_SEPARATOR) + CSV_LINE_END + rows.join('');
}

function csvDate(day) {
  const { y, m, d } = D.parseYmd(day);
  return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}

function csvTime(isoTimestamp) {
  const d = new Date(isoTimestamp);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function csvDecimal1(value) {
  return value.toFixed(1).replace('.', ',');
}

const STATUS_TEXT = { OPEN: 'OFFEN', CLOSED: 'ABGESCHLOSSEN', INVALID: 'UNGÜLTIG' };
const SOURCE_TEXT = { MANUAL: 'Manuell', DISH: 'Gericht', PHOTO_AI: 'Foto-KI', BARCODE: 'Barcode', DRINK: 'Getränk' };

/** Erzeugt die vier CSV-Dateien des Originals (D-27): tage, mahlzeiten, aktivitaeten, gewichte. */
export function exportCsvFiles(today = D.logicalDayOf()) {
  const s = getState();
  const files = {};
  const start = s.settings.startDate;
  const days = start && start <= today
    ? D.computeDaySummaries(s, start, today, today)
    : [];
  const bmrByDate = new Map(days.map((d) => [d.date, d.bmr]));
  const typesById = new Map(s.activityTypes.map((t) => [t.id, t]));

  files['tage.csv'] = csvFile(
    ['Datum', 'Status', 'Zufuhr_kcal', 'Aktivität_kcal', 'TDEE_kcal', 'Bilanz_kcal', 'Trendgewicht_kg'],
    days.map((d) => csvRow([
      csvDate(d.date), STATUS_TEXT[d.status], d.intakeKcal, Math.round(d.activityKcal),
      d.tdee, d.balance, csvDecimal1(d.trendKg),
    ])),
  );

  files['mahlzeiten.csv'] = csvFile(
    ['Datum', 'Uhrzeit', 'Name', 'kcal', 'Quelle'],
    [...s.intakeEntries]
      .sort((a, b) => (a.timestamp === b.timestamp ? a.id.localeCompare(b.id) : String(a.timestamp).localeCompare(String(b.timestamp))))
      .map((e) => csvRow([csvDate(e.logicalDate), csvTime(e.timestamp), e.name, e.kcal, SOURCE_TEXT[e.source] ?? e.source])),
  );

  files['aktivitaeten.csv'] = csvFile(
    ['Datum', 'Aktivität', 'Dauer_min', 'kcal'],
    [...s.activityEntries]
      .filter((e) => !e.excluded)
      .sort((a, b) => (a.logicalDate === b.logicalDate ? a.id.localeCompare(b.id) : a.logicalDate.localeCompare(b.logicalDate)))
      .map((e) => {
        const type = typesById.get(e.typeId);
        const bmrValue = bmrByDate.get(e.logicalDate) ?? 0;
        const kcal = type && type.met != null ? Math.round(D.activityNetKcal(type.met, bmrValue, e.durationMin)) : 0;
        return csvRow([csvDate(e.logicalDate), type?.name ?? 'Unbekannt', e.durationMin, kcal]);
      }),
  );

  files['gewichte.csv'] = csvFile(
    ['Datum', 'Uhrzeit', 'Gewicht_kg'],
    [...s.weights]
      .sort((a, b) => (a.timestamp === b.timestamp ? a.id.localeCompare(b.id) : String(a.timestamp).localeCompare(String(b.timestamp))))
      .map((e) => csvRow([csvDate(e.logicalDate), csvTime(e.timestamp), csvDecimal1(e.kg)])),
  );

  return files;
}

// ---------- Minimaler ZIP-Writer (store, keine Kompression) für den CSV-Export ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Baut ein ZIP (store-Methode) aus {name: text}. */
export function buildZip(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 flag
    local.setUint16(8, 0, true); // store
    local.setUint16(10, 0, true); // time
    local.setUint16(12, 0x21, true); // date (1.1.1980)
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true); // version made by
    cd.setUint16(6, 20, true); // version needed
    cd.setUint16(8, 0x0800, true); // UTF-8 flag
    cd.setUint16(10, 0, true); // store
    cd.setUint16(12, 0, true); // time
    cd.setUint16(14, 0x21, true); // date (1.1.1980)
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true); // compressed size
    cd.setUint32(24, data.length, true); // uncompressed size
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint16(30, 0, true); // extra length
    cd.setUint16(32, 0, true); // comment length
    cd.setUint16(34, 0, true); // disk number
    cd.setUint16(36, 0, true); // internal attrs
    cd.setUint32(38, 0, true); // external attrs
    cd.setUint32(42, offset, true); // local header offset
    central.push(new Uint8Array(cd.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const total = all.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of all) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

// ---------- Import (D-4, D-11) ----------

const COLLECTIONS = ['dishes', 'activityTypes', 'drinkTypes', 'intakeEntries', 'activityEntries', 'weights', 'periods'];

/** Validiert ein Backup-JSON und liefert eine Vorschau oder wirft einen Fehler mit Code. */
export function validateImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('IMPORT_INVALID_JSON');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('IMPORT_INVALID_JSON');
  if (data.app !== 'kilocoach-web' && !data.schemaVersion) throw new Error('IMPORT_UNKNOWN_FORMAT');
  if (typeof data.schemaVersion !== 'number' || data.schemaVersion < 1 || data.schemaVersion > SCHEMA_VERSION) {
    throw new Error('IMPORT_UNSUPPORTED_VERSION');
  }
  const preview = { schemaVersion: data.schemaVersion, counts: {} };
  for (const key of COLLECTIONS) {
    const list = data[key];
    if (list != null && !Array.isArray(list)) throw new Error('IMPORT_INVALID_STRUCTURE');
    preview.counts[key] = Array.isArray(list) ? list.length : 0;
  }
  preview.counts.profile = data.profile ? 1 : 0;
  preview.counts.settings = data.settings ? 1 : 0;
  preview.hasApiKey = Boolean(data.settings?.openrouterKey);
  return { data, preview };
}

function newerWin(existing, incoming) {
  return String(incoming.updatedAt ?? '') >= String(existing.updatedAt ?? '') ? incoming : existing;
}

/** Führt importierte Daten nach D-11 zusammen: neuere updatedAt gewinnt, Namenabgleich bei Stammdaten. */
function mergeInto(current, incoming) {
  const result = JSON.parse(JSON.stringify(current));
  // Profil und Einstellungen: neueres updatedAt gewinnt
  if (incoming.profile) {
    result.profile = result.profile ? newerWin(result.profile, incoming.profile) : incoming.profile;
  }
  if (incoming.settings) {
    const mergedSettings = { ...result.settings, ...incoming.settings };
    // API-Keys bleiben immer die lokalen (D-1)
    for (const field of API_KEY_FIELDS) mergedSettings[field] = result.settings[field];
    result.settings = String(incoming.settings.updatedAt ?? '') >= String(result.settings.updatedAt ?? '')
      ? mergedSettings
      : result.settings;
  }
  for (const key of COLLECTIONS) {
    const inc = Array.isArray(incoming[key]) ? incoming[key] : [];
    if (inc.length === 0) continue;
    const cur = Array.isArray(result[key]) ? result[key] : [];
    const byId = new Map(cur.map((e) => [e.id, e]));
    // Stammdaten zusätzlich über den Namen abgleichen (D-11)
    const nameMatched = key === 'dishes' || key === 'activityTypes' || key === 'drinkTypes';
    for (const item of inc) {
      let target = byId.get(item.id);
      if (!target && nameMatched && item.name) {
        target = cur.find((e) => (e.name ?? '').toLowerCase() === String(item.name).toLowerCase());
      }
      // SettingsPeriods pro validFrom zusammenführen
      if (key === 'periods' && !target) {
        target = cur.find((e) => e.validFrom === item.validFrom);
      }
      if (target) {
        const winner = newerWin(target, item);
        const merged = { ...target, ...winner, id: target.id };
        const index = cur.indexOf(target);
        if (index >= 0) cur[index] = merged;
        else cur.push(merged);
        byId.set(target.id, merged); // sonst zeigt byId auf das ersetzte Objekt
      } else {
        cur.push(item);
        byId.set(item.id, item);
      }
    }
    result[key] = cur;
  }
  return result;
}

/**
 * Wendet ein validiertes Backup an. mode: 'replace' | 'merge'.
 * Vor jedem Import wird ein Sicherheits-Backup abgelegt (D-11).
 */
export function applyImport(data, mode) {
  const current = getState();
  safetyBackup(current);
  let next;
  if (mode === 'replace') {
    next = migrate(JSON.parse(JSON.stringify(data)));
    next.settings = { ...emptyState().settings, ...(data.settings ?? {}) };
    for (const field of API_KEY_FIELDS) next.settings[field] = current.settings[field]; // D-1
    if (!next.profile) next.profile = null;
  } else {
    next = mergeInto(current, data);
  }
  next.schemaVersion = SCHEMA_VERSION;
  replaceState(next);
  return next;
}

/** Sicherheits-Backup vor dem Import; die letzten 5 bleiben erhalten (D-11). */
export function safetyBackup(s = getState()) {
  try {
    const raw = localStorage.getItem(SAFETY_BACKUP_KEY);
    const backups = raw ? JSON.parse(raw) : [];
    const copy = JSON.parse(JSON.stringify(s));
    for (const field of API_KEY_FIELDS) delete copy.settings[field];
    backups.push({ at: nowIso(), data: copy });
    while (backups.length > MAX_SAFETY_BACKUPS) backups.shift();
    localStorage.setItem(SAFETY_BACKUP_KEY, JSON.stringify(backups));
  } catch {
    // Speicher voll o. ä.: Import nicht blockieren
  }
}

export function listSafetyBackups() {
  try {
    const raw = localStorage.getItem(SAFETY_BACKUP_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

// ---------- Export-Erinnerung ----------
// Eigener localStorage-Schlüssel (Metadatum, kein Teil des Exports).

const LAST_EXPORT_KEY = 'kilocoach-web-last-export';

/** Nach so vielen Tagen ohne heruntergeladenes Backup erscheint der Dashboard-Hinweis. */
export const EXPORT_REMINDER_DAYS = 30;

/** Markiert einen explizit heruntergeladenen Export (JSON, CSV oder Sicherheits-Backup). */
export function markExportDone(at = Date.now()) {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, String(at));
  } catch {
    // Speicher nicht verfügbar – Erinnerung einfach nicht aktuell halten
  }
}

/** Zeitstempel des letzten Exports oder null, wenn noch keiner heruntergeladen wurde. */
export function lastExportAt() {
  try {
    const raw = localStorage.getItem(LAST_EXPORT_KEY);
    const t = raw ? Number(raw) : NaN;
    return Number.isFinite(t) ? t : null;
  } catch {
    return null;
  }
}

/** Tage seit dem letzten Export; ohne vorherigen Export seit referenceMs (z. B. Profil-Anlage). */
export function daysSinceLastExport(referenceMs, now = Date.now()) {
  const last = lastExportAt() ?? referenceMs;
  if (last == null || !Number.isFinite(last)) return null;
  return Math.max(0, Math.floor((now - last) / 86400000));
}

/**
 * Fällige Tage für den Export-Hinweis oder null, wenn nicht fällig.
 * referenceMs: Anlagezeitpunkt des Profils (gilt als Start, wenn noch nie exportiert wurde).
 */
export function exportReminderDue(referenceMs, now = Date.now()) {
  const days = daysSinceLastExport(referenceMs, now);
  return days != null && days >= EXPORT_REMINDER_DAYS ? days : null;
}

// ---------- Fachliche Mutationen (Regeln aus dem Original) ----------

/** Onboarding abschließen: Profil + erste Gewichtsmessung = Startgewicht (D-65) + erste Periode (D-72). */
export function completeOnboarding({ heightCm, birthYear, sex, weightKg }, today = D.logicalDayOf()) {
  const s = getState();
  const err = D.profileError({ heightCm, birthYear, sex }, today);
  if (err) throw new Error(err);
  const kgErr = D.kgError(weightKg);
  if (kgErr) throw new Error(kgErr);
  const rounded = D.roundKg(weightKg);
  const timestamp = nowIso();
  s.profile = { heightCm, birthYear, sex, createdDate: today, updatedAt: timestamp };
  s.settings.startDate = today;
  s.settings.updatedAt = timestamp;
  s.weights = [{ id: newId(), logicalDate: today, timestamp, kg: rounded, updatedAt: timestamp }];
  s.periods = [{
    id: newId(),
    validFrom: today,
    baseFactor: D.DEFAULT_BASE_FACTOR,
    targetDeficitKcal: D.DEFAULT_TARGET_DEFICIT_KCAL,
    updatedAt: timestamp,
  }];
  seedDefaults(s);
  save();
}

/** Neue Einstellungsperiode ab heute, wenn sich Faktor oder Defizit ändern (D-8). */
export function updatePeriod({ baseFactor, targetDeficitKcal }, today = D.logicalDayOf()) {
  const s = getState();
  const current = D.settingsAt(today, s.periods);
  if (!current) throw new Error('NO_PERIOD');
  if (current.baseFactor === baseFactor && current.targetDeficitKcal === targetDeficitKcal) return;
  if (current.validFrom === today) {
    current.baseFactor = baseFactor;
    current.targetDeficitKcal = targetDeficitKcal;
    current.updatedAt = nowIso();
  } else {
    s.periods.push({ id: newId(), validFrom: today, baseFactor, targetDeficitKcal, updatedAt: nowIso() });
  }
  save();
}

/** Gewicht messen (SaveWeightMeasurement, D-72/D-82): am Starttag ersetzt die Eingabe die Startmessung. */
export function saveWeight(day, kg, editId = null, today = D.logicalDayOf()) {
  const s = getState();
  const kgErr = D.kgError(kg);
  if (kgErr) throw new Error(kgErr);
  const rounded = D.roundKg(kg);
  const timestamp = nowIso();
  if (editId != null) {
    const existing = s.weights.find((m) => m.id === editId);
    if (!existing) throw new Error('NOT_FOUND');
    existing.kg = rounded;
    existing.updatedAt = timestamp;
    save();
    return;
  }
  const dateErr = D.weightDateError(day, s.settings.startDate, today);
  if (dateErr) throw new Error(dateErr);
  const ts = day === today ? timestamp : `${day}T12:00:00`;
  if (day === s.settings.startDate) {
    // Am Starttag gibt es genau eine Messung (D-72)
    const existing = s.weights.filter((m) => m.logicalDate === day).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp))).pop();
    if (existing) {
      existing.kg = rounded;
      existing.timestamp = ts;
      existing.updatedAt = timestamp;
      save();
      return;
    }
  }
  s.weights.push({ id: newId(), logicalDate: day, timestamp: ts, kg: rounded, updatedAt: timestamp });
  save();
}

/** Messung löschen; die Startmessung ist gesperrt (D-72/D-79). */
export function deleteWeight(id) {
  const s = getState();
  const m = s.weights.find((x) => x.id === id);
  if (!m) throw new Error('NOT_FOUND');
  if (m.logicalDate === s.settings.startDate) throw new Error('START_MEASUREMENT_LOCKED');
  s.weights = s.weights.filter((x) => x.id !== id);
  save();
}

/** Zufuhr-Eintrag anlegen oder aktualisieren (Validierung nach IntakeLimits). */
export function saveIntakeEntry(entry) {
  const s = getState();
  const err = D.intakeEntryError(entry.name, entry.kcal);
  if (err) throw new Error(err);
  const timestamp = nowIso();
  if (entry.id) {
    const existing = s.intakeEntries.find((e) => e.id === entry.id);
    if (!existing) throw new Error('NOT_FOUND');
    Object.assign(existing, entry, { updatedAt: timestamp });
  } else {
    s.intakeEntries.push({
      id: newId(),
      logicalDate: entry.logicalDate,
      timestamp: entry.timestamp ?? timestamp,
      name: entry.name.trim(),
      kcal: entry.kcal,
      source: entry.source ?? 'MANUAL',
      dishId: entry.dishId ?? null,
      drinkTypeId: entry.drinkTypeId ?? null,
      liters: entry.liters ?? null,
      drinkTaps: entry.drinkTaps ?? {},
      composition: entry.composition ?? null,
      updatedAt: timestamp,
    });
  }
  if (entry.dishId) {
    const dish = s.dishes.find((d) => d.id === entry.dishId);
    if (dish) dish.lastUsedAt = timestamp;
  }
  save();
}

export function deleteIntakeEntry(id) {
  const s = getState();
  s.intakeEntries = s.intakeEntries.filter((e) => e.id !== id);
  save();
}

/** Aktivität erfassen (nur MET-Typen, D-113). */
export function saveActivityEntry(entry) {
  const s = getState();
  const type = s.activityTypes.find((t) => t.id === entry.typeId);
  if (!type || type.met == null) throw new Error('TYPE_BLOCKED');
  if (!Number.isInteger(entry.durationMin) || entry.durationMin < 0) throw new Error('DURATION_INVALID');
  const timestamp = nowIso();
  if (entry.id) {
    const existing = s.activityEntries.find((e) => e.id === entry.id);
    if (!existing) throw new Error('NOT_FOUND');
    Object.assign(existing, entry, { updatedAt: timestamp });
  } else {
    s.activityEntries.push({
      id: newId(),
      logicalDate: entry.logicalDate,
      typeId: entry.typeId,
      durationMin: entry.durationMin,
      distanceKm: entry.distanceKm ?? null,
      excluded: entry.excluded ?? false,
      source: entry.source ?? 'MANUAL',
      updatedAt: timestamp,
    });
  }
  save();
}

export function deleteActivityEntry(id) {
  const s = getState();
  s.activityEntries = s.activityEntries.filter((e) => e.id !== id);
  save();
}

/** Gericht anlegen/aktualisieren. */
export function saveDish(dish) {
  const s = getState();
  const err = D.intakeEntryError(dish.name, dish.kcal);
  if (err) throw new Error(err);
  const timestamp = nowIso();
  if (dish.id) {
    const existing = s.dishes.find((d) => d.id === dish.id);
    if (!existing) throw new Error('NOT_FOUND');
    Object.assign(existing, dish, { updatedAt: timestamp });
  } else {
    s.dishes.push({
      id: newId(),
      name: dish.name.trim(),
      kcal: dish.kcal,
      lastUsedAt: dish.lastUsedAt ?? null,
      origin: dish.origin ?? 'MANUAL',
      favorite: dish.favorite ?? false,
      updatedAt: timestamp,
    });
  }
  save();
}

export function deleteDish(id) {
  const s = getState();
  s.dishes = s.dishes.filter((d) => d.id !== id);
  save();
}

/** Aktivitätstyp anlegen/aktualisieren (MET 1,0–20,0). */
export function saveActivityType(type) {
  const s = getState();
  const name = (type.name ?? '').trim();
  if (!name || name.length > D.MAX_NAME_LENGTH) throw new Error('NAME_INVALID');
  const met = Number(type.met);
  if (!Number.isFinite(met) || met < 1.0 || met > 20.0) throw new Error('MET_INVALID');
  const timestamp = nowIso();
  if (type.id) {
    const existing = s.activityTypes.find((t) => t.id === type.id);
    if (!existing) throw new Error('NOT_FOUND');
    Object.assign(existing, { name, met }, { updatedAt: timestamp });
  } else {
    s.activityTypes.push({ id: newId(), name, met, updatedAt: timestamp });
  }
  save();
}

export function deleteActivityType(id) {
  const s = getState();
  s.activityTypes = s.activityTypes.filter((t) => t.id !== id);
  save();
}

/** Getränketyps anlegen/aktualisieren (DrinkKcal/DrinkAmounts-Regeln). */
export function saveDrinkType(type) {
  const s = getState();
  const name = (type.name ?? '').trim();
  if (!name || name.length > D.MAX_NAME_LENGTH) throw new Error('NAME_INVALID');
  const kcalPerLiter = Number(type.kcalPerLiter);
  if (!Number.isInteger(kcalPerLiter) || kcalPerLiter < D.DRINK_MIN_KCAL_PER_LITER || kcalPerLiter > D.DRINK_MAX_KCAL_PER_LITER) {
    throw new Error('KCAL_PER_LITER_INVALID');
  }
  const amountsMl = D.sanitizeDrinkAmounts(type.amountsMl ?? []);
  const timestamp = nowIso();
  if (type.id) {
    const existing = s.drinkTypes.find((t) => t.id === type.id);
    if (!existing) throw new Error('NOT_FOUND');
    Object.assign(existing, { name, kcalPerLiter, amountsMl, favorite: type.favorite ?? existing.favorite }, { updatedAt: timestamp });
  } else {
    s.drinkTypes.push({ id: newId(), name, kcalPerLiter, amountsMl, favorite: type.favorite ?? false, updatedAt: timestamp });
  }
  save();
}

export function deleteDrinkType(id) {
  const s = getState();
  s.drinkTypes = s.drinkTypes.filter((t) => t.id !== id);
  save();
}

/** Getränke-Eintrag über Klickzähler (D-101): Liter bleiben maßgeblich für die kcal. */
export function tapDrink(drinkTypeId, addMl, day = D.logicalDayOf()) {
  const s = getState();
  const type = s.drinkTypes.find((t) => t.id === drinkTypeId);
  if (!type) throw new Error('NOT_FOUND');
  const timestamp = nowIso();
  let entry = s.intakeEntries.find(
    (e) => e.source === 'DRINK' && e.drinkTypeId === drinkTypeId && e.logicalDate === day,
  );
  if (!entry) {
    entry = {
      id: newId(),
      logicalDate: day,
      timestamp,
      name: type.name,
      kcal: 0,
      source: 'DRINK',
      dishId: null,
      drinkTypeId,
      liters: 0,
      drinkTaps: {},
      composition: null,
      updatedAt: timestamp,
    };
    s.intakeEntries.push(entry);
  }
  entry.liters = D.addDrinkLiters(entry.liters ?? 0, addMl);
  entry.drinkTaps = { ...(entry.drinkTaps ?? {}) };
  entry.drinkTaps[addMl] = (entry.drinkTaps[addMl] ?? 0) + 1;
  entry.kcal = D.drinkKcal(entry.liters, type.kcalPerLiter);
  entry.updatedAt = timestamp;
  save();
  return entry;
}

/** Einstellungen aktualisieren (ohne Periodenwerte, die laufen über updatePeriod). */
export function updateSettings(patch) {
  const s = getState();
  Object.assign(s.settings, patch, { updatedAt: nowIso() });
  save();
}

/** Profil aktualisieren (UpdateProfile kennt kein Gewicht mehr, D-82). */
export function updateProfile(patch, today = D.logicalDayOf()) {
  const s = getState();
  if (!s.profile) throw new Error('NO_PROFILE');
  const next = { ...s.profile, ...patch };
  const err = D.profileError(next, today);
  if (err) throw new Error(err);
  s.profile = { ...next, updatedAt: nowIso() };
  save();
}
