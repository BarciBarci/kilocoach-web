// App-Einstieg: Router, Bottom-Navigation, Dashboard, Tagescheck, Mehr-Menü,
// Abend-Erinnerung (Browser-Notification, Adaption von [N1]).
// Fachregeln aus dgi-ct/kilocoach (MIT, (c) 2026 dgi-ct).

import * as D from './domain.js';
import * as store from './store.js';
import { ctx, recompute, refresh, setRenderer, navigate, summaryOf, currentTrendKg, currentPeriod } from './ctx.js';
import { h, clear, fmtDate, fmtDateLong, fmtDateShort, fmtKcal, fmtKg, openModal, closeModal, confirmDialog, toast, errorText, download } from './ui.js';
import { renderIntakeScreen } from './screen-intake.js';
import { renderActivityScreen } from './screen-intake.js';
import { renderWeightScreen, renderWeekScreen } from './screen-weight.js';
import { renderSettingsScreen, renderOnboardingScreen } from './screen-settings.js';

// Versionsanzeige in der Fußzeile – hilft bei Fehlermeldungen zu erkennen,
// welche Version ein Browser tatsächlich läuft (Stichwort: Cache/alter Tab).
// Bei jedem Release hochzählen.
const APP_VERSION = '2026-12-21.6';

// ---------- Router ----------

function parseRoute() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, queryString] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(queryString ?? ''));
  const name = path.replace(/^\//, '') || 'today';
  return { name, params };
}

const ROUTES = {
  today: renderDashboard,
  day: renderDayScreen,
  intake: renderIntakeScreen,
  activity: renderActivityScreen,
  weight: renderWeightScreen,
  week: renderWeekScreen,
  settings: renderSettingsScreen,
  onboarding: renderOnboardingScreen,
  more: renderMoreScreen,
};

function render() {
  recompute();
  ctx.route = parseRoute();
  const screen = document.getElementById('screen');
  clear(screen);

  // Ohne Profil geht nur das Onboarding
  if (!ctx.state.profile && ctx.route.name !== 'onboarding') {
    navigate('#/onboarding');
    return;
  }
  if (ctx.state.profile && ctx.route.name === 'onboarding') {
    navigate('#/');
    return;
  }

  const renderFn = ROUTES[ctx.route.name] ?? renderDashboard;
  renderFn(screen, ctx);
  updateChrome();
}

function updateChrome() {
  const nav = document.getElementById('bottom-nav');
  const onboarding = !ctx.state.profile;
  nav.hidden = onboarding;
  const versionEl = document.getElementById('app-version');
  if (versionEl) versionEl.textContent = `Version ${APP_VERSION}`;
  const subtitle = document.getElementById('app-subtitle');
  if (onboarding) {
    subtitle.textContent = 'Einrichtung';
  } else {
    subtitle.textContent = fmtDateLong(ctx.today);
  }
  const map = { today: 'today', day: 'today', intake: 'intake', activity: 'activity', weight: 'weight', week: 'more', settings: 'more', more: 'more' };
  const active = map[ctx.route.name] ?? '';
  for (const a of nav.querySelectorAll('a')) {
    a.classList.toggle('active', a.dataset.nav === active);
  }
}

// ---------- Start ----------

setRenderer(render);
store.subscribe(() => refresh());
window.addEventListener('hashchange', render);
render();
startEveningReminder();

// ---------- Dashboard ----------

