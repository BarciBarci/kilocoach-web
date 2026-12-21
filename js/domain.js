// Domain-Kern der Kilocoach-Webapp.
// 1:1-Port der reinen Kotlin-Logik aus core-domain des Projekts dgi-ct/kilocoach (MIT, (c) 2026 dgi-ct).
// Alle Tage sind logische Tage (Wechsel 03:00 Ortszeit) als 'YYYY-MM-DD'-Strings.
// Es wird nirgends gerundet außer dort, wo das Original rundet (D-15).

// ---------- Konstanten (EnergyConstants, ProfileLimits, ForecastConstants u. a.) ----------

export const DAY_START_HOUR = 3; // [T1]
export const ALPHA_DAY = 0.1; // [G2]
export const KCAL_PER_KG = 7700; // [E7]
export const SIX_MONTH_DAYS = 182; // [E7]
export const MIN_INTAKE_OFFSET_KCAL = 200; // [E5]/D-16
export const BMI_TARGET_MIN = 18.5; // [E8]/D-73 (nur Untergrenze)
export const DEFICIT_MIN = 100;
export const DEFICIT_MAX = 500;
export const DEFICIT_STEP = 25;
export const DEFICIT_HISTORY_DAYS = 14; // [E6]
export const BASE_FACTOR_MIN = 1.0; // D-55
export const BASE_FACTOR_MAX = 1.6;
export const BASE_FACTOR_STEP = 0.05;
export const DEFAULT_BASE_FACTOR = 1.2;
export const FORECAST_WINDOW_DAYS = 28; // D-21
export const FORECAST_MIN_DAYS = 7;
export const MIN_CLOSED_DAYS_PER_WEEK = 3; // [T7]
export const GOAL_MIN_BALANCE = -500; // [U5]/D-100
export const GOAL_FACTOR_PERCENT = 80;
export const SMALL_SURPLUS_MAX_BALANCE = 200;
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100]; // D-107
export const MILESTONE_STEP_AFTER_FIXED = 100;
export const TENDED_WEEK_DAYS = 5;
export const HEIGHT_MIN_CM = 120; // D-72
export const HEIGHT_MAX_CM = 230;
export const WEIGHT_MIN_KG = 30.0;
export const WEIGHT_MAX_KG = 300.0;
export const AGE_MIN = 14;
export const AGE_MAX = 100;
export const DEFAULT_TARGET_DEFICIT_KCAL = 300;
export const WEIGHT_REMINDER_DUE_AFTER_DAYS = 2; // [G1]/D-29
export const OPEN_DAYS_WINDOW_DAYS = 7; // [N4]
export const EVENING_TIME_DEFAULT = '22:00'; // [N1]
export const EVENING_TIME_MIN = '12:00'; // D-79
export const EVENING_TIME_MAX = '23:59';
export const MAX_KCAL_PER_ENTRY = 5000; // IntakeLimits
export const MIN_KCAL_PER_ENTRY = 1;
export const MAX_NAME_LENGTH = 60;
export const DRINK_MIN_KCAL_PER_LITER = 1; // D-106
export const DRINK_MAX_KCAL_PER_LITER = 9000;
export const DRINK_ALLOWED_ML = [20, 100, 200, 330, 400, 500, 700, 750, 1000]; // D-78/D-106
export const DRINK_DEFAULT_ML = [200, 330, 500];
export const DRINK_MAX_ML_PER_DAY = 10000;
export const PORTION_SMALL_DEFAULT = 0.75; // D-57
export const PORTION_LARGE_DEFAULT = 1.25;
export const PORTION_SMALL_RANGE = [0.5, 0.95];
export const PORTION_LARGE_RANGE = [1.05, 2.0];
export const MEAL_MIN_GRAMS = 1; // D-56/D-58
export const MEAL_MAX_GRAMS = 2000;
export const MEAL_MAX_KCAL_PER_100G = 900;
export const ESTIMATE_MAX_COMPONENTS = 15;
export const ESTIMATE_MAX_TOTAL_GRAMS = 3000;
export const ESTIMATE_MIN_TOTAL_KCAL = 1;
export const ESTIMATE_MAX_TOTAL_KCAL = 5000;

