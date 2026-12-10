import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCOUNT_TYPES, genericChart, defaultDivisions, sortAccounts } from '../src/accounts.js';

test('the generic chart follows the QBO structure', () => {
  const chart = genericChart();
  for (const a of chart) {
    assert.ok(ACCOUNT_TYPES.includes(a.type), `${a.name}: unknown type ${a.type}`);
    assert.ok(a.name && a.detail && a.number, a.name);
  }
  assert.equal(new Set(chart.map((a) => a.number)).size, chart.length, 'numbers are unique');
  assert.equal(new Set(chart.map((a) => a.name)).size, chart.length, 'names are unique');
  const order = sortAccounts(chart).map((a) => ACCOUNT_TYPES.indexOf(a.type));
  assert.deepEqual(order, [...order].sort((x, y) => x - y));
});

test('two starting divisions, each with its own copy of the chart', () => {
  const [ny, sf] = defaultDivisions();
  assert.equal(ny.name, 'Puffin New York');
  assert.equal(sf.name, 'Puffin San Francisco');
  ny.accounts[0].name = 'Changed';
  assert.equal(sf.accounts[0].name, 'Checking');
});
