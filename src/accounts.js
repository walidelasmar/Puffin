// Chart of accounts, in the QuickBooks Online (QBO) structure: every account
// has a QBO account type and a detail type, and the chart is listed in QBO's
// type order (balance sheet first, then income statement).

/** QBO account types, in the order QBO lists them. */
export const ACCOUNT_TYPES = [
  'Bank',
  'Accounts receivable (A/R)',
  'Other Current Assets',
  'Fixed Assets',
  'Other Assets',
  'Accounts payable (A/P)',
  'Credit Card',
  'Other Current Liabilities',
  'Long Term Liabilities',
  'Equity',
  'Income',
  'Cost of Goods Sold',
  'Expenses',
  'Other Income',
  'Other Expense',
];

// [number, name, type, detail type]
const GENERIC = [
  ['1000', 'Checking', 'Bank', 'Checking'],
  ['1010', 'Savings', 'Bank', 'Savings'],
  ['1100', 'Accounts Receivable (A/R)', 'Accounts receivable (A/R)', 'Accounts Receivable (A/R)'],
  ['1200', 'Inventory Asset', 'Other Current Assets', 'Inventory'],
  ['1210', 'Prepaid Expenses', 'Other Current Assets', 'Prepaid Expenses'],
  ['1220', 'Undeposited Funds', 'Other Current Assets', 'Undeposited Funds'],
  ['1500', 'Furniture and Equipment', 'Fixed Assets', 'Furniture & Fixtures'],
  ['1510', 'Accumulated Depreciation', 'Fixed Assets', 'Accumulated Depreciation'],
  ['1800', 'Security Deposits', 'Other Assets', 'Security Deposits'],
  ['2000', 'Accounts Payable (A/P)', 'Accounts payable (A/P)', 'Accounts Payable (A/P)'],
  ['2100', 'Company Credit Card', 'Credit Card', 'Credit Card'],
  ['2200', 'Payroll Liabilities', 'Other Current Liabilities', 'Payroll Tax Payable'],
  ['2210', 'Sales Tax Payable', 'Other Current Liabilities', 'Sales Tax Payable'],
  ['2700', 'Notes Payable', 'Long Term Liabilities', 'Notes Payable'],
  ['3000', 'Opening Balance Equity', 'Equity', 'Opening Balance Equity'],
  ['3100', "Owner's Investment", 'Equity', "Owner's Equity"],
  ['3900', 'Retained Earnings', 'Equity', 'Retained Earnings'],
  ['4000', 'Sales of Product Income', 'Income', 'Sales of Product Income'],
  ['4100', 'Services', 'Income', 'Service/Fee Income'],
  ['4900', 'Discounts Given', 'Income', 'Discounts/Refunds Given'],
  ['5000', 'Cost of Goods Sold', 'Cost of Goods Sold', 'Supplies & Materials - COGS'],
  ['6000', 'Advertising & Marketing', 'Expenses', 'Advertising/Promotional'],
  ['6100', 'Bank Charges & Fees', 'Expenses', 'Bank Charges'],
  ['6200', 'Insurance', 'Expenses', 'Insurance'],
  ['6300', 'Legal & Professional Services', 'Expenses', 'Legal & Professional Fees'],
  ['6400', 'Meals & Entertainment', 'Expenses', 'Entertainment Meals'],
  ['6500', 'Office Supplies & Software', 'Expenses', 'Office/General Administrative Expenses'],
  ['6600', 'Payroll Expenses', 'Expenses', 'Payroll Expenses'],
  ['6700', 'Rent & Lease', 'Expenses', 'Rent or Lease of Buildings'],
  ['6800', 'Repairs & Maintenance', 'Expenses', 'Repair & Maintenance'],
  ['6900', 'Taxes & Licenses', 'Expenses', 'Taxes Paid'],
  ['7000', 'Travel', 'Expenses', 'Travel'],
  ['7100', 'Utilities', 'Expenses', 'Utilities'],
  ['8000', 'Interest Earned', 'Other Income', 'Interest Earned'],
  ['9000', 'Depreciation', 'Other Expense', 'Depreciation'],
];

/** A fresh copy of the generic chart of accounts. */
export function genericChart() {
  return GENERIC.map(([number, name, type, detail]) => ({ number, name, type, detail }));
}

/** The divisions the app starts with. */
export function defaultDivisions() {
  return [
    { id: 'd-ny', name: 'Puffin New York', accounts: genericChart() },
    { id: 'd-sf', name: 'Puffin San Francisco', accounts: genericChart() },
  ];
}

/** Accounts sorted in QBO order: by type, then by number, then by name. */
export function sortAccounts(accounts) {
  const rank = (t) => { const i = ACCOUNT_TYPES.indexOf(t); return i < 0 ? ACCOUNT_TYPES.length : i; };
  return [...accounts].sort((a, b) => rank(a.type) - rank(b.type)
    || String(a.number || '').localeCompare(String(b.number || ''), undefined, { numeric: true })
    || a.name.localeCompare(b.name));
}

// Where each type's numbers start, for numbering new accounts.
const TYPE_START = {
  'Bank': 1000, 'Accounts receivable (A/R)': 1100, 'Other Current Assets': 1200, 'Fixed Assets': 1500, 'Other Assets': 1800,
  'Accounts payable (A/P)': 2000, 'Credit Card': 2100, 'Other Current Liabilities': 2200, 'Long Term Liabilities': 2700,
  'Equity': 3000, 'Income': 4000, 'Cost of Goods Sold': 5000, 'Expenses': 6000, 'Other Income': 8000, 'Other Expense': 9000,
};

/** A free number for a new account of this type: 10 after the type's highest number, or where the type starts. */
export function nextNumber(accounts, type) {
  const used = new Set(accounts.map((a) => String(a.number)));
  const same = accounts.filter((a) => a.type === type).map((a) => parseInt(a.number, 10)).filter(Number.isFinite);
  let n = same.length ? Math.max(...same) + 10 : (TYPE_START[type] ?? 9000);
  while (used.has(String(n))) n += 1;
  return String(n);
}
