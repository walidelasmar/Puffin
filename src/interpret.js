// Unit Projection — turns a plain-language description into flow definitions.
//
// The language model only *reads* the sentence and fills in the definition
// format. Every date and quantity is then computed by the schedule engine.
//
// The model call is injected (`ask`), so the same code runs in the browser,
// on the server (server.js) or in tests with a fake.

import { normalizeDefinition, validateDefinition, describeDefinition } from './definition.js';
import { normalizeDerived, validateDerived, describeDerived } from './derived.js';

// roots: other trends this text depends on, in order: [{ name: "A", text: "as written in the text", label, unit }]
function rootsSection(roots) {
  if (!roots || !roots.length) return '';
  const list = roots.map((r) => `- ${r.name}: the trend "${r.label}", written in the text as "${r.text}"${r.unit ? ` (its unit: ${r.unit})` : ''}`).join('\n');
  return `

This text can depend on other trends ("roots"). Each is a series of dated quantities, and is named by a capital letter:
${list}
When the text defines this trend from roots, return for it a derived definition instead of a recurring one:
{
  "label": short name, "direction": "in" | "out", "unit": as for any definition (for money, the ISO code). The result keeps the unit of the root(s) it is computed from: if a root is in a currency, the result is in that currency, unless the text explicitly says it is something else (a number of people, of items...). "20% of [income]", "half of [sales]", "[revenue] minus [costs]" with roots in USD are all in USD, never "%" or no unit, "category": short category or null,
  "derived": {
    "expression": arithmetic over the root letters and numbers, using + - * / ( ) and % ("A x2 + B" = "2*A + B"; "15% of A" = "0.15*A"),
    "aggregate": "week" | "month" | "quarter" | "semester" | "year" | null. When the text says the result happens or is computed once per period ("every quarter", "every semester", "twice a year", "yearly", "on a monthly basis", ...), it MUST be that period: the roots are added up over each period and the expression applied to the totals, giving ONE result per period, whatever the roots' own frequency. A semester is a half-year (January-June, July-December). Use null only when nothing says per period, so the expression applies on each date a root has a value,
    "lagMonths": whole months after the date (after the END of the period when aggregating) on which the result happens: "one month after the end of the semester" = 1; 0 if not stated,
    "lagDays": days after that (after the months): "15 days after the end of the quarter" = 15; 0 if not stated,
    "startDate": "YYYY-MM-DD" or null, "endDate": "YYYY-MM-DD" or null
  }
}
A derived definition needs no amount or recurrence: its quantities come from the roots. Use only the letters listed above. Root names count as neither timing nor value spans.`;
}

export function buildPrompt(text, { today, roots } = {}) {
  const system = `You read a person's plain-language description of something that happens over time — money paid or received, goods produced or delivered, hours worked, anything countable — and convert it into structured flow definitions for a projection app.

The text may be unfinished (the person is still typing). Read what is there; never complete it with invented facts.

Today's date is ${today}.

Return ONLY a JSON object, no prose, no code fences:
{"hasTiming": boolean, "hasValue": boolean, "spans": [ {"text": string, "kind": "timing" | "value"}, ... ], "movements": [ <definition>, ... ]}

"hasTiming": true if the text says when or how often (a date, a frequency, a day of month, a month, "next week", ...).
"hasValue": true if the text states a quantity or amount (2000 dollars, 40 tons, three hundred hours, ...). Numbers that are only dates, days of the month, years or counts of periods are NOT values.
"spans": every word or group of words in the text that expresses timing or a value, copied EXACTLY as written (same spelling and case), in reading order, not overlapping. Keep each span short and self-contained: "once a month", "on the 15th", "January 2027", "every quarter" are timing; "$2000", "40 tons of wheat", "3%" are values. A value span always includes the currency or unit written with the number: "3 tons", not "3"; "$2000", not "2000"; "300 croissants", not "300". Mark a span even when it is unclear what it applies to.

Each <definition>:
{
  "label": short name, e.g. "Rent", "Wheat",
  "direction": "in" (received, produced, gained) or "out" (paid, consumed, delivered, sold off),
  "unit": for money, the ISO 4217 code ("$" = USD unless context says otherwise, "€" = EUR, "£" = GBP); otherwise a short unit as the person wrote it, e.g. "t of wheat", "kg", "hours", "units"; "" if no unit is given,
  "category": short category or null,
  "amount": the starting quantity as a positive number, or null if not stated,
  "recurrence": {
    "frequency": "once" | "daily" | "weekly" | "monthly" | "quarterly" | "yearly",
    "interval": every N periods (1 by default; "every other month" = 2),
    "dayOfMonth": 1-31, or -1 for "end of month"/"last day"; null if not stated,
    "month": 1-12 for yearly (or the first month of a quarterly cycle); else null,
    "dayOfWeek": 1=Monday ... 7=Sunday for weekly; else null,
    "startDate": "YYYY-MM-DD" when a start is stated; null if it is already ongoing; REQUIRED for "once",
    "endDate": "YYYY-MM-DD" or null,
    "occurrences": number of occurrences if limited ("for 12 months" = 12), else null
  },
  "changes": [ {"effectiveFrom": "YYYY-MM-DD", "type": "set" | "add" | "percent", "value": number} ]
}

Rules:
- One description may contain several flows; return one definition per distinct flow.
- Money comes first. Whenever the text makes it possible to compute a financial trend (a revenue, sales, a cost, a purchase, wages, a price paid or received...), that financial trend is the END RESULT. Non-financial quantities (pizzas, tons, hours, units...) are only intermediate steps used to compute it: work them out, then return the money flow, not the quantity. Typical case, a quantity times a price or cost per unit: "1000 pizzas per month, which bring a revenue of $20 each" => 1000 pizzas x $20 => ONE definition: label "Pizza revenue", direction "in", unit "USD", amount 20000, monthly. Likewise "we buy 40 tons of wheat a month at €300 a ton" => "Wheat cost", "out", EUR, 12000; "3 staff work 160 hours a month at $25 an hour" => 3 x 160 x 25 => "Wages", "out", USD, 12000. Do not return a separate definition for the intermediate quantity. Return a non-financial definition only when no money can be computed from the text. Revenue, sales and income are "in"; costs, purchases and wages are "out".
- When such a money flow changes because its quantity or its price changes ("production rises to 1200 pizzas in March", "the price goes up 10% in 2027"), express the change on the money amount: a new quantity or price => type "set" with the new product (1200 x 20 = 24000); a percentage on either factor => the same "percent" on the amount.
- The spans still mark each number as written: "1000 pizzas" and "$20" are both values.
- The projection uses one unit at a time, and it can be anything (a currency, tons, metres, croissants...). If a later quantity gives no unit, it uses the unit stated earlier.
- "increases by 500" => type "add", value 500. "goes up 3%" => type "percent", value 3. "becomes 2,500" => type "set", value 2500. Decreases use negative values.
- A change "in <month> <year>" takes effect on the 1st of that month.
- Resolve relative dates ("next month", "in March") against today's date, choosing the next future occurrence.
- "per day"/"a day"/"every day"/"daily" = daily with interval 1; "every other day" = daily with interval 2.
- "every two weeks"/"biweekly" = weekly with interval 2. "twice a year" = monthly with interval 6.
- Only return a definition when the text gives both a timing and a quantity for it; otherwise return "movements": [].
- Never invent quantities or dates that are not in the text.${rootsSection(roots)}`;
  return { system, user: text };
}

