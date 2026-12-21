// Screens „Gewicht“ (Messungen, Trend, Chart, Prognose [G5]) und „Woche“ ([T7], Plaketten [U5]).
// Fachregeln aus dgi-ct/kilocoach (MIT, (c) 2026 dgi-ct).
// Die Linie „erwartet laut Bilanz“ und der Kalibrierungsvorschlag sind im Original entfallen (D-83).

import * as D from './domain.js';
import * as store from './store.js';
import { ctx, navigate, summaryOf, currentTrendKg } from './ctx.js';
import { h, clear, fmtDate, fmtDateLong, fmtDateShort, fmtKcal, fmtKg, openModal, closeModal, confirmDialog, toast, errorText } from './ui.js';
import { drawWeightChart } from './chart.js';

// ---------- Gewicht ----------

export function renderWeightScreen(screen) {
  const s = ctx.state;
  const today = ctx.today;
  const trendKg = currentTrendKg();
  const weeklyChange = s.weights.length ? D.weeklyChangeKg(today, s.weights) : null;
  const series = s.weights.length ? D.trendSeries(s.weights) : [];

  // Hauptzahl
  const mainCard = h('div', { class: 'card' },
    h('h2', {}, 'Trendgewicht'),
    trendKg != null
      ? h('div', {},
          h('div', { class: 'big-number' }, `${fmtKg(trendKg)} kg`),
          weeklyChange != null
            ? h('div', { class: 'row' },
                h('span', { class: 'label' }, 'Veränderung pro Woche'),
                h('span', { class: `value ${weeklyChange < 0 ? 'neg' : weeklyChange > 0 ? 'pos' : ''}` },
                  `${weeklyChange > 0 ? '+' : ''}${fmtKg(weeklyChange)} kg`),
              )
            : h('div', { class: 'muted small' }, 'Wochenveränderung ab 14 Tagen Historie.'),
        )
      : h('p', { class: 'muted' }, 'Noch keine Messung.'),
    s.settings.targetWeightKg != null
      ? h('div', { class: 'row' }, h('span', { class: 'label' }, 'Zielgewicht'), h('span', { class: 'value' }, `${fmtKg(s.settings.targetWeightKg)} kg`))
      : null,
  );

  // Neue Messung (D-82: 30,0–300,0 kg nach Rundung auf 0,1; Datum Starttag..heute)
  const kgInput = h('input', { type: 'number', step: '0.1', min: '30', max: '300', placeholder: 'z. B. 79,6' });
  const dayInput = h('input', { type: 'date', value: today, min: s.settings.startDate ?? undefined, max: today });
  const addCard = h('div', { class: 'card' },
    h('h2', {}, 'Messung eintragen'),
    h('div', { class: 'form-grid' },
      h('label', { class: 'field' }, h('span', {}, 'Gewicht in kg'), kgInput),
      h('label', { class: 'field' }, h('span', {}, 'Tag'), dayInput),
    ),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.saveWeight(dayInput.value, Number(kgInput.value.replace(',', '.')));
          toast('Messung gespeichert.');
          kgInput.value = '';
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Speichern'),
    ),
    h('div', { class: 'muted small' }, 'Am Starttag ersetzt eine neue Eingabe die Startmessung.'),
  );

  // Chart mit Bereichswahl
  const rangeButtons = h('div', { class: 'btn-row' });
  const canvas = h('canvas', { class: 'chart' });
  let currentRange = 90;
  function redrawChart() {
    drawWeightChart(canvas, {
      measurements: s.weights,
      series,
      targetKg: s.settings.targetWeightKg,
      today,
      rangeDays: currentRange,
    });
    for (const btn of rangeButtons.children) {
      btn.classList.toggle('primary', Number(btn.dataset.range) === currentRange);
    }
  }
  for (const [label, days] of [['30 Tage', 30], ['90 Tage', 90], ['Alle', null]]) {
    rangeButtons.append(h('button', {
      class: 'small-btn',
      dataset: { range: String(days ?? 0) },
      onclick: () => {
        currentRange = days ?? 3650;
        redrawChart();
      },
    }, label));
  }
  const chartCard = h('div', { class: 'card' },
    h('h2', {}, 'Verlauf'),
    h('div', { class: 'chart-wrap' }, canvas),
    h('div', { class: 'chart-legend' },
      h('span', {}, h('span', { class: 'legend-dot', style: 'background:#1b5e20' }), 'Messungen'),
      h('span', {}, h('span', { class: 'legend-line', style: 'background:#1b5e20' }), 'Trend'),
      s.settings.targetWeightKg != null
        ? h('span', {}, h('span', { class: 'legend-line', style: 'background:#e65100' }), 'Zielgewicht')
        : null,
    ),
    rangeButtons,
  );

  // Prognose [G5] – beide Ebenen als Schätzung gekennzeichnet
  const prognosisCard = renderPrognosisCard(s, trendKg, today);

  // Messungsliste
  const measurements = [...s.weights].sort((a, b) => String(b.logicalDate).localeCompare(String(a.logicalDate)) || String(b.timestamp).localeCompare(String(a.timestamp)));
  const listCard = h('div', { class: 'card' },
    h('h2', {}, 'Messungen'),
    measurements.length === 0
      ? h('p', { class: 'muted' }, 'Noch keine Messungen.')
      : h('ul', { class: 'list' }, measurements.map((m) => h('li', {},
          h('div', { class: 'item-main' },
            h('div', { class: 'item-name' }, fmtDateShort(m.logicalDate), m.logicalDate === s.settings.startDate ? h('span', { class: 'source-badge' }, 'Start') : null),
          ),
          h('span', { class: 'item-kcal' }, `${fmtKg(m.kg)} kg`),
          h('div', { class: 'item-actions' },
            h('button', { class: 'small-btn', onclick: () => editWeightDialog(m) }, 'Edit'),
            m.logicalDate === s.settings.startDate
              ? null
              : h('button', { class: 'small-btn danger', onclick: () => confirmDialog('Messung löschen', `${fmtKg(m.kg)} kg am ${fmtDate(m.logicalDate)} löschen?`, () => {
                  try {
                    store.deleteWeight(m.id);
                    toast('Messung gelöscht.');
                  } catch (err) {
                    toast(errorText(err), { error: true });
                  }
                }, { confirmLabel: 'Löschen', danger: true }) }, 'Del'),
          ),
        ))),
  );

  screen.append(mainCard, addCard, chartCard, prognosisCard, listCard);

  // Chart nach dem Einhängen in den DOM zeichnen (clientWidth verfügbar)
  requestAnimationFrame(redrawChart);
}

