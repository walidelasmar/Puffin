// Reads a chart of accounts exported from QuickBooks Online (Settings >
// Chart of accounts > Run report > Export, as CSV or Excel) into accounts:
// { number, name, type, detail }. The export starts with a few title lines
// ("Account List", the company name...) before the header row, which names
// the columns: "Account #" (only when account numbers are on), "Full name"
// (or "Account"), "Type", "Detail type", then description and balance.

import { ACCOUNT_TYPES } from './accounts.js';

/** Split CSV text into rows of cells (quotes, doubled quotes, commas and newlines in quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = String(text ?? '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const squash = (x) => String(x ?? '').toLowerCase().replace(/[^a-z]/g, '');

// QBO type names as they appear in exports, in any case, singular or plural.
const TYPE_ALIASES = new Map();
for (const t of ACCOUNT_TYPES) TYPE_ALIASES.set(squash(t), t);
for (const [alias, t] of [
  ['accountsreceivable', 'Accounts receivable (A/R)'], ['ar', 'Accounts receivable (A/R)'],
  ['accountspayable', 'Accounts payable (A/P)'], ['ap', 'Accounts payable (A/P)'],
  ['othercurrentasset', 'Other Current Assets'], ['fixedasset', 'Fixed Assets'], ['otherasset', 'Other Assets'],
  ['creditcards', 'Credit Card'], ['othercurrentliability', 'Other Current Liabilities'],
  ['longtermliability', 'Long Term Liabilities'], ['expense', 'Expenses'], ['costofsales', 'Cost of Goods Sold'],
  ['otherexpenses', 'Other Expense'], ['otherincomes', 'Other Income'], ['bankaccount', 'Bank'], ['bankaccounts', 'Bank'],
]) TYPE_ALIASES.set(alias, t);

/** The QBO account type a cell names, or null. */
export function toAccountType(x) {
  return TYPE_ALIASES.get(squash(x)) || null;
}

const COLS = {
  number: /^(account\s*(#|no\.?|number|num)|acct\.?\s*(#|no\.?)?|number|num\.?|#)$/i,
  name: /^(full\s*name|account(\s*name)?|name)$/i,
  type: /^(account\s*)?type$/i,
  detail: /^detail\s*type$/i,
};

/**
 * Turn the rows of a QBO export into accounts.
 * @returns {{ accounts: Array<{number:string,name:string,type:string,detail:string}>, skipped: number, error?: string }}
 */
export function accountsFromRows(rows) {
  const clean = (rows || []).map((r) => (r || []).map((c) => String(c ?? '').trim()));
  const h = clean.findIndex((r) => r.some((c) => COLS.type.test(c)) && r.some((c) => COLS.name.test(c)));
  if (h < 0) return { accounts: [], skipped: 0, error: 'This file does not look like a QuickBooks Online chart of accounts: no "Full name" and "Type" columns.' };
  const head = clean[h];
  const col = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex((c) => re.test(c))]));
  const accounts = [];
  const seen = new Set();
  let skipped = 0;
  for (const r of clean.slice(h + 1)) {
    const name = r[col.name] || '';
    if (!name && r.every((c) => !c)) continue;                    // blank line
    const type = toAccountType(r[col.type]);
    if (!name || !type || seen.has(name.toLowerCase())) { if (name || r[col.type]) skipped++; continue; }
    seen.add(name.toLowerCase());
    accounts.push({
      number: col.number >= 0 ? (r[col.number] || '') : '',
      name,
      type,
      detail: col.detail >= 0 ? (r[col.detail] || '') : '',
    });
  }
  if (!accounts.length) return { accounts, skipped, error: 'No accounts with a QuickBooks Online type were found in this file.' };
  return { accounts, skipped };
}
