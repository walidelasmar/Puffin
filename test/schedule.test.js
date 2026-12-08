import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDefinition, validateDefinition, describeDefinition, formatQuantity } from '../src/definition.js';
import { generateFlows, generateAllFlows, monthlySummary, amountOn, previewFlows } from '../src/schedule.js';
import { detectIndicators } from '../src/indicators.js';
import { interpret, extractJson } from '../src/interpret.js';

const def = (over = {}) => normalizeDefinition({
  label: 'Rent', direction: 'out', unit: 'USD', amount: 2000,
  recurrence: { frequency: 'monthly', dayOfMonth: 15 },
  changes: [{ effectiveFrom: '2027-01-01', type: 'add', value: 500 }],
  ...over,
});

const pick = (flows) => flows.map((f) => [f.date, f.signedAmount]);

test('the rent example: monthly on the 15th, +$500 from January 2027', () => {
  const d = def();
  assert.deepEqual(validateDefinition(d), []);
  const flows = generateFlows(d, { from: '2026-12-01', to: '2027-03-31' });
  assert.deepEqual(pick(flows), [
    ['2026-12-15', -2000], ['2027-01-15', -2500], ['2027-02-15', -2500], ['2027-03-15', -2500],
  ]);
  assert.match(describeDefinition(d, 'en-US'), /Pay \$2,000\.00 every month on the 15th\. From January 1, 2027, it increases by \$500\.00\./);
});

