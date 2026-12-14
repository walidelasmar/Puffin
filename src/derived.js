// Derived trends: a trend computed from other trends (its "roots").
//
// The language model only reads the sentence ("15% x A in taxes every quarter,
// paid 15 days after the end of the quarter") into a derived definition; this
// module does every date and number:
//
//   {
//     label, direction: "in" | "out", unit, category,
//     derived: {
//       expression: "0.15*A",          // arithmetic over the roots A, B, ...
//       aggregate: null | "week" | "month" | "quarter" | "year",
//                                       // sum each root over the period first
//       lagDays: 15,                    // paid this many days after the date
//                                       // (after the end of the period when aggregating)
//       startDate: "YYYY-MM-DD" | null, endDate: "YYYY-MM-DD" | null,
//       refs: { A: "<trend id>", ... }  // which trend each variable is (set by the app)
//     }
//   }
//
// Each root is a series of dated quantities [{ date, amount }] (amounts as
// magnitudes: what the root trend says, whatever its direction). Without
// aggregation the expression is applied date by date (a root with nothing on
// a date counts as 0); with aggregation, period by period on the sums.

import { evaluate } from './expression.js';

export const PERIODS = ['week', 'month', 'quarter', 'year'];
const NAME = /^[A-WYZ]$/;                // variables: single capital letters, not X (X means "times")

const dvDate = (s) => new Date(`${s}T00:00:00Z`);
const dvIso = (d) => d.toISOString().slice(0, 10);
const dvAddDays = (s, n) => { const d = dvDate(s); d.setUTCDate(d.getUTCDate() + n); return dvIso(d); };
const dvIsIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(dvDate(s).getTime());
const dvRound = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Variable names for n roots, in order: A, B, C, ... (skipping X). */
export function rootNames(n) {
  const out = [];
  for (let c = 65; out.length < n && c <= 90; c++) if (c !== 88) out.push(String.fromCharCode(c));
  return out;
}

export const isDerived = (d) => !!(d && typeof d === 'object' && d.derived && typeof d.derived === 'object');

export function normalizeDerived(raw = {}) {
  const g = raw.derived ?? {};
  const agg = String(g.aggregate ?? '').toLowerCase().replace(/ly$/, '').replace(/^annual$/, 'year');
  return {
    label: String(raw.label ?? '').trim() || 'Derived',
    direction: raw.direction === 'in' ? 'in' : 'out',
    unit: String(raw.unit ?? '').trim(),
    category: raw.category ? String(raw.category) : null,
    derived: {
      expression: String(g.expression ?? '').trim(),
      aggregate: PERIODS.includes(agg) ? agg : null,
      lagDays: Number.isFinite(Number(g.lagDays)) ? Math.max(0, Math.round(Number(g.lagDays))) : 0,
      startDate: dvIsIso(g.startDate) ? g.startDate : null,
      endDate: dvIsIso(g.endDate) ? g.endDate : null,
      refs: g.refs && typeof g.refs === 'object' ? { ...g.refs } : {},
    },
  };
}

/** Variables used in the expression. */
export function variablesOf(expression) {
  return [...new Set((String(expression).match(/[A-Za-z]+/g) || []).filter((w) => NAME.test(w)))];
}

export function validateDerived(d, available = null) {
  const errors = [];
  const g = d?.derived;
  if (!g || !g.expression) return ['No formula'];
  const vars = variablesOf(g.expression);
  if (!vars.length) errors.push('The formula uses no other trend');
  const names = available ?? vars;
  try { evaluate(g.expression, Object.fromEntries(names.map((n) => [n, 1]))); } catch (e) { errors.push(`Formula: ${e.message}`); }
  for (const v of vars) if (!names.includes(v)) errors.push(`Unknown trend ${v}`);
  if (g.startDate && g.endDate && g.endDate < g.startDate) errors.push('Ends before it starts');
  return errors;
}

/** The period a date falls in: { key, end } (end = its last day). */
export function periodOf(date, period) {
  const d = dvDate(date);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (period === 'year') return { key: `${y}`, end: `${y}-12-31` };
  if (period === 'quarter') { const q = Math.floor(m / 3); return { key: `${y}-Q${q + 1}`, end: dvIso(new Date(Date.UTC(y, q * 3 + 3, 0))) }; }
  if (period === 'month') return { key: `${y}-${String(m + 1).padStart(2, '0')}`, end: dvIso(new Date(Date.UTC(y, m + 1, 0))) };
  // week: Monday to Sunday
  const back = (d.getUTCDay() + 6) % 7;
  const start = dvAddDays(date, -back);
  return { key: start, end: dvAddDays(start, 6) };
}

/** How far before the window the roots must be read so every period and delay is complete. */
export function lookback(def) {
  const g = def.derived;
  const span = { week: 7, month: 31, quarter: 92, year: 366 }[g.aggregate] ?? 0;
  return span + g.lagDays;
}

/**
 * The flows of a derived definition between from and to (inclusive), given each
 * root's series ({ A: [{ date, amount }], ... }). Returns the same shape as the
 * schedule engine's flows: [{ date, label, direction, unit, category, amount, signedAmount }].
 */
export function deriveFlows(def, series, { from, to }) {
  const g = def.derived;
  const names = Object.keys(series);
  const buckets = new Map();                 // key -> { date, vars }
  for (const name of names) {
    for (const p of series[name] || []) {
      if (!p || !dvIsIso(p.date) || !Number.isFinite(p.amount)) continue;
      const per = g.aggregate ? periodOf(p.date, g.aggregate) : { key: p.date, end: p.date };
      if (!buckets.has(per.key)) buckets.set(per.key, { date: per.end, vars: Object.fromEntries(names.map((n) => [n, 0])) });
      buckets.get(per.key).vars[name] += p.amount;
    }
  }
  const flows = [];
  for (const { date, vars } of buckets.values()) {
    const due = dvAddDays(date, g.lagDays);
    if (due < from || due > to) continue;
    if (g.startDate && due < g.startDate) continue;
    if (g.endDate && due > g.endDate) continue;
    let v;
    try { v = evaluate(g.expression, vars); } catch { continue; }   // e.g. a division by a root that is 0 that day
    v = dvRound(v);
    if (!v) continue;
    flows.push({
      date: due, label: def.label, direction: def.direction, unit: def.unit ?? '', category: def.category ?? null,
      amount: v, signedAmount: def.direction === 'in' ? v : -v,
    });
  }
  return flows.sort((a, b) => a.date.localeCompare(b.date));
}

/** Add up flows per date into a series of magnitudes: [{ date, amount }]. */
export function toSeries(flows) {
  const by = new Map();
  for (const f of flows) by.set(f.date, (by.get(f.date) || 0) + f.amount);
  return [...by].map(([date, amount]) => ({ date, amount: dvRound(amount) })).sort((a, b) => a.date.localeCompare(b.date));
}

/** One line in plain words, for the description of a derived definition. */
export function describeDerived(d) {
  const g = d.derived;
  const per = g.aggregate ? `, summed each ${g.aggregate}` : '';
  const lag = g.lagDays ? `, ${g.lagDays} days after ${g.aggregate ? `the end of each ${g.aggregate}` : 'each date'}` : '';
  return `${d.label}: ${g.expression}${per}${lag}`;
}