export const DayStatus = { OPEN: 'OPEN', CLOSED: 'CLOSED', INVALID: 'INVALID' };

// ---------- Datumshelfer (logische Tage als 'YYYY-MM-DD') ----------

export function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseYmd(day) {
  const [y, m, d] = day.split('-').map(Number);
  return { y, m, d };
}

function utcMs(day) {
  const { y, m, d } = parseYmd(day);
  return Date.UTC(y, m - 1, d);
}

export function isValidDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const { y, m, d } = parseYmd(day);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(day, n) {
  const t = new Date(utcMs(day) + n * 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

export function diffDays(from, to) {
  return Math.round((utcMs(to) - utcMs(from)) / 86400000);
}

/** Logischer Tag von einem Zeitpunkt: vor 03:00 Wanduhrzeit gilt der Vortag ([T1]). */
export function logicalDayOf(instant = new Date()) {
  const d = new Date(instant.getTime());
  if (d.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1);
  return ymd(d);
}

/** Wochentag: 0 = Montag … 6 = Sonntag. */
export function weekday(day) {
  return (new Date(utcMs(day)).getUTCDay() + 6) % 7;
}

/** Montag der ISO-Woche, die den Tag enthält ([T6]). */
export function mondayOfWeek(day) {
  return addDays(day, -weekday(day));
}

/** ISO-Wochenid {year, week} (Woche 1 enthält den 4. Januar). */
export function isoWeek(day) {
  const { y, m, d } = parseYmd(day);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNum = (date.getUTCDay() + 6) % 7; // Mo=0
  date.setUTCDate(date.getUTCDate() - dayNum + 3); // Donnerstag dieser Woche
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const fDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - fDayNum + 3);
  const week = 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 86400000));
  return { year: date.getUTCFullYear(), week };
}

export function weekIdString(day) {
  const { year, week } = isoWeek(day);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** Tage der Woche (Montag als 'YYYY-MM-DD') ab startDate (Teilwoche, D-61). */
export function daysInWeek(monday, startDate) {
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    if (d >= startDate) days.push(d);
  }
  return days;
}

/** Laufende Wochennummer seit Start (D-111): Startwoche ist 1. */
export function weekNumberSinceStart(startDate, day) {
  const weeks = Math.round((utcMs(mondayOfWeek(day)) - utcMs(mondayOfWeek(startDate))) / (7 * 86400000));
  return Math.max(1, weeks + 1);
}

// ---------- Energie (EnergyCalculator, ActivityCalculator, DeficitLimits, BaseFactor) ----------

/** Grundumsatz nach Mifflin-St-Jeor [E1], ungerundet. sex: 'm' | 'w'. */
export function bmr(sex, kg, heightCm, age) {
  if (!(kg > 0) || !(heightCm > 0) || !(age >= 0)) throw new Error('bmr: ungueltige Eingabe');
  const constant = sex === 'm' ? 5 : -161;
  return 10 * kg + 6.25 * heightCm - 5 * age + constant;
}

/** Alter am logischen Tag [E1]: Kalenderjahr-Differenz. */
export function ageAt(birthYear, day) {
  return parseYmd(day).y - birthYear;
}

export function bmi(kg, heightCm) {
  const m = heightCm / 100;
  return kg / (m * m);
}

/** Gesamtumsatz [E3]/D-15: einmalig gerundet (Kotlin roundToInt = Math.round). */
export function tdee(bmrValue, baseFactor, activityKcal) {
  return Math.round(bmrValue * baseFactor + activityKcal);
}

/** Mindestzufuhr [E5]/D-16: BMR − 200, gerundet. */
export function minIntake(bmrValue) {
  return Math.round(bmrValue - MIN_INTAKE_OFFSET_KCAL);
}

/** Geschätzter Verlust in 6 Monaten [E7]: Defizit · 182 / 7700 kg. */
export function sixMonthLossKg(deficit) {
  return (deficit * SIX_MONTH_DAYS) / KCAL_PER_KG;
}