test('month-end and day 31 are clamped to short months', () => {
  const d = def({ recurrence: { frequency: 'monthly', dayOfMonth: 31 }, changes: [] });
  assert.deepEqual(generateFlows(d, { from: '2027-01-01', to: '2027-04-30' }).map((f) => f.date),
    ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  const last = def({ recurrence: { frequency: 'monthly', dayOfMonth: -1 }, changes: [] });
  assert.deepEqual(generateFlows(last, { from: '2028-02-01', to: '2028-02-29' }).map((f) => f.date), ['2028-02-29']);
});

test('start date, end date and occurrence count', () => {
  const loan = def({ recurrence: { frequency: 'monthly', dayOfMonth: 1, startDate: '2027-02-01', occurrences: 3 }, changes: [] });
  assert.deepEqual(generateFlows(loan, { from: '2027-01-01', to: '2027-12-31' }).map((f) => f.date),
    ['2027-02-01', '2027-03-01', '2027-04-01']);
  // Occurrences are counted from the start, even if the window starts later.
  assert.deepEqual(generateFlows(loan, { from: '2027-04-01', to: '2027-12-31' }).map((f) => f.date), ['2027-04-01']);
  const ended = def({ recurrence: { frequency: 'monthly', dayOfMonth: 10, endDate: '2027-02-28' }, changes: [] });
  assert.deepEqual(generateFlows(ended, { from: '2027-01-01', to: '2027-12-31' }).map((f) => f.date), ['2027-01-10', '2027-02-10']);
});

test('weekly, biweekly, quarterly, yearly and one-off', () => {
  const weekly = def({ recurrence: { frequency: 'weekly', dayOfWeek: 5, interval: 2, startDate: '2027-01-01' }, changes: [] });
  assert.deepEqual(generateFlows(weekly, { from: '2027-01-01', to: '2027-01-31' }).map((f) => f.date), ['2027-01-01', '2027-01-15', '2027-01-29']);
  const vat = def({ recurrence: { frequency: 'quarterly', dayOfMonth: 20, month: 1 }, changes: [] });
  assert.deepEqual(generateFlows(vat, { from: '2027-02-01', to: '2027-12-31' }).map((f) => f.date), ['2027-04-20', '2027-07-20', '2027-10-20']);
  const insurance = def({ recurrence: { frequency: 'yearly', month: 3, dayOfMonth: 1 }, changes: [] });
  assert.deepEqual(generateFlows(insurance, { from: '2027-06-01', to: '2029-06-01' }).map((f) => f.date), ['2028-03-01', '2029-03-01']);
  const once = def({ recurrence: { frequency: 'once', startDate: '2027-05-05' }, changes: [] });
  assert.deepEqual(generateFlows(once, { from: '2027-01-01', to: '2027-12-31' }).map((f) => f.date), ['2027-05-05']);
  assert.deepEqual(generateFlows(once, { from: '2027-06-01', to: '2027-12-31' }), []);
});

test('changes stack in date order: set, add, percent', () => {
  const d = def({ changes: [
    { effectiveFrom: '2027-07-01', type: 'percent', value: 10 },
    { effectiveFrom: '2027-01-01', type: 'set', value: 1000 },
    { effectiveFrom: '2027-03-01', type: 'add', value: -200 },
  ] });
  assert.equal(amountOn(d, '2026-12-15'), 2000);
  assert.equal(amountOn(d, '2027-01-15'), 1000);
  assert.equal(amountOn(d, '2027-03-15'), 800);
  assert.equal(amountOn(d, '2027-07-15'), 880);
});

test('monthly summary with an opening balance and an empty month', () => {
  const salary = def({ label: 'Salary', direction: 'in', amount: 6000, recurrence: { frequency: 'monthly', dayOfMonth: 28 }, changes: [] });
  const window = { from: '2026-12-01', to: '2027-02-28' };
  const flows = generateAllFlows([def(), salary], window);
  const rows = monthlySummary(flows, window, { USD: 1000 });
  assert.deepEqual(rows.map((r) => [r.month, r.in, r.out, r.net, r.cumulative]), [
    ['2026-12', 6000, 2000, 4000, 5000],
    ['2027-01', 6000, 2500, 3500, 8500],
    ['2027-02', 6000, 2500, 3500, 12000],
  ]);
});

test('validation catches bad definitions', () => {
  const bad = normalizeDefinition({ label: '', direction: 'sideways', unit: 42, amount: null,
    recurrence: { frequency: 'fortnightly', dayOfMonth: 40 }, changes: [{ effectiveFrom: 'Jan 2027', type: 'add', value: '500' }] });
  const fields = validateDefinition(bad).map((e) => e.field);
  for (const f of ['label', 'direction', 'unit', 'amount', 'recurrence.frequency', 'recurrence.dayOfMonth', 'changes[0].effectiveFrom']) {
    assert.ok(fields.includes(f), `missing error for ${f}`);
  }
  // "500" as a string is coerced, so no error on the value.
  assert.ok(!fields.includes('changes[0].value'));
});

test('interpret: model output is extracted, normalized and checked', async () => {
  const fakeAnswer = '```json\n' + JSON.stringify({ hasTiming: true, hasValue: true, movements: [{
    label: 'Rent', direction: 'out', unit: 'USD', category: 'Housing', amount: 2000,
    recurrence: { frequency: 'Monthly', interval: 1, dayOfMonth: 15, month: null, dayOfWeek: null, startDate: null, endDate: null, occurrences: null },
    changes: [{ effectiveFrom: '2027-01-01', type: 'add', value: 500 }],
  }] }) + '\n```';
  let seen;
  const result = await interpret('I pay rent once a month, on the 15th. It is $2000 and due to increase by $500 in January 2027',
    async (system, user) => { seen = { system, user }; return fakeAnswer; }, { today: '2026-11-30', locale: 'en-US' });
  assert.match(seen.system, /Today's date is 2026-11-30/);
  assert.equal(result.hasTiming, true);
  assert.equal(result.hasValue, true);
  assert.equal(result.movements.length, 1);
  assert.deepEqual(result.movements[0].errors, []);
  assert.equal(result.movements[0].definition.recurrence.frequency, 'monthly');
  assert.ok(result.movements[0].summary.startsWith('Pay $2,000.00 every month on the 15th.'));
});

test('interpret: non-money quantities keep their unit', async () => {
  const answer = JSON.stringify({ hasTiming: true, hasValue: true, movements: [{
    label: 'Wheat', direction: 'out', unit: 't of wheat', amount: 40,
    recurrence: { frequency: 'quarterly', dayOfMonth: -1, month: 3 }, changes: [],
  }] });
  const r = await interpret('We deliver 40 tons of wheat at the end of every quarter', async () => answer, { today: '2026-12-01' });
  const flows = previewFlows(r.movements.map((m) => m.definition), '2026-12-01').flows;
  assert.deepEqual(flows.map((f) => [f.date, f.signedAmount, f.unit]), [
    ['2026-12-31', -40, 't of wheat'], ['2027-03-31', -40, 't of wheat'], ['2027-06-30', -40, 't of wheat'], ['2027-09-30', -40, 't of wheat'],
  ]);
  assert.equal(formatQuantity(-40, 't of wheat', 'en-US'), '-40 t of wheat');
  assert.equal(formatQuantity(2500, 'USD', 'en-US'), '$2,500.00');
  assert.equal(formatQuantity(12.5, '', 'en-US'), '12.5');
});

test('interpret: incomplete text gives flags and no movements', async () => {
  const r = await interpret('I pay rent on the 15th', async () => '{"hasTiming": true, "hasValue": false, "movements": []}', { today: '2026-12-01' });
  assert.deepEqual(r, { hasTiming: true, hasValue: false, spans: null, movements: [] });
});

test('preview: 12 months from today, extended to show changes and at least 3 rows', () => {
  const rent = def();
  assert.deepEqual(previewFlows([rent], '2026-12-01').flows.map((f) => f.date).slice(0, 2), ['2026-12-15', '2027-01-15']);
  assert.equal(previewFlows([rent], '2026-12-01').flows.length, 12);
  const yearly = def({ recurrence: { frequency: 'yearly', month: 7, dayOfMonth: 1 }, changes: [] });
  assert.equal(previewFlows([yearly], '2026-12-01').flows.length, 3);
  const late = def({ changes: [{ effectiveFrom: '2028-06-01', type: 'add', value: 100 }] });
  const last = previewFlows([late], '2026-12-01').flows.at(-1);
  assert.ok(last.date >= '2028-06-15' && last.amount === 2100);
});

test('instant indicators', () => {
  const cases = [
    ['', false, false],
    ['I pay rent', false, false],
    ['I pay rent once a month', true, false],
    ['I pay rent on the 15th', true, false],
    ['I pay rent in January 2027', true, false],
    ['every 2 weeks', true, false],
    ['for 36 months', true, false],
    ['It costs $2000', false, true],
    ['40 tons of wheat', false, true],
    ['two thousand dollars', false, true],
    ['I pay rent once a month, on the 15th. It is $2000', true, true],
    ['40 tons of wheat every quarter', true, true],
    ['Je paie 1 200 € de loyer le 5 de chaque mois', true, true],
    ['Pago 500 euros cada mes', true, true],
    ['a payment of 2000', false, true],
    ['it goes up by 2000 in March 2027', true, true],
  ];
  for (const [text, timing, value] of cases) {
    assert.deepEqual(detectIndicators(text), { timing, value }, text);
  }
});

test('extractJson tolerates surrounding text and rejects garbage', () => {
  assert.deepEqual(extractJson('Here you go: {"movements": []} hope it helps'), { movements: [] });
  assert.throws(() => extractJson('no json here'));
});

test('daily flows ("100 croissants per day") over a 3-month preview', async () => {
  const { previewFlows } = await import('../src/schedule.js');
  const { validateDefinition, normalizeDefinition, describeDefinition } = await import('../src/definition.js');
  const def = normalizeDefinition({ label: 'Croissants', direction: 'in', unit: 'croissants', amount: 100,
    recurrence: { frequency: 'daily' }, changes: [{ effectiveFrom: '2027-01-01', type: 'add', value: 20 }] });
  assert.deepEqual(validateDefinition(def), []);
  assert.match(describeDefinition(def, 'en-GB'), /every day/);
  const r = previewFlows([def], '2026-12-08');
  assert.equal(r.flows.length, 90);
  assert.equal(r.flows[0].date, '2026-12-08');
  assert.equal(r.flows[23].date, '2026-12-31');
  assert.equal(r.flows[23].amount, 100);
  assert.equal(r.flows[24].amount, 120);
  const every2 = previewFlows([{ ...def, recurrence: { ...def.recurrence, interval: 2 } }], '2026-12-08');
  assert.deepEqual(every2.flows.slice(0, 3).map((f) => f.date), ['2026-12-08', '2026-12-10', '2026-12-12']);
});