function renderDashboard(screen) {
  const s = ctx.state;
  const today = ctx.today;
  const summary = summaryOf(today);
  const period = currentPeriod();
  const trendKg = currentTrendKg();

  // Heutige Karte
  const todayCard = h('div', { class: 'card' },
    h('h2', {}, 'Heute'),
    summary ? h('div', {},
      h('div', { class: 'row' },
        h('span', { class: 'label' }, 'Status'),
        statusChip(summary.status),
      ),
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'Zufuhr'), h('span', { class: 'value' }, `${fmtKcal(summary.intakeKcal)} kcal`)),
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'Gesamtumsatz'), h('span', { class: 'value' }, `${fmtKcal(summary.tdee)} kcal`)),
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'davon Aktivität'), h('span', { class: 'value' }, `${fmtKcal(summary.activityKcal)} kcal`)),
      h('div', { class: 'row' },
        h('span', { class: 'label' }, 'Bilanz'),
        h('span', { class: `value ${summary.balance < 0 ? 'neg' : summary.balance > 0 ? 'pos' : ''}` }, `${fmtKcal(summary.balance, { sign: true })} kcal`),
      ),
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'Ziel-Defizit'), h('span', { class: 'value' }, `${fmtKcal(summary.targetDeficit)} kcal`)),
      summary.intakeKcal < summary.minIntake
        ? h('div', { class: 'hint' }, `Zufuhr unter der Mindestzufuhr (${fmtKcal(summary.minIntake)} kcal = Grundumsatz − 200). Der Tag wird als ungültig gezählt, sobald er vorbei ist.`)
        : null,
    ) : h('p', { class: 'muted' }, 'Noch keine Daten.'),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => navigate(`#/intake?day=${today}`) }, 'Essen erfassen'),
      h('button', { onclick: () => navigate(`#/day?day=${today}`) }, 'Tagescheck'),
    ),
  );

  // Gewichtskarte
  const weeklyChange = s.weights.length ? D.weeklyChangeKg(today, s.weights) : null;
  const lastMeasurement = [...s.weights].sort((a, b) => String(a.logicalDate).localeCompare(String(b.logicalDate))).pop();
  const dueDays = s.profile ? D.weightReminderDueDays(lastMeasurement?.logicalDate ?? null, today, s.profile.createdDate) : null;
  const weightCard = h('div', { class: 'card' },
    h('h2', {}, 'Gewicht'),
    trendKg != null
      ? h('div', {},
          h('div', { class: 'big-number' }, `${fmtKg(trendKg)} kg`),
          h('div', { class: 'muted' }, 'Trendgewicht'),
          weeklyChange != null
            ? h('div', { class: 'row' },
                h('span', { class: 'label' }, 'Veränderung pro Woche'),
                h('span', { class: `value ${weeklyChange < 0 ? 'neg' : weeklyChange > 0 ? 'pos' : ''}` }, `${weeklyChange > 0 ? '+' : ''}${fmtKg(weeklyChange)} kg`),
              )
            : null,
        )
      : h('p', { class: 'muted' }, 'Noch keine Gewichtsmessung.'),
    dueDays != null
      ? h('div', { class: 'hint neutral' }, `Letzte Wägung vor ${dueDays} Tagen. Etwa 3 Messungen pro Woche sind das Ziel.`)
      : null,
    h('div', { class: 'btn-row' },
      h('button', { onclick: () => navigate('#/weight') }, 'Gewicht eintragen'),
    ),
  );

  // Streak-Karte ([U5])
  const streakState = s.settings.startDate ? D.streak(ctx.days, today, s.settings.startDate) : { state: 'none', days: 0 };
  const streakCard = streakState.state === 'none' ? null : h('div', { class: 'card' },
    h('h2', {}, 'Serie'),
    h('div', { class: 'row' },
      h('span', {}, h('span', { class: 'streak-flame' }, '🔥'), ` ${streakState.days} ${streakState.days === 1 ? 'Tag' : 'Tage'}`),
      h('span', { class: 'muted' },
        streakState.state === 'running' ? 'läuft' : streakState.state === 'waiting' ? 'wartet auf Nachtrag' : 'noch keine',
      ),
    ),
    streakState.days > 0
      ? h('div', { class: 'muted small' }, `Nächste Marke: ${D.nextMilestone(streakState.days)} Tage`)
      : null,
  );

  // Wochenkarte "Diese Woche" (D-83)
  const monday = D.mondayOfWeek(today);
  const weekSummary = s.settings.startDate ? D.summarizeWeek(monday, ctx.days, s.settings.startDate, today) : null;
  const weekCard = weekSummary ? h('div', { class: 'card' },
    h('h2', {}, 'Diese Woche'),
    weekSummary.enoughData
      ? h('div', {},
          h('div', { class: 'kv-grid' },
            h('div', { class: 'kv' }, h('div', { class: 'k' }, '⌀ Bilanz'), h('div', { class: `v ${weekSummary.avgBalance < 0 ? 'neg' : 'pos'}` }, fmtKcal(weekSummary.avgBalance))),
            h('div', { class: 'kv' }, h('div', { class: 'k' }, 'Summe'), h('div', { class: `v ${weekSummary.sumBalance < 0 ? 'neg' : 'pos'}` }, fmtKcal(weekSummary.sumBalance))),
            h('div', { class: 'kv' }, h('div', { class: 'k' }, 'Tage'), h('div', { class: 'v' }, `${weekSummary.closedDays} von ${weekSummary.daysInWeek}`)),
          ),
          weekBadgesRow(monday, weekSummary),
        )
      : h('p', { class: 'muted' }, `Zu wenig Daten – ab 3 abgeschlossenen Tagen erscheint die Auswertung (${weekSummary.closedDays} von ${weekSummary.daysInWeek} Tagen).`),
    h('div', { class: 'btn-row' },
      h('button', { onclick: () => navigate(`#/week?monday=${monday}`) }, 'Wochenauswertung'),
    ),
  ) : null;

  // Kumulierte Bilanz [T8]
  const cumulative = D.cumulativeBalance(ctx.days);
  const cumulativeCard = cumulative.closedDays > 0 ? h('div', { class: 'card' },
    h('h2', {}, 'Seit Start'),
    h('div', { class: 'kv-grid' },
      h('div', { class: 'kv' }, h('div', { class: 'k' }, 'Soll'), h('div', { class: 'v neg' }, fmtKcal(cumulative.soll))),
      h('div', { class: 'kv' }, h('div', { class: 'k' }, 'Ist'), h('div', { class: `v ${cumulative.ist < 0 ? 'neg' : 'pos'}` }, fmtKcal(cumulative.ist))),
      h('div', { class: 'kv' }, h('div', { class: 'k' }, 'Differenz'), h('div', { class: `v ${cumulative.differenz > 0 ? 'pos' : 'neg'}` }, fmtKcal(cumulative.differenz, { sign: true }))),
    ),
    h('div', { class: 'row' },
      h('span', { class: 'label' }, `⌀ über ${cumulative.closedDays} abgeschlossene Tage`),
      h('span', { class: 'value' }, `${fmtKcal(cumulative.avgBalance)} kcal`),
    ),
    h('div', { class: 'muted small' }, 'Differenz = Ist − Soll. Positiv bedeutet: weniger Defizit als geplant.'),
  ) : null;

  // Offene Vortage [N4]
  const openDays = s.settings.startDate ? D.openPastDays(ctx.days, today, s.settings.startDate) : [];
  const openDaysCard = openDays.length > 0 ? h('div', { class: 'card' },
    h('h2', {}, 'Offene Tage'),
    h('p', { class: 'muted' }, 'Vergangene Tage ohne Eintrag:'),
    h('ul', { class: 'list' },
      openDays.map((day) => h('li', {},
        h('span', { class: 'item-main' }, fmtDateShort(day)),
        h('button', { class: 'small-btn', onclick: () => navigate(`#/day?day=${day}`) }, 'Nachtragen'),
      )),
    ),
  ) : null;

  // Export-Erinnerung: seit 30 Tagen kein Backup heruntergeladen (oder noch nie eins)
  const exportRef = s.profile ? Date.parse(`${s.profile.createdDate}T12:00:00`) : null;
  const exportDueDays = exportRef != null && Number.isFinite(exportRef) ? store.exportReminderDue(exportRef) : null;
  const neverExported = exportDueDays != null && store.lastExportAt() == null;
  const exportCard = exportDueDays != null ? h('div', { class: 'card' },
    h('h2', {}, 'Daten sichern'),
    h('p', { class: 'muted' },
      neverExported
        ? 'Noch kein Backup heruntergeladen. Deine Daten liegen nur in diesem Browser – sichere sie regelmäßig über Einstellungen → Daten.'
        : `Seit ${exportDueDays} Tagen kein Backup heruntergeladen. Deine Daten liegen nur in diesem Browser – sichere sie über Einstellungen → Daten.`,
    ),
    h('div', { class: 'btn-row' },
      h('button', { onclick: () => navigate('#/settings') }, 'Zu Export & Import'),
    ),
  ) : null;

  screen.append(
    ...[todayCard, weightCard, streakCard, weekCard, cumulativeCard, openDaysCard, exportCard].filter(Boolean),
  );
}