/** Untere Zielgewicht-Grenze in kg für BMI 18,5 [E8]/D-73, auf 0,1 kg nach innen gerundet. */
export function targetWeightMinKg(heightCm) {
  const m = heightCm / 100;
  return Math.ceil(BMI_TARGET_MIN * m * m * 10 - 1e-9) / 10;
}

/** Netto-Aktivitäts-kcal [E4]/D-54/D-113: (MET − 1) · BMR/24 · Dauer(h). Ungerundet. */
export function activityNetKcal(met, bmrValue, durationMin) {
  if (!(met >= 1.0) || !(durationMin >= 0)) throw new Error('activityNetKcal: ungueltige Eingabe');
  return ((met - 1.0) * bmrValue * durationMin) / 24 / 60;
}

/** Slider-Obergrenze [E6]/D-26/D-64. avgTdee: ⌀-TDEE der letzten 14 Tage oder null ohne Historie. */
export function maxDeficit(avgTdee, bmrValue, baseFactor) {
  const base = avgTdee ?? bmrValue * baseFactor;
  const diff = base - minIntake(bmrValue);
  const floored = Math.floor(diff / DEFICIT_STEP) * DEFICIT_STEP;
  const value = Math.max(0, Math.min(DEFICIT_MAX, floored));
  return { valueKcal: value, locked: value < DEFICIT_MIN };
}

/** Wählbare Defizit-Stufen; leer wenn max < 100. */
export function deficitSteps(max) {
  if (max < DEFICIT_MIN) return [];
  const steps = [];
  for (let v = DEFICIT_MIN; v <= max; v += DEFICIT_STEP) steps.push(v);
  return steps;
}

/** Basisfaktor-Raster D-55: snap auf 0,05, begrenzt auf 1,00–1,60. */
export function baseFactorSnap(x) {
  const index = Math.round((x - BASE_FACTOR_MIN) / BASE_FACTOR_STEP);
  const clamped = Math.min(Math.max(index, 0), Math.round((BASE_FACTOR_MAX - BASE_FACTOR_MIN) / BASE_FACTOR_STEP));
  return Math.round((BASE_FACTOR_MIN + clamped * BASE_FACTOR_STEP) * 100) / 100;
}

export function baseFactorValues() {
  const values = [];
  for (let i = 0; i <= Math.round((BASE_FACTOR_MAX - BASE_FACTOR_MIN) / BASE_FACTOR_STEP); i++) {
    values.push(Math.round((BASE_FACTOR_MIN + i * BASE_FACTOR_STEP) * 100) / 100);
  }
  return values;
}

export function baseFactorIsValid(x) {
  return x >= BASE_FACTOR_MIN - 1e-9 && x <= BASE_FACTOR_MAX + 1e-9 && Math.abs(x - baseFactorSnap(x)) <= 1e-9;
}

// ---------- Gewichtstrend (WeightTrend, [G2]/[G3]) ----------

/**
 * Trendreihe: Messungen je logischem Tag arithmetisch gemittelt, dann EWMA mit
 * α = 1 − (1 − 0,1)^Δ. Ergebnis: [{date, trendKg}] aufsteigend.
 * measurements: [{logicalDate, kg, timestamp}]
 */
export function trendSeries(measurements) {
  for (const w of measurements) {
    if (!Number.isFinite(w.kg) || w.kg <= 0) throw new Error('trendSeries: kg muss endlich und > 0 sein');
  }
  const sorted = [...measurements].sort((a, b) =>
    a.logicalDate === b.logicalDate ? String(a.timestamp).localeCompare(String(b.timestamp)) : a.logicalDate.localeCompare(b.logicalDate),
  );
  const dailyMeans = new Map();
  for (const w of sorted) {
    const entry = dailyMeans.get(w.logicalDate) ?? { sum: 0, count: 0 };
    entry.sum += w.kg;
    entry.count += 1;
    dailyMeans.set(w.logicalDate, entry);
  }
  const points = [];
  for (const [date, { sum, count }] of dailyMeans) {
    const mean = sum / count;
    const previous = points[points.length - 1];
    let trend;
    if (!previous) {
      trend = mean;
    } else {
      const days = diffDays(previous.date, date);
      const alpha = 1 - Math.pow(1 - ALPHA_DAY, days);
      trend = previous.trendKg + alpha * (mean - previous.trendKg);
    }
    points.push({ date, trendKg: trend });
  }
  return points;
}

