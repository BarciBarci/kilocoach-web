// Unit-Tests für den Domain-Kern (js/domain.js).
// Fallbeispiele orientieren sich an den Kotlin-Tests des Originals dgi-ct/kilocoach
// (LogicalDayTest, EnergyCalculatorTest, WeightTrendTest, DayEvaluatorTest,
// WeekAggregatorTest, CumulativeBalanceTest, ForecastTest, AchievementRulesTest, DeficitLimitsTest, DrinksTest).
// Aufruf: node --test tests/

import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/domain.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---------- Logischer Tag [T1] ----------

test('logischer Tag: vor 03:00 gilt der Vortag', () => {
  assert.equal(D.logicalDayOf(new Date(2026, 0, 15, 2, 59)), '2026-01-14');
  assert.equal(D.logicalDayOf(new Date(2026, 0, 15, 3, 0)), '2026-01-15');
  assert.equal(D.logicalDayOf(new Date(2026, 0, 15, 0, 0)), '2026-01-14');
  assert.equal(D.logicalDayOf(new Date(2026, 0, 15, 23, 59)), '2026-01-15');
});

test('Datumshelfer: addDays, diffDays, Wochentag über Monats-/Jahreswechsel', () => {
  assert.equal(D.addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(D.addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(D.addDays('2024-02-28', 1), '2024-02-29'); // Schaltjahr
  assert.equal(D.diffDays('2026-01-01', '2026-01-15'), 14);
  assert.equal(D.weekday('2026-01-05'), 0); // Montag
  assert.equal(D.weekday('2026-01-11'), 6); // Sonntag
});

test('ISO-Woche: Montag der Woche und Wochenid', () => {
  assert.equal(D.mondayOfWeek('2026-01-07'), '2026-01-05'); // Mittwoch → Montag
  assert.equal(D.mondayOfWeek('2026-01-05'), '2026-01-05'); // Montag bleibt
  assert.equal(D.mondayOfWeek('2026-01-11'), '2026-01-05'); // Sonntag → Montag derselben Woche
  assert.deepEqual(D.isoWeek('2026-01-05'), { year: 2026, week: 2 });
  assert.deepEqual(D.isoWeek('2025-12-29'), { year: 2026, week: 1 }); // Wochenjahr kann abweichen
  assert.equal(D.weekIdString('2026-01-05'), '2026-W02');
});

test('Teilwoche ab Starttag und Wochennummer seit Start (D-111)', () => {
  assert.deepEqual(D.daysInWeek('2026-01-05', '2026-01-07'), ['2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10', '2026-01-11']);
  assert.deepEqual(D.daysInWeek('2026-01-05', '2026-01-01').length, 7);
  assert.equal(D.weekNumberSinceStart('2026-01-07', '2026-01-07'), 1);
  assert.equal(D.weekNumberSinceStart('2026-01-07', '2026-01-12'), 2);
});

// ---------- Energie [E1]–[E8] ----------

test('BMR nach Mifflin-St-Jeor [E1]', () => {
  // 10·80 + 6,25·180 − 5·30 + 5 = 800 + 1125 − 150 + 5 = 1780
  assert.ok(close(D.bmr('m', 80, 180, 30), 1780));
  // Frau: −161 statt +5
  assert.ok(close(D.bmr('w', 80, 180, 30), 1780 - 166));
  assert.equal(D.ageAt(1996, '2026-06-10'), 30);
});

test('BMI, TDEE-Rundung, Mindestzufuhr [E2][E3][E5]', () => {
  assert.ok(close(D.bmi(80, 180), 24.691358024691358));
  assert.equal(D.tdee(1780, 1.2, 100.4), Math.round(1780 * 1.2 + 100.4));
  assert.equal(D.tdee(1780, 1.2, 0), Math.round(2136));
  assert.equal(D.minIntake(1780), 1580); // BMR − 200 (D-16)
  assert.equal(D.minIntake(1780.5), 1581); // roundToInt
});

test('Aktivitäts-kcal netto [E4]/D-54: (MET−1) · BMR/24 · h', () => {
  // (3.8−1) · 1780/24 · 0.5 h = 2.8 · 74.1666… · 0.5 = 103.8333…
  assert.ok(close(D.activityNetKcal(3.8, 1780, 30), (2.8 * 1780) / 24 / 2));
  assert.equal(D.activityNetKcal(1.0, 1780, 60), 0); // MET 1 ergibt 0
  assert.throws(() => D.activityNetKcal(0.5, 1780, 30));
});

test('6-Monats-Schätzung [E7] und Zielgewicht-Untergrenze [E8]/D-73', () => {
  assert.ok(close(D.sixMonthLossKg(300), (300 * 182) / 7700));
  // BMI 18,5 bei 1,80 m: 18,5 · 3,24 = 59,94 → nach innen auf 0,1 gerundet: 60,0
  assert.equal(D.targetWeightMinKg(180), 60.0);
  assert.equal(D.targetWeightMinKg(165), Math.ceil(18.5 * 2.7225 * 10 - 1e-9) / 10);
});

test('Defizit-Slider [E6]/D-26/D-64', () => {
  // Ohne Historie: Basis = BMR · Faktor; min(500, floor((Basis − Mindestzufuhr)/25)·25)
  const m1 = D.maxDeficit(null, 1780, 1.2); // 2136 − 1580 = 556 → 500
  assert.deepEqual(m1, { valueKcal: 500, locked: false });
  const m2 = D.maxDeficit(null, 1500, 1.2); // 1800 − 1300 = 500 → 500
  assert.equal(m2.valueKcal, 500);
  const m3 = D.maxDeficit(1700, 1780, 1.2); // 1700 − 1580 = 120 → floor(120/25)·25 = 100
  assert.deepEqual(m3, { valueKcal: 100, locked: false });
  const m4 = D.maxDeficit(1600, 1780, 1.2); // 1600 − 1580 = 20 → 0, gesperrt
  assert.deepEqual(m4, { valueKcal: 0, locked: true });
  assert.deepEqual(D.deficitSteps(500).length, 17); // 100..500 in 25er-Schritten
  assert.deepEqual(D.deficitSteps(75), []);
  assert.deepEqual(D.deficitSteps(100), [100]);
});

test('Basisfaktor-Raster D-55', () => {
  assert.equal(D.baseFactorSnap(1.23), 1.25);
  assert.equal(D.baseFactorSnap(0.5), 1.0);
  assert.equal(D.baseFactorSnap(9), 1.6);
  assert.equal(D.baseFactorValues().length, 13);
  assert.ok(D.baseFactorIsValid(1.35));
  assert.ok(!D.baseFactorIsValid(1.33));
});

// ---------- Gewichtstrend [G2]/[G3] ----------

const w = (day, kg, ts = day + 'T12:00:00') => ({ logicalDate: day, kg, timestamp: ts });

test('Trend: Einzelmessung, gleichbleibendes Gewicht', () => {
  const s1 = D.trendSeries([w('2026-01-01', 80)]);
  assert.equal(s1.length, 1);
  assert.ok(close(s1[0].trendKg, 80));
  const s2 = D.trendSeries([w('2026-01-01', 80), w('2026-01-08', 80)]);
  assert.ok(close(s2[1].trendKg, 80));
});

test('Trend: Sprung und unregelmäßige Abstände [G2]', () => {
  // T0 = 80; nach 1 Tag bei 90: α = 0.1 → T1 = 81
  const s = D.trendSeries([w('2026-01-01', 80), w('2026-01-02', 90)]);
  assert.ok(close(s[1].trendKg, 81));
  // nach 10 Tagen: α = 1 − 0.9^10
  const s2 = D.trendSeries([w('2026-01-01', 80), w('2026-01-11', 90)]);
  const alpha = 1 - Math.pow(0.9, 10);
  assert.ok(close(s2[1].trendKg, 80 + alpha * 10));
});

test('Trend: mehrere Messungen am selben Tag werden gemittelt (Δ = 0 vermieden)', () => {
  const s = D.trendSeries([w('2026-01-01', 80), w('2026-01-01', 82, '2026-01-01T18:00:00'), w('2026-01-02', 84)]);
  assert.equal(s.length, 2);
  assert.ok(close(s[0].trendKg, 81)); // Mittel von 80 und 82
  assert.ok(close(s[1].trendKg, 81 + 0.1 * (84 - 81)));
});

test('trendAt: letzter Wert ≤ Tag, vor erster Messung gilt der erste Wert', () => {
  const s = D.trendSeries([w('2026-01-05', 80), w('2026-01-10', 82)]);
  assert.ok(close(D.trendAt('2026-01-01', s), 80)); // vor erster Messung
  assert.ok(close(D.trendAt('2026-01-07', s), 80));
  assert.ok(close(D.trendAt('2026-01-10', s), s[1].trendKg));
  assert.equal(D.trendAt('2026-01-10', []), null);
});

test('Wochenveränderung [G3]: (Trend heute − Trend vor 14 Tagen) / 2', () => {
  const measurements = [w('2026-01-01', 80), w('2026-01-15', 79), w('2026-01-29', 78)];
  const today = '2026-01-29';
  const series = D.trendSeries(measurements);
  const expected = (D.trendAt(today, series) - D.trendAt('2026-01-15', series)) / 2;
  assert.ok(close(D.weeklyChangeKg(today, measurements), expected));
  // Erste Messung nach today−14 → null
  assert.equal(D.weeklyChangeKg('2026-01-10', [w('2026-01-05', 80)]), null);
});

test('Gewichtsvalidierung D-82: Rundung auf 0,1, Bereich 30–300, Datum', () => {
  assert.equal(D.roundKg(79.64), 79.6);
  assert.equal(D.roundKg(29.96), 30.0);
  assert.equal(D.kgError(29.96), null); // nach Rundung gültig
  assert.equal(D.kgError(29.9), 'KG_OUT_OF_RANGE');
  assert.equal(D.kgError(300.06), 'KG_OUT_OF_RANGE'); // rundet auf 300,1
  assert.equal(D.kgError(null), 'KG_INVALID');
  assert.equal(D.weightDateError('2026-01-01', '2026-01-05', '2026-01-10'), 'DATE_BEFORE_START');
  assert.equal(D.weightDateError('2026-01-11', '2026-01-05', '2026-01-10'), 'DATE_IN_FUTURE');
  assert.equal(D.weightDateError('2026-01-07', '2026-01-05', '2026-01-10'), null);
});

// ---------- Tagesstatus [T2]/D-81 ----------

test('Tagesstatus wird abgeleitet, kein manueller Abschluss', () => {
  assert.equal(D.dayStatus(false, true, 2000, 1580), D.DayStatus.OPEN); // heute
  assert.equal(D.dayStatus(true, false, 0, 1580), D.DayStatus.OPEN); // vergangener Tag ohne Einträge
  assert.equal(D.dayStatus(true, true, 2000, 1580), D.DayStatus.CLOSED);
  assert.equal(D.dayStatus(true, true, 1580, 1580), D.DayStatus.CLOSED); // genau am Minimum gültig
  assert.equal(D.dayStatus(true, true, 1579, 1580), D.DayStatus.INVALID);
});

// ---------- DaySummaries, Woche, Kumuliert ----------

function demoState(overrides = {}) {
  return {
    profile: { sex: 'm', heightCm: 180, birthYear: 1996, createdDate: '2026-01-01' },
    settings: { startDate: '2026-01-01' },
    periods: [{ id: 'p1', validFrom: '2026-01-01', baseFactor: 1.2, targetDeficitKcal: 300 }],
    weights: [w('2026-01-01', 80)],
    intakeEntries: [],
    activityEntries: [],
    activityTypes: [],
    ...overrides,
  };
}

test('DaySummaries: Bilanz = Zufuhr − TDEE, Status abgeleitet [T5]', () => {
  const state = demoState({
    intakeEntries: [
      { id: 'i1', logicalDate: '2026-01-01', kcal: 2000, name: 'Essen', source: 'MANUAL' },
    ],
  });
  const days = D.computeDaySummaries(state, '2026-01-01', '2026-01-02', '2026-01-03');
  assert.equal(days.length, 2);
  const d1 = days[0];
  assert.equal(d1.intakeKcal, 2000);
  assert.equal(d1.tdee, Math.round(D.bmr('m', 80, 180, 30) * 1.2));
  assert.equal(d1.balance, d1.intakeKcal - d1.tdee);
  assert.equal(d1.status, D.DayStatus.CLOSED); // vergangener Tag mit Eintrag
  assert.equal(days[1].status, D.DayStatus.OPEN); // ohne Einträge
});

test('DaySummaries: ohne Profil/Starttag/Perioden/Gewicht leer (D-66)', () => {
  assert.deepEqual(D.computeDaySummaries(demoState({ profile: null }), '2026-01-01', '2026-01-02', '2026-01-03'), []);
  assert.deepEqual(D.computeDaySummaries(demoState({ weights: [] }), '2026-01-01', '2026-01-02', '2026-01-03'), []);
  assert.deepEqual(D.computeDaySummaries(demoState({ periods: [] }), '2026-01-01', '2026-01-02', '2026-01-03'), []);
});

test('DaySummaries: Aktivitäten rechnen mit BMR des Tages, excluded zählt nicht', () => {
  const state = demoState({
    activityTypes: [{ id: 't1', name: 'Gehen', met: 3.8 }],
    activityEntries: [
      { id: 'a1', logicalDate: '2026-01-01', typeId: 't1', durationMin: 60, excluded: false },
      { id: 'a2', logicalDate: '2026-01-01', typeId: 't1', durationMin: 60, excluded: true },
    ],
  });
  const days = D.computeDaySummaries(state, '2026-01-01', '2026-01-01', '2026-01-03');
  const bmrValue = D.bmr('m', 80, 180, 30);
  assert.ok(close(days[0].activityKcal, D.activityNetKcal(3.8, bmrValue, 60)));
});

test('Einstellungsperioden: vergangene Tage behalten alte Werte (D-8)', () => {
  const state = demoState({
    periods: [
      { id: 'p1', validFrom: '2026-01-01', baseFactor: 1.2, targetDeficitKcal: 300 },
      { id: 'p2', validFrom: '2026-01-10', baseFactor: 1.4, targetDeficitKcal: 500 },
    ],
  });
  const days = D.computeDaySummaries(state, '2026-01-05', '2026-01-12', '2026-01-13');
  assert.equal(days.find((d) => d.date === '2026-01-09').baseFactor, 1.2);
  assert.equal(days.find((d) => d.date === '2026-01-10').baseFactor, 1.4);
  assert.equal(days.find((d) => d.date === '2026-01-09').targetDeficit, 300);
  assert.equal(days.find((d) => d.date === '2026-01-12').targetDeficit, 500);
});

test('Wochenauswertung [T7]: min. 3 abgeschlossene Tage, "x von n"', () => {
  const state = demoState({
    intakeEntries: ['2026-01-05', '2026-01-06', '2026-01-07'].map((day, i) => ({
      id: 'i' + i, logicalDate: day, kcal: 2000, name: 'Essen', source: 'MANUAL',
    })),
  });
  const days = D.computeDaySummaries(state, '2026-01-05', '2026-01-11', '2026-01-12');
  const sum = D.summarizeWeek('2026-01-05', days, '2026-01-01', '2026-01-12');
  assert.equal(sum.closedDays, 3);
  assert.equal(sum.enoughData, true);
  assert.equal(sum.daysInWeek, 7);
  assert.equal(sum.sumBalance, days.filter((d) => d.status === 'CLOSED').reduce((s, d) => s + d.balance, 0));
  assert.equal(sum.avgBalance, Math.round(sum.sumBalance / 3));

  const few = D.summarizeWeek('2026-01-05', days.slice(0, 2), '2026-01-01', '2026-01-12');
  assert.equal(few.enoughData, false);
  assert.equal(few.avgBalance, null);
});

test('Kontrollbeispiel [T9]: Mo −150, Di −120, Mi +30 → ⌀ −80, Summe −240', () => {
  const days = [
    { date: '2026-01-05', status: 'CLOSED', balance: -150, targetDeficit: 300 },
    { date: '2026-01-06', status: 'CLOSED', balance: -120, targetDeficit: 300 },
    { date: '2026-01-07', status: 'CLOSED', balance: 30, targetDeficit: 300 },
  ];
  const sum = D.summarizeWeek('2026-01-05', days, '2026-01-01', '2026-01-11');
  assert.equal(sum.avgBalance, -80);
  assert.equal(sum.sumBalance, -240);
});

test('Kumulierte Bilanz [T8]: Soll/Ist/Differenz nur über CLOSED-Tage', () => {
  const days = [
    { date: '2026-01-05', status: 'CLOSED', balance: -150, targetDeficit: 300 },
    { date: '2026-01-06', status: 'CLOSED', balance: -120, targetDeficit: 300 },
    { date: '2026-01-07', status: 'OPEN', balance: 0, targetDeficit: 300 },
    { date: '2026-01-08', status: 'INVALID', balance: -900, targetDeficit: 300 },
  ];
  const c = D.cumulativeBalance(days);
  assert.equal(c.closedDays, 2);
  assert.equal(c.soll, -600);
  assert.equal(c.ist, -270);
  assert.equal(c.differenz, 330);
  assert.equal(c.avgBalance, -135);
  assert.deepEqual(D.cumulativeBalance([]), { closedDays: 0, soll: 0, ist: 0, differenz: 0, avgBalance: null });
});

// ---------- Prognose [G5]/D-21 ----------

test('Planprognose: Tage = ceil((Trend − Ziel) · 7700 / Defizit)', () => {
  const p = D.planForecast(80, 75, 500, '2026-01-01');
  assert.equal(p.type, 'onDate');
  assert.equal(p.days, Math.ceil((5 * 7700) / 500 - 1e-9));
  assert.equal(p.date, D.addDays('2026-01-01', p.days));
  assert.deepEqual(D.planForecast(75, 75, 500, '2026-01-01'), { type: 'reached' });
  assert.equal(D.planForecast(80, 75, 0, '2026-01-01'), null);
});

test('Ist-Prognose: Fenster 28 Tage, min. 7 CLOSED, Band über Standardfehler', () => {
  const summaries = [];
  for (let i = 1; i <= 10; i++) {
    summaries.push({ date: D.addDays('2026-01-31', -i), status: 'CLOSED', balance: -400 });
  }
  const a = D.actualForecast(summaries, 80, 75, '2026-01-31');
  assert.equal(a.type, 'range');
  // ⌀ −400, SD 0 → Band kollabiert auf einen Punkt
  assert.equal(a.mid, a.earliest);
  assert.equal(a.latest, a.mid);
  assert.equal(a.mid, D.addDays('2026-01-31', Math.ceil((5 * 7700) / 400 - 1e-9)));

  assert.equal(D.actualForecast(summaries.slice(0, 6), 80, 75, '2026-01-31').type, 'tooLittle');
  const positive = summaries.map((s) => ({ ...s, balance: 100 }));
  assert.equal(D.actualForecast(positive, 80, 75, '2026-01-31').type, 'notReachable');
  assert.equal(D.actualForecast(summaries, 74, 75, '2026-01-31').type, 'reached');
  // Nur Tage im Fenster [heute−28, heute−1] zählen
  const outside = [{ date: '2025-12-01', status: 'CLOSED', balance: -400 }];
  assert.equal(D.actualForecast(outside, 80, 75, '2026-01-31').type, 'tooLittle');
});

// ---------- Gamification [U5]/D-100 ----------

const s = (balance, status = 'CLOSED', targetDeficit = 300) => ({ status, balance, targetDeficit, date: '2026-01-05' });

test('Tagesziel und Kategorien [U5]', () => {
  assert.equal(D.isGoalReached(s(-300)), true); // −300 ≤ −0,8·300 = −240 und ≥ −500
  assert.equal(D.isGoalReached(s(-200)), false); // zu wenig Defizit
  assert.equal(D.isGoalReached(s(-600)), false); // extremes Defizit, keine Belohnung
  assert.equal(D.isGoalReached(s(-300, 'INVALID')), false);
  assert.equal(D.dayCategory(s(-300)), 'GOAL');
  assert.equal(D.dayCategory(s(-100)), 'SLIGHT_DEFICIT');
  assert.equal(D.dayCategory(s(0)), 'BALANCED');
  assert.equal(D.dayCategory(s(150)), 'SMALL_SURPLUS');
  assert.equal(D.dayCategory(s(500)), 'SURPLUS');
  assert.equal(D.dayCategory(s(-600)), 'VERY_LARGE_DEFICIT');
  assert.equal(D.dayCategory(s(0, 'INVALID')), 'INVALID');
  assert.equal(D.dayCategory(s(0, 'OPEN')), null);
});

test('Streak: endet gestern, INVALID zählt als erfasst, heute zählt nicht', () => {
  const today = '2026-01-10';
  const start = '2026-01-01';
  const mk = (day, status) => ({ date: day, status, balance: 0, targetDeficit: 300 });
  // laufende Serie: 08., 09. erfasst (09. INVALID zählt)
  const running = D.streak([mk('2026-01-08', 'CLOSED'), mk('2026-01-09', 'INVALID')], today, start);
  assert.deepEqual(running, { state: 'running', days: 2 });
  // wartend: gestern offen, vorgestern erfasst
  const waiting = D.streak([mk('2026-01-08', 'CLOSED')], today, start);
  assert.deepEqual(waiting, { state: 'waiting', days: 1 });
  // frisch: weder gestern noch vorgestern
  assert.deepEqual(D.streak([], today, start), { state: 'fresh', days: 0 });
  // keine Serie vor Start
  assert.deepEqual(D.streak([], '2026-01-01', start), { state: 'none', days: 0 });
});

test('Streak-Marken D-107', () => {
  assert.equal(D.nextMilestone(0), 3);
  assert.equal(D.nextMilestone(3), 7);
  assert.equal(D.nextMilestone(100), 200);
  assert.equal(D.nextMilestone(250), 300);
  assert.equal(D.previousMilestone(2), 0);
  assert.equal(D.previousMilestone(7), 7);
  assert.equal(D.previousMilestone(150), 100);
});

test('Wochenplaketten: gepflegt, leicht im Minus, Ziel-Tage', () => {
  const today = '2026-01-12';
  const start = '2026-01-01';
  const mk = (day, status, balance = -100) => ({ date: day, status, balance, targetDeficit: 300 });
  const summaries = [
    mk('2026-01-05', 'CLOSED'), mk('2026-01-06', 'CLOSED'), mk('2026-01-07', 'CLOSED'),
    mk('2026-01-08', 'CLOSED'), mk('2026-01-09', 'CLOSED'),
  ];
  assert.equal(D.isWeekTended(summaries, '2026-01-05', start, today), true); // 5 erfasste Tage bis gestern
  const weekSummary = { enoughData: true, avgBalance: -100 };
  const badges = D.weekBadges(summaries, weekSummary, '2026-01-05', start, today);
  assert.equal(badges.tended, true);
  assert.equal(badges.slightlyNegative, true); // ⌀ in [−500, 0)
  assert.equal(badges.goalDays, 0);
  const badWeek = D.weekBadges(summaries, { enoughData: true, avgBalance: -600 }, '2026-01-05', start, today);
  assert.equal(badWeek.slightlyNegative, false); // extremes Defizit wird nicht belohnt
});

// ---------- Getränke [I7]/D-78 ----------

test('Getränke-kcal und Klickmengen', () => {
  assert.equal(D.drinkKcal(0.33, 420), Math.round(0.33 * 420)); // 139
  assert.equal(D.drinkKcal(1.5, 430), 645);
  assert.equal(D.addDrinkLiters(0.5, 330), 0.83);
  assert.equal(D.addDrinkLiters(9.9, 500), 10); // Tagesobergrenze 10 l
  assert.equal(D.formatLiters(0.33), '0,33');
  assert.equal(D.formatLiters(0.5), '0,5');
  assert.equal(D.formatLiters(1), '1');
  assert.deepEqual(D.sanitizeDrinkAmounts([500, 20, 999]), [20, 500]);
  assert.deepEqual(D.sanitizeDrinkAmounts([]), [200, 330, 500]);
});

// ---------- Portionen, Erinnerungen, Hinweise ----------

test('Portionsfaktoren D-57', () => {
  assert.equal(D.portionFactor('small'), 0.75);
  assert.equal(D.portionFactor('medium'), 1.0);
  assert.equal(D.portionFactor('large'), 1.25);
  assert.equal(D.portionFactor('adjusted'), null);
  assert.equal(D.portionSnap(0.73), 0.75);
  assert.equal(D.portionFactorsValid(0.5, 2.0), true);
  assert.equal(D.portionFactorsValid(0.4, 1.25), false);
});

test('Gewichtserinnerung [G1]: fällig ab 2 Tagen', () => {
  assert.equal(D.weightReminderDueDays('2026-01-08', '2026-01-10', '2026-01-01'), 2);
  assert.equal(D.weightReminderDueDays('2026-01-09', '2026-01-10', '2026-01-01'), null);
  // ohne Messung zählt das Profil-Anlagedatum
  assert.equal(D.weightReminderDueDays(null, '2026-01-10', '2026-01-01'), 9);
});

test('Offene Vortage [N4]: Fenster 7 Tage ab Starttag', () => {
  const today = '2026-01-10';
  const summaries = [
    { date: '2026-01-08', status: 'OPEN' },
    { date: '2026-01-09', status: 'OPEN' },
    { date: '2026-01-10', status: 'OPEN' }, // heute zählt nicht
    { date: '2026-01-01', status: 'OPEN' }, // außerhalb des Fensters
    { date: '2026-01-07', status: 'CLOSED' },
  ];
  assert.deepEqual(D.openPastDays(summaries, today, '2026-01-01'), ['2026-01-08', '2026-01-09']);
  assert.deepEqual(D.openPastDays(summaries, today, '2026-01-09'), ['2026-01-09']);
});

test('Abend-Erinnerung D-79: 12:00–23:59 erlaubt', () => {
  assert.equal(D.eveningTimeAllowed('22:00'), true);
  assert.equal(D.eveningTimeAllowed('12:00'), true);
  assert.equal(D.eveningTimeAllowed('23:59'), true);
  assert.equal(D.eveningTimeAllowed('11:59'), false);
  assert.equal(D.eveningTimeAllowed('24:00'), false);
});

test('Eingabevalidierung: Einträge und Profil', () => {
  assert.equal(D.intakeEntryError('Quesadilla', 700), null);
  assert.equal(D.intakeEntryError('', 700), 'NAME_INVALID');
  assert.equal(D.intakeEntryError('x'.repeat(61), 700), 'NAME_INVALID');
  assert.equal(D.intakeEntryError('Essen', 0), 'KCAL_INVALID');
  assert.equal(D.intakeEntryError('Essen', 5001), 'KCAL_INVALID');
  assert.equal(D.profileError({ heightCm: 180, birthYear: 1996, sex: 'm' }, '2026-06-10'), null);
  assert.equal(D.profileError({ heightCm: 100, birthYear: 1996, sex: 'm' }, '2026-06-10'), 'HEIGHT_INVALID');
  assert.equal(D.profileError({ heightCm: 180, birthYear: 2020, sex: 'm' }, '2026-06-10'), 'BIRTHYEAR_INVALID'); // Alter < 14
  assert.equal(D.profileError({ heightCm: 180, birthYear: 1996, sex: 'x' }, '2026-06-10'), 'SEX_INVALID');
});

test('⌀-TDEE der letzten 14 Tage für die Slider-Obergrenze [E6]', () => {
  const today = '2026-01-15';
  const summaries = [
    { date: '2026-01-10', status: 'CLOSED', tdee: 2000 },
    { date: '2026-01-11', status: 'CLOSED', tdee: 2200 },
    { date: '2026-01-12', status: 'OPEN', tdee: 9999 }, // zählt nicht
    { date: '2025-12-20', status: 'CLOSED', tdee: 9999 }, // außerhalb
  ];
  assert.equal(D.avgTdeeLastDays(summaries, today), 2100);
  assert.equal(D.avgTdeeLastDays([], today), null);
});
