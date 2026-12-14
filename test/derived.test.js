import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDerived, validateDerived, deriveFlows, periodOf, rootNames, toSeries, variablesOf } from '../src/derived.js';

const W = { from: '2027-01-01', to: '2027-12-31' };
const monthly = (amount, months = 12, day = 15) => Array.from({ length: months }, (_, i) => ({ date: `2027-${String(i + 1).padStart(2, '0')}-${day}`, amount }));

test('variable names skip X', () => {
  assert.deepEqual(rootNames(3), ['A', 'B', 'C']);
  assert.ok(!rootNames(25).includes('X'));
  assert.deepEqual(variablesOf('2*A + B - max(C, 0)'), ['A', 'B', 'C']);
});

test('simple arithmetic, date by date: A x2 + B', () => {
  const d = normalizeDerived({ label: 'Mix', direction: 'out', unit: 'USD', derived: { expression: 'A x2 + B' } });
  assert.deepEqual(validateDerived(d, ['A', 'B']), []);
  const f = deriveFlows(d, { A: monthly(1000, 3), B: [{ date: '2027-02-15', amount: 50 }, { date: '2027-02-20', amount: 7 }] }, W);
  assert.deepEqual(f.map((x) => [x.date, x.amount, x.signedAmount]), [
    ['2027-01-15', 2000, -2000], ['2027-02-15', 2050, -2050], ['2027-02-20', 7, -7], ['2027-03-15', 2000, -2000],
  ]);
});

test('quarterly tax: 15% of each quarter\'s total, paid 15 days after the quarter ends', () => {
  const d = normalizeDerived({ label: 'Tax', direction: 'out', unit: 'USD', derived: { expression: '15% x A', aggregate: 'quarterly', lagDays: 15 } });
  assert.equal(d.derived.aggregate, 'quarter');
  const f = deriveFlows(d, { A: monthly(10000) }, { from: '2027-01-01', to: '2028-01-31' });
  assert.deepEqual(f.map((x) => [x.date, x.amount]), [
    ['2027-04-15', 4500], ['2027-07-15', 4500], ['2027-10-15', 4500], ['2028-01-15', 4500],
  ]);
});

test('periods', () => {
  assert.deepEqual(periodOf('2027-05-20', 'quarter'), { key: '2027-Q2', end: '2027-06-30' });
  assert.deepEqual(periodOf('2027-02-10', 'month'), { key: '2027-02', end: '2027-02-28' });
  assert.deepEqual(periodOf('2027-01-06', 'week'), { key: '2027-01-04', end: '2027-01-10' });   // Wed -> Mon..Sun
  assert.equal(periodOf('2027-11-30', 'year').end, '2027-12-31');
});

test('bad formulas and dates outside the window', () => {
  assert.match(validateDerived(normalizeDerived({ derived: { expression: '2 *' } }), ['A']).join(), /Formula/);
  assert.match(validateDerived(normalizeDerived({ derived: { expression: '3' } })).join(), /no other trend/);
  assert.match(validateDerived(normalizeDerived({ derived: { expression: 'A + B' } }), ['A']).join(), /Unknown trend B/);
  const d = normalizeDerived({ derived: { expression: 'A / B' } });
  assert.deepEqual(deriveFlows(d, { A: [{ date: '2027-01-01', amount: 5 }], B: [] }, W), []);   // division by 0: skipped
  assert.deepEqual(toSeries([{ date: '2027-01-01', amount: 2 }, { date: '2027-01-01', amount: 3 }]), [{ date: '2027-01-01', amount: 5 }]);
});

test('the interpreter reads a derived definition', async () => {
  const { interpret, buildPrompt } = await import('../src/interpret.js');
  const roots = [{ name: 'A', text: 'Puffin New York/Income/NY sales', label: 'NY sales', unit: 'USD' }];
  assert.match(buildPrompt('x', { today: '2026-12-14', roots }).system, /A: the trend "NY sales"/);
  assert.doesNotMatch(buildPrompt('x', { today: '2026-12-14' }).system, /roots/);
  const fake = async () => JSON.stringify({ hasTiming: true, hasValue: true, spans: [], movements: [
    { label: 'Tax', direction: 'out', unit: 'USD', category: null, derived: { expression: '15% x A', aggregate: 'quarter', lagDays: 15 } },
    { label: 'Bad', direction: 'out', unit: 'USD', derived: { expression: 'B * 2' } },
  ] });
  const r = await interpret('Puffin New York pays 15% x ...', fake, { today: '2026-12-14', roots });
  assert.deepEqual(r.movements[0].errors, []);
  assert.equal(r.movements[0].definition.derived.lagDays, 15);
  assert.match(r.movements[1].errors.join(), /Unknown trend B/);
});