/** Trendgewicht am Tag: letzter Punkt ≤ Tag, davor der erste Punkt, bei leerer Reihe null. */
export function trendAt(day, series) {
  if (series.length === 0) return null;
  let result = series[0].trendKg;
  for (const p of series) {
    if (p.date <= day) result = p.trendKg;
    else break;
  }
  return result;
}

/** Wochenveränderung [G3]: (Trend(today) − Trend(today−14)) / 2; null wenn zu wenig Historie. */
export function weeklyChangeKg(today, measurements) {
  const start = addDays(today, -14);
  const first = measurements.map((m) => m.logicalDate).sort()[0];
  if (!first || first > start) return null;
  const series = trendSeries(measurements);
  const now = trendAt(today, series);
  const before = trendAt(start, series);
  if (now == null || before == null) return null;
  return (now - before) / 2;
}

// ---------- Gewichtsvalidierung (WeightValidator, D-82) ----------

/** Rundet auf 0,1 kg (HALF_UP, Gewichte sind positiv). */
export function roundKg(kg) {
  return Math.round(kg * 10) / 10;
}

/** Fehlercode oder null: 'KG_INVALID' | 'KG_OUT_OF_RANGE' | null. */
export function kgError(kg) {
  if (kg == null || !Number.isFinite(kg)) return 'KG_INVALID';
  const r = roundKg(kg);
  if (r < WEIGHT_MIN_KG || r > WEIGHT_MAX_KG) return 'KG_OUT_OF_RANGE';
  return null;
}

/** Fehlercode oder null: 'DATE_BEFORE_START' | 'DATE_IN_FUTURE' | null. */
export function weightDateError(day, startDate, today) {
  if (startDate != null && day < startDate) return 'DATE_BEFORE_START';
  if (day > today) return 'DATE_IN_FUTURE';
  return null;
}

// ---------- Einstellungsperioden (SettingsHistory, D-8) ----------

/** Periode mit dem größten validFrom ≤ day; davor die früheste; ohne Perioden null. */
export function settingsAt(day, periods) {
  let best = null;
  for (const p of periods) {
    if (p.validFrom <= day && (best == null || p.validFrom > best.validFrom)) best = p;
  }
  if (best) return best;
  let earliest = null;
  for (const p of periods) {
    if (earliest == null || p.validFrom < earliest.validFrom) earliest = p;
  }
  return earliest;
}

// ---------- Tagesstatus und Tageszusammenfassung (DayEvaluator, ObserveDaySummaries) ----------

/** Statusregel [T2]/D-81: abgeleitet, nie gespeichert, kein manueller Abschluss. */
export function dayStatus(isPast, hasIntake, intakeKcal, minIntakeKcal) {
  if (!isPast || !hasIntake) return DayStatus.OPEN;
  if (intakeKcal < minIntakeKcal) return DayStatus.INVALID;
  return DayStatus.CLOSED;
}

/**
 * Berechnet die DaySummaries aller Tage von max(from, startDate) bis to (aufsteigend).
 * state: {profile, settings: {startDate}, periods, weights, intakeEntries, activityEntries, activityTypes}
 * Liefert [] wenn Profil, startDate, Perioden oder Gewichtsmessungen fehlen (D-66).
 * today: logischer heutiger Tag ('YYYY-MM-DD').
 */
