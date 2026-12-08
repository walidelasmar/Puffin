// Puffin — flow definition.
//
// A definition is the structured, checkable form of a sentence such as
// "I pay rent once a month, on the 15th. It's $2000 and it's due to increase
// by $500 in January 2027" or "We ship 40 tons of wheat every quarter".
// The quantity can be money or anything else (tons, units, hours…).
// The sentence is translated into this format (by the interpreter) and the
// schedule engine expands it into dated quantities.
//
// {
//   label:      "Rent",
//   direction:  "out",                 // "in" | "out"
//   unit:       "USD",                 // ISO 4217 code for money, else a short unit ("t of wheat"); "" if none
//   category:   "Housing",             // or null
//   amount:     2000,                  // starting quantity, always positive
//   recurrence: {
//     frequency:   "monthly",          // "once" | "daily" | "weekly" | "monthly" | "quarterly" | "yearly"
//     interval:    1,                  // every N periods (2 = every other month)
//     dayOfMonth:  15,                 // 1–31, or -1 for the last day (monthly/quarterly/yearly)
//     month:       null,               // 1–12 (yearly only; for quarterly, the first month of the cycle)
//     dayOfWeek:   null,               // 1 = Monday … 7 = Sunday (weekly only)
//     startDate:   null,               // "YYYY-MM-DD"; null = already running; required for "once"
//     endDate:     null,               // "YYYY-MM-DD" or null
//     occurrences: null                // stop after N payments, or null
//   },
//   changes: [                         // applied in date order, cumulative
//     { effectiveFrom: "2027-01-01", type: "add", value: 500 }   // "set" | "add" | "percent"
//   ],
//   assumptions: ["..."],              // what was inferred rather than said
//   questions:   ["..."]               // genuine ambiguities the user should resolve
// }

export const FREQUENCIES = ['once', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
export const CHANGE_TYPES = ['set', 'add', 'percent'];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s) {
  if (typeof s !== 'string' || !ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const nullish = (v) => v === null || v === undefined;

/**
 * Fill defaults and coerce harmless variations (e.g. "Monthly", "2000" as a string).
 * Does not validate; call validateDefinition afterwards.
 */
export function normalizeDefinition(raw = {}) {
  const r = raw.recurrence ?? {};
  const num = (v) => (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)) ? Number(v) : v);
  return {
    label: typeof raw.label === 'string' ? raw.label.trim() : raw.label,
    direction: typeof raw.direction === 'string' ? raw.direction.toLowerCase() : raw.direction,
    unit: typeof (raw.unit ?? raw.currency) === 'string' ? (raw.unit ?? raw.currency).trim() : (raw.unit ?? ''),
    category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : null,
    amount: num(raw.amount),
    recurrence: {
      frequency: typeof r.frequency === 'string' ? r.frequency.toLowerCase() : r.frequency,
      interval: nullish(r.interval) ? 1 : num(r.interval),
      dayOfMonth: nullish(r.dayOfMonth) ? null : num(r.dayOfMonth),
      month: nullish(r.month) ? null : num(r.month),
      dayOfWeek: nullish(r.dayOfWeek) ? null : num(r.dayOfWeek),
      startDate: r.startDate || null,
      endDate: r.endDate || null,
      occurrences: nullish(r.occurrences) ? null : num(r.occurrences),
    },
    changes: Array.isArray(raw.changes)
      ? raw.changes.map((c) => ({
          effectiveFrom: c?.effectiveFrom,
          type: typeof c?.type === 'string' ? c.type.toLowerCase() : c?.type,
          value: num(c?.value),
        }))
      : [],
    assumptions: Array.isArray(raw.assumptions) ? raw.assumptions.filter((s) => typeof s === 'string') : [],
    questions: Array.isArray(raw.questions) ? raw.questions.filter((s) => typeof s === 'string') : [],
  };
}

