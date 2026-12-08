// Unit Projection — turns a plain-language description into flow definitions.
//
// The language model only *reads* the sentence and fills in the definition
// format. Every date and quantity is then computed by the schedule engine.
//
// The model call is injected (`ask`), so the same code runs in the browser,
// on the server (server.js) or in tests with a fake.

import { normalizeDefinition, validateDefinition, describeDefinition } from './definition.js';

export function buildPrompt(text, { today } = {}) {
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
- The projection uses one unit at a time, and it can be anything (a currency, tons, metres, croissants...). If a later quantity gives no unit, it uses the unit stated earlier.
- "increases by 500" => type "add", value 500. "goes up 3%" => type "percent", value 3. "becomes 2,500" => type "set", value 2500. Decreases use negative values.
- A change "in <month> <year>" takes effect on the 1st of that month.
- Resolve relative dates ("next month", "in March") against today's date, choosing the next future occurrence.
- "per day"/"a day"/"every day"/"daily" = daily with interval 1; "every other day" = daily with interval 2.
- "every two weeks"/"biweekly" = weekly with interval 2. "twice a year" = monthly with interval 6.
- Only return a definition when the text gives both a timing and a quantity for it; otherwise return "movements": [].
- Never invent quantities or dates that are not in the text.`;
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
export function readInterpretation(parsed, locale) {
  const list = Array.isArray(parsed) ? parsed : parsed?.movements;
  if (!Array.isArray(list)) throw new Error('The interpreter returned an unexpected shape');
  const movements = list.map((raw) => {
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
 * @param {{ today?: string, locale?: string }} [opts]
 */
export async function interpret(text, ask, opts = {}) {
  if (!text || !text.trim()) return { hasTiming: false, hasValue: false, spans: [], movements: [] };
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const { system, user } = buildPrompt(text.trim(), { today });
  const answer = await ask(system, user);
  return readInterpretation(extractJson(answer), opts.locale);
}
