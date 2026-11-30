// Puffin — turns a plain-language description into cash flow definitions.
//
// The language model only *reads* the sentence and fills in the definition
// format. Every date and amount in the projection is then computed by the
// schedule engine, and the user confirms the interpretation before it is saved.
//
// The model call is injected (`ask`), so the same code runs in the browser,
// on the server (server.js) or in tests with a fake.

import { normalizeDefinition, validateDefinition, describeDefinition } from './definition.js';

export function buildPrompt(text, { today, defaultCurrency = 'EUR' } = {}) {
  const system = `You convert a person's plain-language description of money coming in or going out into structured cash flow definitions for a cash flow projection app.

Today's date is ${today}. Default currency when none is stated or implied: ${defaultCurrency}.

Return ONLY a JSON object, no prose, no code fences, in this shape:
{"movements": [ <definition>, ... ]}

Each <definition>:
{
  "label": short name, e.g. "Rent",
  "direction": "in" (money received) or "out" (money paid),
  "currency": ISO 4217 code ("$" = USD unless context says otherwise, "€" = EUR, "£" = GBP),
  "category": short category such as "Housing", "Payroll", "Sales", "Utilities", "Taxes", or null,
  "amount": the starting amount as a positive number,
  "recurrence": {
    "frequency": "once" | "weekly" | "monthly" | "quarterly" | "yearly",
    "interval": every N periods (1 by default; "every other month" = 2),
    "dayOfMonth": 1-31, or -1 for "end of month"/"last day"; null if not stated,
    "month": 1-12 for yearly (or the first month of a quarterly cycle); else null,
    "dayOfWeek": 1=Monday ... 7=Sunday for weekly; else null,
    "startDate": "YYYY-MM-DD" when a start is stated; null if it is already ongoing; REQUIRED for "once",
    "endDate": "YYYY-MM-DD" or null,
    "occurrences": number of payments if limited ("for 12 months" = 12), else null
  },
  "changes": [ {"effectiveFrom": "YYYY-MM-DD", "type": "set" | "add" | "percent", "value": number} ],
  "assumptions": [ short sentences stating anything you inferred rather than read ],
  "questions": [ short questions about genuine ambiguities that change the numbers ]
}

Rules:
- One description may contain several movements; return one definition per distinct flow.
- "increases by $500" => type "add", value 500. "goes up 3%" => type "percent", value 3. "becomes $2,500" => type "set", value 2500. Decreases use negative values.
- A change "in <month> <year>" takes effect on the 1st of that month, so it applies to that month's payment; say so in assumptions.
- Resolve relative dates ("next month", "in March") against today's date; pick the next future occurrence and note it in assumptions.
- "every two weeks"/"biweekly" = weekly with interval 2. "twice a year" = monthly with interval 6.
- Never invent amounts. If an amount is missing, still return the definition with "amount": null and ask in "questions".
- Keep assumptions and questions short and in the language of the description.
- If the text describes no cash movement at all, return {"movements": []}.`;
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

/** Normalize, validate and describe the model's raw output. */
export function readInterpretation(parsed, locale) {
  const list = Array.isArray(parsed) ? parsed : parsed?.movements;
  if (!Array.isArray(list)) throw new Error('The interpreter returned an unexpected shape');
  return list.map((raw) => {
    const definition = normalizeDefinition(raw);
    const errors = validateDefinition(definition);
    return {
      definition,
      errors,
      summary: errors.length ? null : describeDefinition(definition, locale),
    };
  });
}

/**
 * Interpret a description.
 * @param {string} text
 * @param {(system: string, user: string) => Promise<string>} ask  model call
 * @param {{ today?: string, defaultCurrency?: string, locale?: string }} [opts]
 * @returns {Promise<Array<{ definition, errors, summary }>>}
 */
export async function interpret(text, ask, opts = {}) {
  if (!text || !text.trim()) return [];
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const { system, user } = buildPrompt(text.trim(), { ...opts, today });
  const answer = await ask(system, user);
  return readInterpretation(extractJson(answer), opts.locale);
}