export function computeDaySummaries(state, from, to, today) {
  const { profile, settings, periods, weights, intakeEntries, activityEntries, activityTypes } = state;
  if (!profile || !settings?.startDate || !periods?.length || !weights?.length) return [];
  const first = from > settings.startDate ? from : settings.startDate;
  if (first > to) return [];

  const series = trendSeries(weights);
  const typesById = new Map((activityTypes ?? []).map((t) => [t.id, t]));
  const intakeByDay = groupBy(intakeEntries ?? [], (e) => e.logicalDate);
  const activitiesByDay = groupBy(activityEntries ?? [], (e) => e.logicalDate);

  const result = [];
  let date = first;
  while (date <= to) {
    const trendKg = trendAt(date, series);
    if (trendKg == null) return [];
    const bmrValue = bmr(profile.sex, trendKg, profile.heightCm, ageAt(profile.birthYear, date));
    const period = settingsAt(date, periods);
    if (!period) return [];
    let activityKcal = 0;
    for (const e of activitiesByDay.get(date) ?? []) {
      if (e.excluded) continue;
      const type = typesById.get(e.typeId);
      if (type && type.met != null) activityKcal += activityNetKcal(type.met, bmrValue, e.durationMin);
    }
    const tdeeValue = tdee(bmrValue, period.baseFactor, activityKcal);
    const minIntakeKcal = minIntake(bmrValue);
    const dayIntake = intakeByDay.get(date) ?? [];
    const intakeKcal = dayIntake.reduce((s, e) => s + e.kcal, 0);
    result.push({
      date,
      trendKg,
      bmr: bmrValue,
      baseFactor: period.baseFactor,
      targetDeficit: period.targetDeficitKcal,
      activityKcal,
      tdee: tdeeValue,
      intakeKcal,
      minIntake: minIntakeKcal,
      balance: intakeKcal - tdeeValue,
      status: dayStatus(date < today, dayIntake.length > 0, intakeKcal, minIntakeKcal),
    });
    date = addDays(date, 1);
  }
  return result;
}