function editWeightDialog(measurement) {
  // D-82: Bearbeiten ändert nur das Gewicht, der Tag bleibt (schreibgeschützt angezeigt)
  const kgInput = h('input', { type: 'number', step: '0.1', value: String(measurement.kg), min: '30', max: '300' });
  const content = h('div', {},
    h('p', { class: 'muted' }, `Tag: ${fmtDate(measurement.logicalDate)} (unveränderlich)`),
    h('label', { class: 'field' }, h('span', {}, 'Gewicht in kg'), kgInput),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.saveWeight(measurement.logicalDate, Number(kgInput.value.replace(',', '.')), measurement.id);
          closeModal();
          toast('Messung aktualisiert.');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Speichern'),
    ),
  );
  openModal('Messung bearbeiten', content);
}

function renderPrognosisCard(s, trendKg, today) {
  const card = h('div', { class: 'card' }, h('h2', {}, 'Prognose'));
  if (trendKg == null) {
    card.append(h('p', { class: 'muted' }, 'Ohne Gewichtsmessung keine Prognose.'));
    return card;
  }
  if (s.settings.targetWeightKg == null) {
    card.append(
      h('p', { class: 'muted' }, 'Kein Zielgewicht gesetzt.'),
      h('div', { class: 'btn-row' }, h('button', { onclick: () => navigate('#/settings') }, 'Zielgewicht in den Einstellungen')),
    );
    return card;
  }
  const target = s.settings.targetWeightKg;
  const period = D.settingsAt(today, s.periods);
  const plan = period ? D.planForecast(trendKg, target, period.targetDeficitKcal, today) : null;
  const actual = D.actualForecast(ctx.days, trendKg, target, today);

  const rows = [];
  if (plan?.type === 'reached' || actual.type === 'reached') {
    rows.push(h('p', {}, 'Zielgewicht bereits erreicht.'));
  } else {
    if (plan?.type === 'onDate') {
      rows.push(h('div', { class: 'row' },
        h('span', { class: 'label' }, 'Plan (aus Ziel-Defizit)'),
        h('span', { class: 'value' }, fmtDate(plan.date)),
      ));
    }
    if (actual.type === 'range') {
      rows.push(h('div', { class: 'row' },
        h('span', { class: 'label' }, 'Ist (aus Bilanz der letzten 28 Tage)'),
        h('span', { class: 'value' },
          actual.latest
            ? `${fmtDate(actual.earliest)} – ${fmtDate(actual.latest)}`
            : `frühestens ${fmtDate(actual.earliest)}`,
        ),
      ));
      rows.push(h('div', { class: 'row' },
        h('span', { class: 'label' }, 'Mittleres Datum'),
        h('span', { class: 'value' }, fmtDate(actual.mid)),
      ));
    } else if (actual.type === 'tooLittle') {
      rows.push(h('p', { class: 'muted' }, 'Ist-Prognose: zu wenig abgeschlossene Tage in den letzten 28 Tagen (mind. 7 nötig).'));
    } else if (actual.type === 'notReachable') {
      rows.push(h('p', { class: 'muted' }, 'Ist-Prognose: Die durchschnittliche Bilanz der letzten 28 Tage ist nicht negativ – das Ziel ist so nicht erreichbar.'));
    }
  }
  card.append(...rows, h('div', { class: 'estimate-hint' }, 'Beide Prognosen sind Schätzungen.'));
  return card;
}

