import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDefinition, validateDefinition, describeDefinition } from '../src/definition.js';
import { generateFlows, generateAllFlows, monthlySummary, amountOn } from '../src/schedule.js';
import { interpret, extractJson } from '../src/interpret.js';

const def = (over = {}) => normalizeDefinition({
  label: 'Rent', direction: 'out', currency: 'USD', amount: 2000,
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
  const bad = normalizeDefinition({ label: '', direction: 'sideways', currency: 'dollars', amount: null,
    recurrence: { frequency: 'fortnightly', dayOfMonth: 40 }, changes: [{ effectiveFrom: 'Jan 2027', type: 'add', value: '500' }] });
  const fields = validateDefinition(bad).map((e) => e.field);
  for (const f of ['label', 'direction', 'currency', 'amount', 'recurrence.frequency', 'recurrence.dayOfMonth', 'changes[0].effectiveFrom']) {
    assert.ok(fields.includes(f), `missing error for ${f}`);
  }
  // "500" as a string is coerced, so no error on the value.
  assert.ok(!fields.includes('changes[0].value'));
});

test('interpret: model output is extracted, normalized and checked', async () => {
  const fakeAnswer = '```json\n' + JSON.stringify({ movements: [{
    label: 'Rent', direction: 'out', currency: 'usd', category: 'Housing', amount: 2000,
    recurrence: { frequency: 'Monthly', interval: 1, dayOfMonth: 15, month: null, dayOfWeek: null, startDate: null, endDate: null, occurrences: null },
    changes: [{ effectiveFrom: '2027-01-01', type: 'add', value: 500 }],
    assumptions: ['The increase applies from the January 15 payment.'], questions: [],
  }] }) + '\n```';
  let seen;
  const result = await interpret('I pay rent once a month, on the 15th. It is $2000 and due to increase by $500 in January 2027',
    async (system, user) => { seen = { system, user }; return fakeAnswer; }, { today: '2026-11-30', locale: 'en-US' });
  assert.match(seen.system, /Today's date is 2026-11-30/);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].errors, []);
  assert.equal(result[0].definition.currency, 'USD');
  assert.equal(result[0].definition.recurrence.frequency, 'monthly');
  assert.ok(result[0].summary.startsWith('Pay $2,000.00 every month on the 15th.'));
});

test('extractJson tolerates surrounding text and rejects garbage', () => {
  assert.deepEqual(extractJson('Here you go: {"movements": []} hope it helps'), { movements: [] });
  assert.throws(() => extractJson('no json here'));
});