function groupBy(list, keyFn) {
  const map = new Map();
  for (const item of list) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

// ---------- Woche und Kumuliert (WeekAggregator, CumulativeBalance) ----------

/** Wochenauswertung [T7]: mind. 3 CLOSED-Tage, sonst enoughData=false. */
export function summarizeWeek(monday, days, startDate, today) {
  const n = daysInWeek(monday, startDate).filter((d) => d <= today).length;
  const weekStart = monday;
  const weekEnd = addDays(monday, 6);
  const closed = days.filter(
    (d) => d.status === DayStatus.CLOSED && d.date >= startDate && d.date <= today && d.date >= weekStart && d.date <= weekEnd,
  );
  const x = closed.length;
  const enough = x >= MIN_CLOSED_DAYS_PER_WEEK;
  const sum = closed.reduce((s, d) => s + d.balance, 0);
  return {
    week: weekIdString(monday),
    daysInWeek: n,
    closedDays: x,
    enoughData: enough,
    avgBalance: enough ? Math.round(sum / x) : null,
    sumBalance: enough ? sum : null,
  };
}

/** Kumulierte Bilanz seit Start [T8]/D-36. Nur CLOSED-Tage. */
export function cumulativeBalance(days) {
  const closed = days.filter((d) => d.status === DayStatus.CLOSED);
  if (closed.length === 0) return { closedDays: 0, soll: 0, ist: 0, differenz: 0, avgBalance: null };
  const soll = -closed.reduce((s, d) => s + d.targetDeficit, 0);
  const ist = closed.reduce((s, d) => s + d.balance, 0);
  return {
    closedDays: closed.length,
    soll,
    ist,
    differenz: ist - soll,
    avgBalance: Math.round(ist / closed.length),
  };
}

// ---------- Prognose (Forecast, [G5]/D-21) ----------

function daysFor(diffKg, deficitPerDay) {
  return Math.ceil((diffKg * KCAL_PER_KG) / deficitPerDay - 1e-9);
}

/** Planprognose: null bei Defizit ≤ 0; {type:'reached'} oder {type:'onDate', date, days}. */
export function planForecast(trendKg, targetKg, targetDeficitKcal, today) {
  if (targetDeficitKcal <= 0) return null;
  if (trendKg <= targetKg) return { type: 'reached' };
  const days = daysFor(trendKg - targetKg, targetDeficitKcal);
  return { type: 'onDate', date: addDays(today, days), days };
}

/**
 * Ist-Prognose: CLOSED-Tage in [today−28, today−1].
 * {type:'reached'|'tooLittle'|'notReachable'} oder {type:'range', mid, earliest, latest|null}.
 */
export function actualForecast(summaries, trendKg, targetKg, today) {
  if (trendKg <= targetKg) return { type: 'reached' };
  const from = addDays(today, -FORECAST_WINDOW_DAYS);
  const to = addDays(today, -1);
  const seen = new Set();
  const balances = [];
  for (const s of summaries) {
    if (s.status === DayStatus.CLOSED && s.date >= from && s.date <= to && !seen.has(s.date)) {
      seen.add(s.date);
      balances.push(s.balance);
    }
  }
  const n = balances.length;
  if (n < FORECAST_MIN_DAYS) return { type: 'tooLittle' };
  const mean = balances.reduce((a, b) => a + b, 0) / n;
  if (mean >= 0) return { type: 'notReachable' };
  const variance = balances.reduce((s, b) => s + (b - mean) * (b - mean), 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const se = sd / Math.sqrt(n);
  const diff = trendKg - targetKg;
  const deficit = -mean;
  const at = (rate) => addDays(today, daysFor(diff, rate));
  return {
    type: 'range',
    mid: at(deficit),
    earliest: at(deficit + se),
    latest: mean + se >= 0 ? null : at(deficit - se),
  };
}

// ---------- Gamification (AchievementRules, [U5]/D-100) ----------

export const DayCategory = {
  GOAL: 'GOAL',
  SLIGHT_DEFICIT: 'SLIGHT_DEFICIT',
  BALANCED: 'BALANCED',
  SMALL_SURPLUS: 'SMALL_SURPLUS',
  SURPLUS: 'SURPLUS',
  VERY_LARGE_DEFICIT: 'VERY_LARGE_DEFICIT',
  INVALID: 'INVALID',
};

/** Eingetragen = vergangener Tag mit Mahlzeit, also CLOSED oder INVALID (D-81). */
export function isEntered(summary) {
  return summary.status !== DayStatus.OPEN;
}

/** Tagesziel [U5]: CLOSED und −500 ≤ balance ≤ −0,8 · Ziel. */
export function isGoalReached(summary) {
  return (
    summary.status === DayStatus.CLOSED &&
    summary.balance >= GOAL_MIN_BALANCE &&
    100 * summary.balance <= -GOAL_FACTOR_PERCENT * summary.targetDeficit
  );
}

/** Kategorie eines Tages; null bei OPEN. Prüfreihenfolge wie im Original. */
export function dayCategory(summary) {
  if (summary.status === DayStatus.OPEN) return null;
  if (summary.status === DayStatus.INVALID) return DayCategory.INVALID;
  if (summary.balance < GOAL_MIN_BALANCE) return DayCategory.VERY_LARGE_DEFICIT;
  if (isGoalReached(summary)) return DayCategory.GOAL;
  if (summary.balance < 0) return DayCategory.SLIGHT_DEFICIT;
  if (summary.balance === 0) return DayCategory.BALANCED;
  if (summary.balance <= SMALL_SURPLUS_MAX_BALANCE) return DayCategory.SMALL_SURPLUS;
  return DayCategory.SURPLUS;
}

/**
 * Serie [U5] 2.2: endet gestern, nie vor startDate, heute zählt nicht, INVALID setzt fort.
 * {state:'none'|'fresh'|'waiting'|'running', days}
 */
export function streak(summaries, today, startDate) {
  if (today <= startDate) return { state: 'none', days: 0 };
  const byDate = new Map(summaries.map((s) => [s.date, s]));
  const isIn = (d) => {
    const s = byDate.get(d);
    return s ? isEntered(s) : false;
  };
  const runEndingAt = (end) => {
    let n = 0;
    let d = end;
    while (d >= startDate && isIn(d)) {
      n++;
      d = addDays(d, -1);
    }
    return n;
  };
  const yesterday = addDays(today, -1);
  if (isIn(yesterday)) return { state: 'running', days: runEndingAt(yesterday) };
  const dayBefore = addDays(yesterday, -1);
  if (dayBefore >= startDate && isIn(dayBefore)) return { state: 'waiting', days: runEndingAt(dayBefore) };
  return { state: 'fresh', days: 0 };
}

/** Nächste Streak-Marke (D-107). */
export function nextMilestone(days) {
  for (const m of STREAK_MILESTONES) if (m > days) return m;
  return (Math.floor(days / MILESTONE_STEP_AFTER_FIXED) + 1) * MILESTONE_STEP_AFTER_FIXED;
}

/** Vorherige Streak-Marke, 0 wenn noch keine erreicht. */
export function previousMilestone(days) {
  if (days >= STREAK_MILESTONES[STREAK_MILESTONES.length - 1]) {
    return Math.floor(days / MILESTONE_STEP_AFTER_FIXED) * MILESTONE_STEP_AFTER_FIXED;
  }
  let result = 0;
  for (const m of STREAK_MILESTONES) if (m <= days) result = m;
  return result;
}

/** "Woche gepflegt" [U5] 2.4: erfasste Tage der Woche bis gestern ≥ min(5, n). */
export function isWeekTended(summaries, monday, startDate, today) {
  const days = daysInWeek(monday, startDate);
  if (days.length === 0) return false;
  const byDate = new Map(summaries.map((s) => [s.date, s]));
  const entered = days.filter((d) => {
    if (d >= today) return false;
    const s = byDate.get(d);
    return s ? isEntered(s) : false;
  }).length;
  return entered >= Math.min(TENDED_WEEK_DAYS, days.length);
}

/** Wochenplaketten [U5] 2.7: {tended, slightlyNegative, goalDays}. */
export function weekBadges(summaries, weekSummary, monday, startDate, today) {
  const avg = weekSummary.avgBalance;
  const weekStart = monday;
  const weekEnd = addDays(monday, 6);
  const goalDays = summaries.filter(
    (s) => s.date >= weekStart && s.date <= weekEnd && isGoalReached(s),
  ).length;
  return {
    tended: isWeekTended(summaries, monday, startDate, today),
    slightlyNegative: weekSummary.enoughData && avg != null && avg >= GOAL_MIN_BALANCE && avg < 0,
    goalDays,
  };
}

// ---------- Getränke (DrinkKcal, DrinkAmounts) ----------

/** kcal eines Getränkeeintrags [I7]: round(Liter × kcal/l), je Eintrag vor dem Summieren. */
export function drinkKcal(liters, kcalPerLiter) {
  return Math.round(liters * kcalPerLiter);
}

/** Neue Tagesmenge in Litern nach Antippen von addMl; bei mehr als 10 l bleibt es bei 10 l. */
export function addDrinkLiters(currentLiters, addMl) {
  return Math.min(Math.round(currentLiters * 1000) + addMl, DRINK_MAX_ML_PER_DAY) / 1000;
}

/** Anzeige einer Menge mit Dezimalkomma ohne überflüssige Nullen (0,33 / 0,5 / 1). */
export function formatLiters(liters) {
  const ml = Math.round(liters * 1000);
  const whole = Math.floor(ml / 1000);
  const rest = ml % 1000;
  if (rest === 0) return String(whole);
  const frac = String(rest).padStart(3, '0').replace(/0+$/, '');
  return `${whole},${frac}`;
}

/** Bereinigt eine Schnellmengen-Auswahl: nur erlaubte Mengen, aufsteigend; leer → Default. */
export function sanitizeDrinkAmounts(amountsMl) {
  const clean = DRINK_ALLOWED_ML.filter((ml) => amountsMl.includes(ml));
  return clean.length > 0 ? clean : [...DRINK_DEFAULT_ML];
}

// ---------- Portionsfaktoren (PortionFactors, D-57) ----------

export function portionSnap(value) {
  return Math.round(value * 20) / 20;
}

/** Faktor der Portionsauswahl; 'adjusted' hat keinen eigenen Faktor (null). */
export function portionFactor(choice, factors = { small: PORTION_SMALL_DEFAULT, large: PORTION_LARGE_DEFAULT }) {
  switch (choice) {
    case 'small':
      return factors.small;
    case 'medium':
      return 1.0;
    case 'large':
      return factors.large;
    default:
      return null;
  }
}

export function portionFactorsValid(small, large) {
  return (
    small >= PORTION_SMALL_RANGE[0] && small <= PORTION_SMALL_RANGE[1] &&
    large >= PORTION_LARGE_RANGE[0] && large <= PORTION_LARGE_RANGE[1]
  );
}

// ---------- Erinnerungen und Hinweise ----------

/** Tage seit der letzten Messung; ohne Messung zählt das Profil-Anlagedatum ([P2]/D-29). */
export function weightReminderDaysSince(lastMeasurementDate, today, profileCreated) {
  return diffDays(lastMeasurementDate ?? profileCreated, today);
}

/** Fällige Tage für den Dashboard-Hinweis, sonst null (ab 2 Tagen). */
export function weightReminderDueDays(lastMeasurementDate, today, profileCreated) {
  const days = weightReminderDaysSince(lastMeasurementDate, today, profileCreated);
  return days >= WEIGHT_REMINDER_DUE_AFTER_DAYS ? days : null;
}

/** OFFENE vergangene Tage in [today−7, today−1] ab startDate ([N4]). */
export function openPastDays(summaries, today, startDate) {
  const from = addDays(today, -OPEN_DAYS_WINDOW_DAYS) > startDate ? addDays(today, -OPEN_DAYS_WINDOW_DAYS) : startDate;
  const to = addDays(today, -1);
  const seen = new Set();
  const result = [];
  for (const s of summaries) {
    if (s.status === DayStatus.OPEN && s.date >= from && s.date <= to && !seen.has(s.date)) {
      seen.add(s.date);
      result.push(s.date);
    }
  }
  return result.sort();
}

/** Abend-Erinnerung: Uhrzeit 'HH:MM' im erlaubten Bereich 12:00–23:59 (D-79). */
export function eveningTimeAllowed(time) {
  return time >= EVENING_TIME_MIN && time <= EVENING_TIME_MAX;
}

// ---------- Eingabevalidierung (IntakeLimits, ProfileLimits) ----------

export function intakeEntryError(name, kcal) {
  const trimmed = (name ?? '').trim();
  if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) return 'NAME_INVALID';
  if (!Number.isInteger(kcal) || kcal < MIN_KCAL_PER_ENTRY || kcal > MAX_KCAL_PER_ENTRY) return 'KCAL_INVALID';
  return null;
}

export function profileError({ heightCm, birthYear, sex }, today) {
  if (!Number.isInteger(heightCm) || heightCm < HEIGHT_MIN_CM || heightCm > HEIGHT_MAX_CM) return 'HEIGHT_INVALID';
  const year = parseYmd(today).y;
  if (!Number.isInteger(birthYear) || birthYear < year - AGE_MAX || birthYear > year - AGE_MIN) return 'BIRTHYEAR_INVALID';
  if (sex !== 'm' && sex !== 'w') return 'SEX_INVALID';
  return null;
}

/** ⌀-TDEE der letzten DEFICIT_HISTORY_DAYS Tage (nur CLOSED) oder null ohne Historie ([E6]). */
export function avgTdeeLastDays(summaries, today) {
  const from = addDays(today, -(DEFICIT_HISTORY_DAYS - 1));
  const closed = summaries.filter((s) => s.status === DayStatus.CLOSED && s.date >= from && s.date <= today);
  if (closed.length === 0) return null;
  return closed.reduce((s, d) => s + d.tdee, 0) / closed.length;
}