// ---------- Woche ----------

export function renderWeekScreen(screen) {
  const s = ctx.state;
  const today = ctx.today;
  const startDate = s.settings.startDate;
  if (!startDate) {
    screen.append(h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Noch kein Starttag gesetzt.')));
    return;
  }
  const monday = ctx.route.params.monday ?? D.mondayOfWeek(today);
  const weekEnd = D.addDays(monday, 6);
  const { week, year } = D.isoWeek(monday);
  const weekSummary = D.summarizeWeek(monday, ctx.days, startDate, today);
  const badges = D.weekBadges(ctx.days, weekSummary, monday, startDate, today);
  const weekNumber = D.weekNumberSinceStart(startDate, monday);

  const nav = h('div', { class: 'day-nav' },
    h('button', { onclick: () => navigate(`#/week?monday=${D.addDays(monday, -7)}`) }, '‹'),
    h('div', { class: 'day-label' },
      h('div', {}, `KW ${week}/${year} · Woche ${weekNumber}`),
      h('div', { class: 'muted small' }, `${fmtDate(monday)} – ${fmtDate(weekEnd)}`),
    ),
    h('button', { onclick: () => navigate(`#/week?monday=${D.addDays(monday, 7)}`) }, '›'),
  );

  const summaryCard = h('div', { class: 'card' },
    h('h2', {}, 'Auswertung'),
    weekSummary.enoughData
      ? h('div', {},
          h('div', { class: 'kv-grid' },
            h('div', { class: 'kv' }, h('div', { class: 'k' }, '⌀ Tagesbilanz'), h('div', { class: `v ${weekSummary.avgBalance < 0 ? 'neg' : 'pos'}` }, `${fmtKcal(weekSummary.avgBalance)} kcal`)),
            h('div', { class: 'kv' }, h('div', { class: 'k' }, 'Summe'), h('div', { class: `v ${weekSummary.sumBalance < 0 ? 'neg' : 'pos'}` }, `${fmtKcal(weekSummary.sumBalance)} kcal`)),
            h('div', { class: 'kv' }, h('div', { class: 'k' }, 'Erfasst'), h('div', { class: 'v' }, `${weekSummary.closedDays} von ${weekSummary.daysInWeek}`)),
          ),
          h('div', { class: 'badge-row' },
            badges.tended ? h('span', { class: 'badge' }, 'Woche gepflegt') : null,
            badges.slightlyNegative ? h('span', { class: 'badge' }, 'Leicht im Minus') : null,
            badges.goalDays > 0 ? h('span', { class: 'badge neutral' }, `${badges.goalDays} Ziel-${badges.goalDays === 1 ? 'Tag' : 'Tage'}`) : null,
          ),
        )
      : h('p', { class: 'muted' }, `Zu wenig Daten – die Auswertung erscheint ab 3 abgeschlossenen Tagen (${weekSummary.closedDays} von ${weekSummary.daysInWeek}).`),
  );

  // Tage der Woche
  const days = D.daysInWeek(monday, startDate);
  const dayList = h('ul', { class: 'list' }, days.map((day) => {
    const summary = summaryOf(day);
    const category = summary ? D.dayCategory(summary) : null;
    const isFuture = day > today;
    return h('li', {},
      h('button', {
        class: 'item-main',
        style: 'text-align:left;border:none;background:none;padding:0;flex:1',
        onclick: () => navigate(`#/day?day=${day}`),
      },
        h('div', { class: 'item-name' }, fmtDateShort(day), isFuture ? h('span', { class: 'muted small' }, ' (Zukunft)') : null),
        h('div', { class: 'item-sub' },
          summary ? `${fmtKcal(summary.intakeKcal)} / ${fmtKcal(summary.tdee)} kcal` : '–',
        ),
      ),
      summary && !isFuture
        ? h('span', { class: `value ${summary.balance < 0 ? 'neg' : summary.balance > 0 ? 'pos' : ''}` }, `${fmtKcal(summary.balance, { sign: true })}`)
        : h('span', { class: 'muted' }, '–'),
      category
        ? h('span', { class: `chip cat-${category}` }, {
            GOAL: 'Ziel', SLIGHT_DEFICIT: '−', BALANCED: '0', SMALL_SURPLUS: '+',
            SURPLUS: '++', VERY_LARGE_DEFICIT: '!!', INVALID: 'ungültig',
          }[category])
        : null,
    );
  }));

  const daysCard = h('div', { class: 'card' },
    h('h2', {}, 'Tage'),
    h('p', { class: 'muted small' }, 'Zufuhr / Gesamtumsatz, Bilanz und Tageskategorie. Tippen öffnet den Tag.'),
    dayList,
  );

  screen.append(nav, summaryCard, daysCard);
}
