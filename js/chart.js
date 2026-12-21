// Gewichtschart auf Canvas: Rohmessungen als Punkte, Trend als Linie, optionale Zielgewicht-Linie.
// Vorbild: WeightChartData.kt/WeightChartSection.kt aus dem Original (Rohpunkte + Trendlinie,
// Nice-Achse, höchstens 5 X-Ticks). Die Linie „erwartet laut Bilanz" ist im Original entfallen (D-83).

import * as D from './domain.js';
import { fmtDateShort, fmtKg } from './ui.js';

const MAX_X_LABELS = 5;

function epochDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function dayFromEpoch(e) {
  const t = new Date(e * 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** „Nice" Y-Achse: ca. 5 Ticks über den Wertebereich. */
function niceAxis(min, max) {
  if (min === max) {
    min -= 0.5;
    max += 0.5;
  }
  const span = max - min;
  const stepCandidates = [0.1, 0.2, 0.5, 1, 2, 5, 10];
  const rawStep = span / 4;
  const step = stepCandidates.find((s) => s >= rawStep) ?? 10;
  const niceMin = Math.floor(min / step) * step;
  const niceMax = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = niceMin; v <= niceMax + 1e-9; v += step) ticks.push(Math.round(v * 10) / 10);
  return { min: niceMin, max: niceMax, ticks };
}

/**
 * Zeichnet den Chart in ein Canvas.
 * measurements: [{logicalDate, kg, timestamp}]
 * series: Trendpunkte [{date, trendKg}] (über die ganze Historie berechnet)
 * targetKg: optionale Zielgewicht-Linie
 * rangeDays: Fenster in Tagen bis heute (null = alle)
 */
export function drawWeightChart(canvas, { measurements, series, targetKg = null, today, rangeDays = 90 }) {
  const dpr = window.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth || 600;
  const cssHeight = 220;
  canvas.width = cssWidth * dpr;
  canvas.height = cssHeight * dpr;
  canvas.style.height = `${cssHeight}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const start = rangeDays ? D.addDays(today, -(rangeDays - 1)) : measurements.map((m) => m.logicalDate).sort()[0] ?? today;
  const inRange = measurements.filter((m) => m.logicalDate >= start && m.logicalDate <= today);
  if (inRange.length === 0) {
    ctx.fillStyle = '#616161';
    ctx.font = '13px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('Keine Messungen im Zeitraum', cssWidth / 2, cssHeight / 2);
    return;
  }

  const padL = 44;
  const padR = 12;
  const padT = 12;
  const padB = 28;
  const plotW = cssWidth - padL - padR;
  const plotH = cssHeight - padT - padB;

  const xMin = epochDay(start);
  const xMax = Math.max(epochDay(today), xMin + 1);
  const trendInRange = series.filter((p) => p.date >= start && p.date <= today);
  const leading = series.find((p) => p.date < start);
  const trendPoints = [
    ...(leading ? [{ date: start, trendKg: D.trendAt(start, series) }] : []),
    ...trendInRange,
  ];

  const ys = [
    ...inRange.map((m) => m.kg),
    ...trendPoints.map((p) => p.trendKg),
    ...(targetKg != null ? [targetKg] : []),
  ];
  const axis = niceAxis(Math.min(...ys), Math.max(...ys));

  const x = (day) => padL + ((epochDay(day) - xMin) / (xMax - xMin)) * plotW;
  const y = (kg) => padT + (1 - (kg - axis.min) / (axis.max - axis.min)) * plotH;

  // Gitter und Y-Beschriftung
  ctx.strokeStyle = '#eeeeee';
  ctx.fillStyle = '#616161';
  ctx.font = '11px system-ui';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1;
  for (const tick of axis.ticks) {
    const yy = y(tick);
    ctx.beginPath();
    ctx.moveTo(padL, yy);
    ctx.lineTo(cssWidth - padR, yy);
    ctx.stroke();
    ctx.fillText(fmtKg(tick), padL - 6, yy + 4);
  }

  // X-Ticks (höchstens 5, rechts verankert)
  const span = xMax - xMin;
  const step = Math.max(1, Math.ceil(span / (MAX_X_LABELS - 1)));
  ctx.textAlign = 'center';
  for (let e = xMax; e >= xMin; e -= step) {
    const label = fmtDateShort(dayFromEpoch(e));
    ctx.fillText(label, x(dayFromEpoch(e)), cssHeight - 8);
  }

  // Zielgewicht-Linie
  if (targetKg != null && targetKg >= axis.min && targetKg <= axis.max) {
    ctx.strokeStyle = '#e65100';
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, y(targetKg));
    ctx.lineTo(cssWidth - padR, y(targetKg));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e65100';
    ctx.textAlign = 'left';
    ctx.fillText(`Ziel ${fmtKg(targetKg)}`, padL + 4, y(targetKg) - 4);
  }

  // Trendlinie
  if (trendPoints.length > 0) {
    ctx.strokeStyle = '#1b5e20';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    trendPoints.forEach((p, i) => {
      const px = x(p.date);
      const py = y(p.trendKg);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  // Rohmessungen als Punkte
  ctx.fillStyle = '#1b5e20';
  for (const m of inRange) {
    ctx.beginPath();
    ctx.arc(x(m.logicalDate), y(m.kg), 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rahmen
  ctx.strokeStyle = '#e0e0e0';
  ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, plotW, plotH);
}
