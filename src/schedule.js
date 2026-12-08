// Puffin — schedule engine.
// Expands flow definitions into dated quantities. Pure and deterministic:
// no model is involved here, so the same definition always gives the same flows.

const toDate = (s) => new Date(`${s}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // m is 0-based
const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Amount due on a given date, after applying every change effective on or before it. */
export function amountOn(def, dateStr) {
  let amount = def.amount;
  const changes = [...(def.changes ?? [])].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  for (const c of changes) {
    if (c.effectiveFrom > dateStr) break;
    if (c.type === 'set') amount = c.value;
    else if (c.type === 'add') amount += c.value;
    else if (c.type === 'percent') amount *= 1 + c.value / 100;
  }
  return round2(Math.max(amount, 0));
}

// Raw due dates (no window filtering), starting at `anchor`, in ascending order.
function* dueDates(def, anchor, hardStop) {
  const r = def.recurrence;
  const start = toDate(anchor);

  if (r.frequency === 'once') { yield r.startDate; return; }

  if (r.frequency === 'daily') {
    const d = new Date(start);
    while (d <= hardStop) { yield iso(d); d.setUTCDate(d.getUTCDate() + r.interval); }
    return;
  }

  if (r.frequency === 'weekly') {
    const d = new Date(start);
    if (r.dayOfWeek) {
      const current = ((d.getUTCDay() + 6) % 7) + 1; // 1 = Monday
      d.setUTCDate(d.getUTCDate() + ((r.dayOfWeek - current + 7) % 7));
    }
    while (d <= hardStop) { yield iso(d); d.setUTCDate(d.getUTCDate() + 7 * r.interval); }
    return;
  }

  // Month-based frequencies.
  const step = { monthly: 1, quarterly: 3, yearly: 12 }[r.frequency] * r.interval;
  const wantedDay = r.dayOfMonth ?? start.getUTCDate();
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth();
  if (r.frequency === 'yearly' && r.month) {
    m = r.month - 1;
    if (m < start.getUTCMonth()) y += 1;
  } else if (r.frequency === 'quarterly' && r.month) {
    // Align to the quarterly cycle that contains the given month.
    const offset = (((start.getUTCMonth() - (r.month - 1)) % 3) + 3) % 3;
    m = start.getUTCMonth() + (offset === 0 ? 0 : 3 - offset);
  }
  for (;;) {
    const yy = y + Math.floor(m / 12);
    const mm = ((m % 12) + 12) % 12;
    const dim = daysInMonth(yy, mm);
    const day = wantedDay === -1 ? dim : Math.min(wantedDay, dim); // the 31st becomes the 30th, 28th…
    const d = new Date(Date.UTC(yy, mm, day));
    if (d > hardStop) return;
    if (d >= start) yield iso(d);
    m += step;
  }
}

/**
 * Generate the cash flows of one definition between `from` and `to` (inclusive, "YYYY-MM-DD").
 * Returns [{ date, label, direction, unit, category, amount, signedAmount, definitionId }].
 */
export function generateFlows(def, { from, to }, definitionId = null) {
  const r = def.recurrence;
  const anchor = r.startDate ?? from;
  const end = r.endDate && r.endDate < to ? r.endDate : to;
  const flows = [];
  let count = 0;
  for (const date of dueDates(def, anchor, toDate(end))) {
    count++;
    if (r.occurrences && count > r.occurrences) break;
    if (date < from) continue;
    const amount = amountOn(def, date);
    flows.push({
      date,
      label: def.label,
      direction: def.direction,
      unit: def.unit ?? '',
      category: def.category ?? null,
      amount,
      signedAmount: def.direction === 'in' ? amount : -amount,
      definitionId,
    });
  }
  return flows;
}

/** Generate and merge flows for many definitions, sorted by date. */
export function generateAllFlows(defs, window) {
  return defs
    .flatMap((d, i) => generateFlows(d, window, d.id ?? i))
    .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
}

/**
 * Monthly totals per unit: [{ month: "2027-01", unit, in, out, net, cumulative }].
 * Every month in the window appears, even with no flows. `opening` maps unit -> balance.
 */
export function monthlySummary(flows, { from, to }, opening = {}) {
  const units = [...new Set([...flows.map((f) => f.unit), ...Object.keys(opening)])].sort();
  const months = [];
  const s = toDate(from);
  for (let y = s.getUTCFullYear(), m = s.getUTCMonth(); ; m++) {
    const key = `${y + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;
    if (key > to.slice(0, 7)) break;
    months.push(key);
  }
  const rows = [];
  for (const cur of units) {
    let running = opening[cur] ?? 0;
    for (const month of months) {
      const f = flows.filter((x) => x.unit === cur && x.date.startsWith(month));
      const inflow = round2(f.filter((x) => x.direction === 'in').reduce((a, x) => a + x.amount, 0));
      const outflow = round2(f.filter((x) => x.direction === 'out').reduce((a, x) => a + x.amount, 0));
      running = round2(running + inflow - outflow);
      rows.push({ month, unit: cur, in: inflow, out: outflow, net: round2(inflow - outflow), cumulative: running });
    }
  }
  return rows;
}

const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const addMonths = (s, n) => {
  const d = toDate(s);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate()));
  return iso(t);
};

/**
 * Flows to show right after interpretation: from the earliest start (or today)
 * over 12 months (3 months when something happens every day, so the table stays readable), extended so every dated change is visible and there are at
 * least `minRows` rows (up to 10 years). Returns { from, to, flows }.
 */
export function previewFlows(defs, today, { months = 12, minRows = 3, maxRows = 120 } = {}) {
  if (!defs.length) return { from: today, to: today, flows: [] };
  const starts = defs.map((d) => d.recurrence.startDate ?? today);
  const from = starts.reduce((a, b) => (a < b ? a : b));
  if (defs.some((d) => d.recurrence.frequency === 'daily')) months = Math.min(months, 3);
  let to = addDays(addMonths(from, months), -1);
  const lastChange = defs.flatMap((d) => (d.changes ?? []).map((c) => c.effectiveFrom)).sort().pop();
  if (lastChange && lastChange >= to) to = addMonths(lastChange, 2);
  const limit = addMonths(from, 120);
  let flows = generateAllFlows(defs, { from, to });
  while (flows.length < minRows && to < limit) {
    to = addMonths(to, 12);
    flows = generateAllFlows(defs, { from, to });
  }
  return { from, to, flows: flows.slice(0, maxRows), truncated: flows.length > maxRows };
}