function weekBadgesRow(monday, weekSummary) {
  const badges = D.weekBadges(ctx.days, weekSummary, ctx.state.settings.startDate, ctx.today);
  const row = [];
  if (badges.tended) row.push(h('span', { class: 'badge' }, 'Woche gepflegt'));
  if (badges.slightlyNegative) row.push(h('span', { class: 'badge' }, 'Leicht im Minus'));
  if (badges.goalDays > 0) row.push(h('span', { class: 'badge neutral' }, `${badges.goalDays} Ziel-Tage`));
  return row.length ? h('div', { class: 'badge-row' }, row) : null;
}

function statusChip(status) {
  const map = {
    OPEN: ['chip-open', 'Offen'],
    CLOSED: ['chip-closed', 'Abgeschlossen'],
    INVALID: ['chip-invalid', 'Ungültig'],
  };
  const [cls, text] = map[status] ?? map.OPEN;
  return h('span', { class: `chip ${cls}` }, text);
}

const CATEGORY_LABEL = {
  GOAL: 'Ziel erreicht',
  SLIGHT_DEFICIT: 'Leicht im Minus',
  BALANCED: 'Ausgeglichen',
  SMALL_SURPLUS: 'Kleines Plus',
  SURPLUS: 'Plus',
  VERY_LARGE_DEFICIT: 'Sehr großes Defizit',
  INVALID: 'Ungültig',
};