/** Pull the first JSON object out of a model answer (tolerates code fences or stray text). */
export function extractJson(answer) {
  const s = String(answer ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(s); } catch { /* fall through */ }
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(s.slice(start, end + 1)); } catch { /* fall through */ }
  }
  throw new Error('The interpreter did not return valid JSON');
}

/**
 * Normalize, validate and describe the model's raw output.
 * @returns {{ hasTiming: boolean, hasValue: boolean, spans: Array<{ text, kind }>|null, movements: Array<{ definition, errors, summary }> }}
 */
export function readInterpretation(parsed, locale, rootNamesIn = null) {
  const list = Array.isArray(parsed) ? parsed : parsed?.movements;
  if (!Array.isArray(list)) throw new Error('The interpreter returned an unexpected shape');
  const movements = list.map((raw) => {
    if (raw && raw.derived) {                        // computed from other trends
      const definition = normalizeDerived(raw);
      const errors = validateDerived(definition, rootNamesIn);
      return { definition, errors, summary: errors.length ? null : describeDerived(definition) };
    }
    const definition = normalizeDefinition(raw);
    const errors = validateDefinition(definition);
    return { definition, errors, summary: errors.length ? null : describeDefinition(definition, locale) };
  });
  const valid = movements.some((m) => !m.errors.length);
  const spans = Array.isArray(parsed?.spans)
    ? parsed.spans.filter((x) => x && typeof x.text === 'string' && ['timing', 'value'].includes(x.kind)).map((x) => ({ text: x.text, kind: x.kind }))
    : null;   // null = the interpreter gave no spans; callers fall back to local detection
  return {
    hasTiming: typeof parsed?.hasTiming === 'boolean' ? parsed.hasTiming : valid,
    hasValue: typeof parsed?.hasValue === 'boolean' ? parsed.hasValue : valid,
    spans,
    movements,
  };
}

/**
 * Interpret a description.
 * @param {string} text
 * @param {(system: string, user: string) => Promise<string>} ask  model call
 * @param {{ today?: string, locale?: string, roots?: Array<{ name, text, label, unit? }> }} [opts]
 */
export async function interpret(text, ask, opts = {}) {
  if (!text || !text.trim()) return { hasTiming: false, hasValue: false, spans: [], movements: [] };
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const roots = Array.isArray(opts.roots) ? opts.roots.filter((r) => r && /^[A-WYZ]$/.test(r.name)) : [];
  const { system, user } = buildPrompt(text.trim(), { today, roots });
  const answer = await ask(system, user);
  return readInterpretation(extractJson(answer), opts.locale, roots.map((r) => r.name));
}
