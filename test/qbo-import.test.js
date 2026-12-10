import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, accountsFromRows, toAccountType } from '../src/qbo-import.js';

const EXPORT = `Account List
Puffin Bakery LLC

Account #,Full name,Type,Detail type,Description,Total balance
1000,Checking,Bank,Checking,,"12,450.00"
1100,Accounts Receivable (A/R),Accounts receivable (A/R),Accounts Receivable (A/R),,0.00
6700,Rent & Lease,Expenses,Rent or Lease of Buildings,"Shop rent, Lyon",
,Utilities:Electricity,Expenses,Utilities,,
4000,Sales,Income,Sales of Product Income,,
9999,Mystery,Not a type,,,

TOTAL,,,,,"12,450.00"
`;

test('parseCsv handles quotes, commas in quotes and blank lines', () => {
  const rows = parseCsv('a,"b, c","d ""e"""\n\nx');
  assert.deepEqual(rows, [['a', 'b, c', 'd "e"'], [''], ['x']]);
});

test('reads a QBO Account List export', () => {
  const r = accountsFromRows(parseCsv(EXPORT));
  assert.equal(r.error, undefined);
  assert.deepEqual(r.accounts.map((a) => [a.number, a.name, a.type, a.detail]), [
    ['1000', 'Checking', 'Bank', 'Checking'],
    ['1100', 'Accounts Receivable (A/R)', 'Accounts receivable (A/R)', 'Accounts Receivable (A/R)'],
    ['6700', 'Rent & Lease', 'Expenses', 'Rent or Lease of Buildings'],
    ['', 'Utilities:Electricity', 'Expenses', 'Utilities'],
    ['4000', 'Sales', 'Income', 'Sales of Product Income'],
  ]);
  assert.equal(r.skipped, 1);   // "Mystery" (unknown type); the TOTAL line is a footer, not an account
});

test('an export without account numbers, and with "Account" as the name column', () => {
  const r = accountsFromRows(parseCsv('Account,Type,Detail Type\nSavings,bank,Savings\nTravel,Expense,Travel'));
  assert.deepEqual(r.accounts.map((a) => [a.number, a.name, a.type]), [['', 'Savings', 'Bank'], ['', 'Travel', 'Expenses']]);
});

test('a file that is not a chart of accounts', () => {
  assert.match(accountsFromRows(parseCsv('Date,Amount\n2026-01-01,5')).error, /does not look like/);
  assert.equal(toAccountType('Other Current Liability'), 'Other Current Liabilities');
  assert.equal(toAccountType('Accounts Payable'), 'Accounts payable (A/P)');
});