// ---------- Tagescheck ----------

function renderDayScreen(screen, ctx) {
  const day = ctx.route.params.day ?? ctx.today;
  const s = ctx.state;
  const summary = summaryOf(day);
  const isFuture = day > ctx.today;
  const beforeStart = s.settings.startDate && day < s.settings.startDate;

  // Navigation
  const nav = h('div', { class: 'day-nav' },
    h('button', { onclick: () => navigate(`#/day?day=${D.addDays(day, -1)}`) }, '‹'),
    h('div', { class: 'day-label' },
      h('div', {}, fmtDateLong(day)),
      h('div', { class: 'muted small' }, day === ctx.today ? 'Heute' : ''),
    ),
    h('button', { onclick: () => navigate(`#/day?day=${D.addDays(day, 1)}`) }, '›'),
  );

  if (beforeStart) {
    screen.append(nav, h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Der Tag liegt vor dem Starttag.')));
    return;
  }

  const entries = s.intakeEntries.filter((e) => e.logicalDate === day);
  const activities = s.activityEntries.filter((e) => e.logicalDate === day);

  // Statuszeile statt Abschluss-Knopf (D-81)
  const statusCard = h('div', { class: 'card' },
    h('div', { class: 'row' },
      h('span', { class: 'label' }, 'Status'),
      summary ? statusChip(summary.status) : h('span', { class: 'muted' }, '–'),
    ),
    summary ? h('div', {},
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'Zufuhr'), h('span', { class: 'value' }, `${fmtKcal(summary.intakeKcal)} kcal`)),
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'Gesamtumsatz'), h('span', { class: 'value' }, `${fmtKcal(summary.tdee)} kcal`)),
      h('div', { class: 'row' },
        h('span', { class: 'label' }, 'Bilanz'),
        h('span', { class: `value ${summary.balance < 0 ? 'neg' : summary.balance > 0 ? 'pos' : ''}` }, `${fmtKcal(summary.balance, { sign: true })} kcal`),
      ),
      h('div', { class: 'row' }, h('span', { class: 'label' }, 'Mindestzufuhr'), h('span', { class: 'value' }, `${fmtKcal(summary.minIntake)} kcal`)),
      summary.status === D.DayStatus.INVALID
        ? h('div', { class: 'hint' }, 'Zufuhr unter der Mindestzufuhr – der Tag zählt nicht in der Statistik.')
        : null,
      summary.status === D.DayStatus.OPEN && day < ctx.today
        ? h('div', { class: 'hint neutral' }, 'Noch kein Eintrag – der Tag ist offen. Mit dem ersten Nachtrag wird er automatisch abgeschlossen.')
        : null,
      isFuture ? h('div', { class: 'hint neutral' }, 'Zukunftstag – Einträge sind möglich, der Status bleibt offen.') : null,
    ) : h('p', { class: 'muted' }, 'Keine Tageswerte verfügbar.'),
  );

  // Zufuhr-Einträge
  const intakeCard = h('div', { class: 'card' },
    h('h2', {}, 'Zufuhr'),
    entries.length === 0
      ? h('p', { class: 'muted' }, 'Noch keine Einträge.')
      : h('ul', { class: 'list' }, entries
          .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))
          .map((e) => h('li', {},
            h('div', { class: 'item-main' },
              h('div', { class: 'item-name' }, e.name, sourceBadge(e.source)),
              e.source === 'DRINK' && e.liters != null
                ? h('div', { class: 'item-sub' }, `${D.formatLiters(e.liters)} l`)
                : null,
            ),
            h('span', { class: 'item-kcal' }, `${fmtKcal(e.kcal)} kcal`),
            h('div', { class: 'item-actions' },
              h('button', { class: 'small-btn', onclick: () => editIntakeEntry(e) }, 'Edit'),
              h('button', { class: 'small-btn danger', onclick: () => confirmDialog('Eintrag löschen', `„${e.name}" wirklich löschen?`, () => {
                try {
                  store.deleteIntakeEntry(e.id);
                  toast('Eintrag gelöscht.');
                } catch (err) {
                  toast(errorText(err), { error: true });
                }
              }, { confirmLabel: 'Löschen', danger: true }) }, 'Del'),
            ),
          ))),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => navigate(`#/intake?day=${day}`) }, 'Eintrag hinzufügen'),
    ),
  );

  // Getränke mit Klickzählern (D-101)
  const drinkTypes = s.drinkTypes.filter((t) => {
    const hasEntry = entries.some((e) => e.source === 'DRINK' && e.drinkTypeId === t.id);
    return t.favorite || hasEntry;
  });
  const drinksCard = h('div', { class: 'card' },
    h('h2', {}, 'Getränke'),
    drinkTypes.length === 0
      ? h('p', { class: 'muted' }, 'Keine Getränkearten angelegt (Einstellungen → Getränke).')
      : drinkTypes.map((t) => {
          const entry = entries.find((e) => e.source === 'DRINK' && e.drinkTypeId === t.id);
          const liters = entry?.liters ?? 0;
          return h('div', { class: 'drink-row' },
            h('span', { class: 'drink-name' }, t.name),
            h('div', { class: 'drink-amounts' },
              t.amountsMl.map((ml) => h('button', {
                class: 'small-btn',
                title: `${ml} ml hinzufügen`,
                onclick: () => {
                  try {
                    store.tapDrink(t.id, ml, day);
                  } catch (err) {
                    toast(errorText(err), { error: true });
                  }
                },
              }, `+${D.formatLiters(ml / 1000)}`)),
            ),
            h('span', { class: 'drink-total' },
              liters > 0 ? `${D.formatLiters(liters)} l · ${fmtKcal(entry.kcal)} kcal` : '–',
            ),
          );
        }),
    h('div', { class: 'muted small' }, 'Tippen addiert die Menge; die kcal ergeben sich aus Litern × kcal/l.'),
  );

  // Aktivitäten
  const typesById = new Map(s.activityTypes.map((t) => [t.id, t]));
  const activityCard = h('div', { class: 'card' },
    h('h2', {}, 'Aktivitäten'),
    activities.length === 0
      ? h('p', { class: 'muted' }, 'Keine Aktivitäten.')
      : h('ul', { class: 'list' }, activities.map((e) => {
          const type = typesById.get(e.typeId);
          const kcal = summary && type?.met != null ? D.activityNetKcal(type.met, summary.bmr, e.durationMin) : 0;
          return h('li', {},
            h('div', { class: 'item-main' },
              h('div', { class: 'item-name' }, type?.name ?? 'Unbekannt', e.excluded ? h('span', { class: 'source-badge' }, 'ausgeschlossen') : null),
              h('div', { class: 'item-sub' }, `${e.durationMin} min`),
            ),
            h('span', { class: 'item-kcal' }, `${fmtKcal(kcal)} kcal`),
            h('div', { class: 'item-actions' },
              h('button', { class: 'small-btn', onclick: () => toggleExcluded(e) }, e.excluded ? 'Einbeziehen' : 'Ausschließen'),
              h('button', { class: 'small-btn danger', onclick: () => confirmDialog('Aktivität löschen', 'Eintrag wirklich löschen?', () => {
                store.deleteActivityEntry(e.id);
                toast('Aktivität gelöscht.');
              }, { confirmLabel: 'Löschen', danger: true }) }, 'Del'),
            ),
          );
        })),
    h('div', { class: 'btn-row' },
      h('button', { onclick: () => navigate(`#/activity?day=${day}`) }, 'Aktivität hinzufügen'),
    ),
  );

  screen.append(nav, statusCard, intakeCard, drinksCard, activityCard);
}

