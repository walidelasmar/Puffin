# Puffin

A web app for cash flow projection and monitoring.

## Describe a cash movement in your own words

Type a description such as:

> I pay rent once a month, on the 15th. It's $2000 and it's due to increase by $500 in January 2027.

Puffin turns it into a cash flow:

| Date | Movement | Amount |
|---|---|---|
| 2026-12-15 | Rent | −$2,000 |
| 2027-01-15 | Rent | −$2,500 |
| 2027-02-15 | Rent | −$2,500 |
| … | | |

## How it works

The text goes through three steps.

1. **Interpret** (`src/interpret.js`). Claude reads the description and fills in a structured *definition*. The model only reads; it never computes dates or totals.
2. **Confirm.** The definition is checked (`src/definition.js`) and shown back in plain language, with anything Claude inferred under "Assumed" and real ambiguities under "To check". Nothing enters the projection until you add it.
3. **Project** (`src/schedule.js`). Deterministic code expands each definition into dated flows and monthly totals. The same definition always gives the same numbers.

A definition looks like this:

```json
{
  "label": "Rent", "direction": "out", "currency": "USD", "category": "Housing",
  "amount": 2000,
  "recurrence": { "frequency": "monthly", "interval": 1, "dayOfMonth": 15,
                  "month": null, "dayOfWeek": null,
                  "startDate": null, "endDate": null, "occurrences": null },
  "changes": [ { "effectiveFrom": "2027-01-01", "type": "add", "value": 500 } ],
  "assumptions": ["The increase applies from the January 15, 2027 payment."],
  "questions": []
}
```

Supported so far: one-off, weekly (incl. every N weeks), monthly, quarterly and yearly flows; a day of month (with 31st and "last day" clamped to short months) or day of week; start and end dates; a fixed number of payments; and step changes that set, add to or raise by a percentage from a given date. A single description can contain several movements.

## Structure

```
src/definition.js   definition format, normalization, validation, plain-language summary
src/schedule.js     expands definitions into dated flows and monthly summaries
src/interpret.js    prompt + parsing of Claude's answer (model call is injected)
src/expression.js   safe arithmetic parser ("1 850 * 3"), kept for editing amounts later
server.js           local server: serves the app, POST /api/interpret calls the Claude API
index.html          the app
scripts/build-standalone.mjs   bundles the app into one file (dist/puffin.html)
test/               node:test suites
```

## Run

```bash
npm test                                   # Node 18+
ANTHROPIC_API_KEY=sk-ant-... npm start     # then open http://localhost:3000
```

The API key stays on the server and is never sent to the browser. Set `PUFFIN_MODEL` to change the model (default `claude-sonnet-5-5`). Cash movements are kept in the browser's local storage for now.
