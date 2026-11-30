import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, tryEvaluate } from '../src/expression.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('basic arithmetic and precedence', () => {
  assert.equal(evaluate('1200'), 1200);
  assert.equal(evaluate('2 + 3 * 4'), 14);
  assert.equal(evaluate('(2 + 3) * 4'), 20);
  assert.equal(evaluate('2^3^2'), 512);
  assert.equal(evaluate('-5 + 10'), 5);
  assert.equal(evaluate('= 10 / 4'), 2.5);
});

test('number formats', () => {
  assert.equal(evaluate('1 200'), 1200);
  assert.equal(evaluate('1 200 000'), 1200000);
  assert.equal(evaluate('1_500'), 1500);
  assert.equal(evaluate('1200,50'), 1200.5);
  assert.equal(evaluate('12k'), 12000);
  assert.equal(evaluate('1.5m'), 1500000);
  assert.equal(evaluate('2bn'), 2e9);
  assert.equal(evaluate('12 x 450'), 5400);
  assert.equal(evaluate('12×450 ÷ 2'), 2700);
});

test('percentages', () => {
  close(evaluate('15%'), 0.15);
  close(evaluate('1000 * 20%'), 200);
  close(evaluate('1000 + 10%'), 1100);
  close(evaluate('1000 - 10%'), 900);
  close(evaluate('3500 * 12 - 5%'), 39900);
});

test('functions', () => {
  assert.equal(evaluate('round(10 / 3, 2)'), 3.33);
  assert.equal(evaluate('max(100, 250; 50)'), 250);
  assert.equal(evaluate('min(100, 250)'), 100);
  assert.equal(evaluate('abs(-4)'), 4);
});

test('errors are reported, never executed', () => {
  for (const bad of ['', '1 +', '(1 + 2', '1 / 0', 'alert(1)', '1,200', '1..2', '2 ** 3', 'process.exit()']) {
    const r = tryEvaluate(bad);
    assert.equal(r.ok, false, `expected failure for "${bad}"`);
  }
});