function sourceBadge(source) {
  const map = { DISH: 'Gericht', PHOTO_AI: 'Foto-KI', BARCODE: 'Barcode', DRINK: 'Getränk' };
  return map[source] ? h('span', { class: 'source-badge' }, map[source]) : null;
}

function editIntakeEntry(entry) {
  const nameInput = h('input', { value: entry.name, maxlength: '60' });
  const kcalInput = h('input', { type: 'number', value: String(entry.kcal), min: '1', max: '5000' });
  const content = h('div', {},
    h('label', { class: 'field' }, h('span', {}, 'Name'), nameInput),
    h('label', { class: 'field' }, h('span', {}, 'kcal'), kcalInput),
    h('div', { class: 'btn-row' },
      h('button', { class: 'primary', onclick: () => {
        try {
          store.saveIntakeEntry({ ...entry, name: nameInput.value, kcal: Number(kcalInput.value) });
          closeModal();
          toast('Eintrag aktualisiert.');
        } catch (err) {
          toast(errorText(err), { error: true });
        }
      } }, 'Speichern'),
    ),
  );
  openModal('Eintrag bearbeiten', content);
}

function toggleExcluded(entry) {
  try {
    store.saveActivityEntry({ ...entry, excluded: !entry.excluded });
  } catch (err) {
    toast(errorText(err), { error: true });
  }
}

