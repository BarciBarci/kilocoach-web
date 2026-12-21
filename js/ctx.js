// Gemeinsamer App-Kontext: Zustand, berechnete Tage, Navigation, Refresh.
// Getrennt von app.js, damit Screen-Module ohne zirkuläre Import-Probleme darauf zugreifen.

import * as D from './domain.js';
import * as store from './store.js';

export const ctx = {
  state: null,
  today: null,
  days: [], // DaySummaries vom Starttag bis heute
  dayMap: new Map(),
  route: { name: 'today', params: {} },
};

export function recompute() {
  ctx.state = store.getState();
  ctx.today = D.logicalDayOf();
  const start = ctx.state.settings.startDate;
  ctx.days = start && ctx.state.profile
    ? D.computeDaySummaries(ctx.state, start, ctx.today, ctx.today)
    : [];
  ctx.dayMap = new Map(ctx.days.map((d) => [d.date, d]));
}

export function navigate(hash) {
  if (location.hash === hash) refresh();
  else location.hash = hash;
}

let renderFn = null;

export function setRenderer(fn) {
  renderFn = fn;
}

export function refresh() {
  recompute();
  renderFn?.();
}

/** DaySummary eines Tages oder null (vor Starttag / in der Zukunft). */
export function summaryOf(day) {
  return ctx.dayMap.get(day) ?? null;
}

/** Trendgewicht heute (letzter Trendwert) oder null. */
export function currentTrendKg() {
  if (ctx.state.weights.length === 0) return null;
  const series = D.trendSeries(ctx.state.weights);
  return D.trendAt(ctx.today, series);
}

/** Aktuelle Einstellungsperiode (gültig heute). */
export function currentPeriod() {
  return D.settingsAt(ctx.today, ctx.state.periods);
}