/** Returns a list of { field, message }; empty when valid. */
export function validateDefinition(d) {
  const e = [];
  const add = (field, message) => e.push({ field, message });
  const r = d.recurrence ?? {};

  if (!d.label) add('label', 'is required');
  if (!['in', 'out'].includes(d.direction)) add('direction', 'must be "in" or "out"');
  if (typeof d.unit !== 'string' || d.unit.length > 40) add('unit', 'must be a short text');
  if (typeof d.amount !== 'number' || !Number.isFinite(d.amount) || d.amount <= 0) add('amount', 'must be a positive number');

  if (!FREQUENCIES.includes(r.frequency)) add('recurrence.frequency', `must be one of ${FREQUENCIES.join(', ')}`);
  if (!isInt(r.interval, 1, 120)) add('recurrence.interval', 'must be a whole number ≥ 1');
  if (r.dayOfMonth !== null && !(isInt(r.dayOfMonth, 1, 31) || r.dayOfMonth === -1)) add('recurrence.dayOfMonth', 'must be 1–31 or -1');
  if (r.month !== null && !isInt(r.month, 1, 12)) add('recurrence.month', 'must be 1–12');
  if (r.dayOfWeek !== null && !isInt(r.dayOfWeek, 1, 7)) add('recurrence.dayOfWeek', 'must be 1 (Mon) – 7 (Sun)');
  if (r.startDate !== null && !isIsoDate(r.startDate)) add('recurrence.startDate', 'must be YYYY-MM-DD');
  if (r.endDate !== null && !isIsoDate(r.endDate)) add('recurrence.endDate', 'must be YYYY-MM-DD');
  if (r.occurrences !== null && !isInt(r.occurrences, 1, 10000)) add('recurrence.occurrences', 'must be a whole number ≥ 1');
  if (r.frequency === 'once' && !isIsoDate(r.startDate)) add('recurrence.startDate', 'is required for a one-off movement');
  if (isIsoDate(r.startDate) && isIsoDate(r.endDate) && r.endDate < r.startDate) add('recurrence.endDate', 'is before the start date');

  (d.changes ?? []).forEach((c, i) => {
    if (!isIsoDate(c.effectiveFrom)) add(`changes[${i}].effectiveFrom`, 'must be YYYY-MM-DD');
    if (!CHANGE_TYPES.includes(c.type)) add(`changes[${i}].type`, `must be one of ${CHANGE_TYPES.join(', ')}`);
    if (typeof c.value !== 'number' || !Number.isFinite(c.value)) add(`changes[${i}].value`, 'must be a number');
  });
  return e;
}

/** Plain-language summary of a definition, for the confirmation step. */
export function describeDefinition(d, locale) {
  const money = (n) => formatQuantity(n, d.unit, locale);
  const date = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const r = d.recurrence;
  const ord = (n) => {
    if (n === -1) return 'last day';
    const teen = n % 100 >= 11 && n % 100 <= 13;
    return n + (teen ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  };
  const days = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const months = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  let when;
  const every = (unit) => (r.interval > 1 ? `every ${r.interval} ${unit}s` : `every ${unit}`);
  switch (r.frequency) {
    case 'once': when = `once, on ${date(r.startDate)}`; break;
    case 'daily': when = every('day'); break;
    case 'weekly': when = `${every('week')}${r.dayOfWeek ? ` on ${days[r.dayOfWeek]}` : ''}`; break;
    case 'monthly': when = `${every('month')}${r.dayOfMonth ? ` on the ${ord(r.dayOfMonth)}` : ''}`; break;
    case 'quarterly': when = `${every('quarter')}${r.dayOfMonth ? ` on the ${ord(r.dayOfMonth)}` : ''}`; break;
    case 'yearly': when = `${every('year')}${r.month ? ` in ${months[r.month]}` : ''}${r.dayOfMonth ? ` on the ${ord(r.dayOfMonth)}` : ''}`; break;
    default: when = r.frequency;
  }
  const parts = [`${d.direction === 'in' ? 'Receive' : 'Pay'} ${money(d.amount)} ${when}`];
  if (r.frequency !== 'once' && r.startDate) parts.push(`starting ${date(r.startDate)}`);
  if (r.endDate) parts.push(`until ${date(r.endDate)}`);
  if (r.occurrences) parts.push(`for ${r.occurrences} payment${r.occurrences > 1 ? 's' : ''}`);
  let s = parts.join(', ') + '.';
  for (const c of [...d.changes].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))) {
    const verb = c.type === 'set' ? `changes to ${money(c.value)}`
      : c.type === 'add' ? (c.value >= 0 ? `increases by ${money(c.value)}` : `decreases by ${money(-c.value)}`)
      : (c.value >= 0 ? `increases by ${c.value}%` : `decreases by ${-c.value}%`);
    s += ` From ${date(c.effectiveFrom)}, it ${verb}.`;
  }
  return s;
}

const isCurrency = (unit) => /^[A-Z]{3}$/.test(unit) && (() => {
  try { new Intl.NumberFormat('en', { style: 'currency', currency: unit }); return true; } catch { return false; }
})();

/** Format a quantity with its unit: "$2,000.00" for USD, "40 t of wheat" otherwise. */
export function formatQuantity(n, unit = '', locale) {
  if (unit && isCurrency(unit)) return new Intl.NumberFormat(locale, { style: 'currency', currency: unit }).format(n);
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(n);
  return unit ? `${num} ${unit}` : num;
}