// ---------- Mehr-Menü ----------

function renderMoreScreen(screen) {
  const monday = D.mondayOfWeek(ctx.today);
  const list = h('div', { class: 'menu-list' },
    h('a', { href: `#/week?monday=${monday}` }, 'Wochenauswertung', h('span', { class: 'sub' }, '⌀ Bilanz, Summe, Plaketten der Woche')),
    h('a', { href: `#/day?day=${ctx.today}` }, 'Tagescheck', h('span', { class: 'sub' }, 'Tagesübersicht, Getränke, Aktivitäten')),
    h('a', { href: '#/weight' }, 'Gewicht & Prognose', h('span', { class: 'sub' }, 'Trend, Diagramm, Zielgewicht-Prognose')),
    h('a', { href: '#/settings' }, 'Einstellungen', h('span', { class: 'sub' }, 'Profil, Zielmarke, Getränke, Daten, Export/Import')),
  );
  screen.append(h('div', { class: 'card' }, h('h2', {}, 'Mehr'), list));
}

// ---------- Abend-Erinnerung [N1] (Browser-Adaption) ----------
// Wie im Original zur eingestellten Uhrzeit (Standard 22:00, erlaubt 12:00–23:59),
// als reine Erinnerung ohne Statusprüfung (D-81). Einschränkung: nur solange die
// App im Browser geöffnet ist (kein Service-Worker-Push auf GitHub Pages).

function startEveningReminder() {
  const LAST_NOTIFIED_KEY = 'kilocoach-web-last-evening-notified';
  setInterval(() => {
    try {
      const s = store.getState();
      if (!s.profile || !s.settings.eveningReminderEnabled) return;
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const now = new Date();
      const [hh, mm] = (s.settings.eveningReminderTime || D.EVENING_TIME_DEFAULT).split(':').map(Number);
      const minutesNow = now.getHours() * 60 + now.getMinutes();
      const minutesTarget = hh * 60 + mm;
      // Fenster: eingestellte Zeit bis 10 Minuten danach ([N1]: ±10 min genügen)
      if (minutesNow < minutesTarget || minutesNow > minutesTarget + 10) return;
      const today = D.logicalDayOf(now);
      if (localStorage.getItem(LAST_NOTIFIED_KEY) === today) return;
      localStorage.setItem(LAST_NOTIFIED_KEY, today);
      const notification = new Notification('Kilocoach', {
        body: 'Hast du heute alles eingetragen?',
        tag: 'kilocoach-evening',
      });
      notification.onclick = () => {
        window.focus();
        navigate(`#/day?day=${today}`);
        notification.close();
      };
    } catch {
      // Benachrichtigungen nicht verfügbar – ignorieren
    }
  }, 30000);
}
