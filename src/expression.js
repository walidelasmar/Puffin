// Puffin — safe arithmetic expression evaluator for amount fields.
//
// Turns text such as "1 200 * 12 - 5%" or "(4500 + 350) / 3" into a number
// without using eval(). Supported syntax:
//   numbers      1200   1200.50   1200,50   1 200   1_200   12k   1.5m   2bn
//   operators    +  -  *  /  ^  (also × ÷ x between numbers)
//   percent      15%  -> 0.15 ;  a + 10%  -> a * 1.10 ;  a - 10%  -> a * 0.90
//   grouping     ( )
//   functions    round(x [, decimals])  min(a, b, ...)  max(a, b, ...)  abs(x)
//                floor(x)  ceil(x)
// A leading "=" (spreadsheet habit) is ignored.
//   variables    A, B, ... when given values: evaluate("2*A + B", { A: 10, B: 3 })

const SUFFIXES = { k: 1e3, m: 1e6, bn: 1e9 };

const FUNCTIONS = {
  round: (x, d = 0) => {
    const f = 10 ** d;
    return Math.round((x + Number.EPSILON) * f) / f;
  },
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
  abs: (x) => Math.abs(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
};

export class ExpressionError extends Error {
  constructor(message, position) {
    super(message);
    this.name = 'ExpressionError';
    this.position = position;
  }
}

function tokenize(input, vars = null) {
  const tokens = [];
  let i = 0;
  const s = input;

  while (i < s.length) {
    const c = s[i];

    if (/\s/.test(c)) { i++; continue; }

    // Number: digits with optional thousands spaces/underscores and one decimal mark.
    if (/[0-9.]/.test(c)) {
      const start = i;
      let raw = '';
      while (i < s.length) {
        const ch = s[i];
        if (/[0-9]/.test(ch)) { raw += ch; i++; continue; }
        if (ch === '.') { raw += '.'; i++; continue; }
        if (ch === ',' && /^[0-9]/.test(s.slice(i + 1))) {
          // "1200,50" is a decimal comma; "1,200" is ambiguous (thousands or decimal?) so we refuse it.
          if (/^[0-9]{3}(?![0-9])/.test(s.slice(i + 1)) && !raw.includes('.')) {
            throw new ExpressionError(`Ambiguous "${s.slice(start, i + 4)}": write 1200 or 1 200 for thousands, 1.2 for a decimal`, start);
          }
          raw += '.'; i++; continue;
        }
        // A space or underscore followed by exactly three digits is a thousands separator.
        if ((ch === ' ' || ch === '_') && /^[0-9]{3}(?![0-9])/.test(s.slice(i + 1)) && /[0-9]$/.test(raw)) {
          i++; continue;
        }
        break;
      }
      if ((raw.match(/\./g) || []).length > 1) {
        throw new ExpressionError(`Invalid number "${s.slice(start, i)}" (use one decimal mark, no thousands commas)`, start);
      }
      if (raw === '.') throw new ExpressionError('Unexpected decimal mark', start);
      let value = parseFloat(raw);
      // Magnitude suffix: k, m, bn (case-insensitive), not followed by more letters.
      const suf = /^(bn|k|m)(?![a-z])/i.exec(s.slice(i));
      if (suf) { value *= SUFFIXES[suf[1].toLowerCase()]; i += suf[1].length; }
      tokens.push({ type: 'num', value, pos: start });
      continue;
    }

    if (/[a-z]/i.test(c)) {
      const start = i;
      while (i < s.length && /[a-z]/i.test(s[i])) i++;
      const raw = s.slice(start, i), word = raw.toLowerCase();
      if (vars && Object.prototype.hasOwnProperty.call(vars, raw)) { tokens.push({ type: 'num', value: Number(vars[raw]) || 0, pos: start }); continue; }
      // "x" between operands means multiply (e.g. "12 x 450").
      if (word === 'x') { tokens.push({ type: 'op', value: '*', pos: start }); continue; }
      if (!(word in FUNCTIONS)) throw new ExpressionError(`Unknown word "${word}"`, start);
      tokens.push({ type: 'fn', value: word, pos: start });
      continue;
    }

    const map = { '×': '*', '÷': '/', '−': '-' };
    const op = map[c] || c;
    if ('+-*/^%(),;'.includes(op)) {
      // ";" is accepted as an argument separator (European spreadsheet habit).
      tokens.push({ type: op === ';' ? ',' : (op === '(' || op === ')' || op === ',' ? op : 'op'), value: op === ';' ? ',' : op, pos: i });
      i++;
      continue;
    }

    throw new ExpressionError(`Unexpected character "${c}"`, i);
  }
  return tokens;
}

// Recursive-descent parser. Each parse function returns { value, isPercent }
// so that "a + 10%" can be read as a 10% increase on a.
function parse(tokens) {
  let p = 0;
  const peek = () => tokens[p];
  const next = () => tokens[p++];
  const atOp = (...ops) => peek() && peek().type === 'op' && ops.includes(peek().value);

  function expect(type) {
    const t = next();
    if (!t || t.type !== type) {
      throw new ExpressionError(`Expected "${type}"`, t ? t.pos : undefined);
    }
    return t;
  }

  function additive() {
    let left = multiplicative();
    while (atOp('+', '-')) {
      const op = next().value;
      const right = multiplicative();
      let v;
      if (right.isPercent && !left.isPercent) {
        v = op === '+' ? left.value * (1 + right.value) : left.value * (1 - right.value);
      } else {
        v = op === '+' ? left.value + right.value : left.value - right.value;
      }
      left = { value: v, isPercent: false };
    }
    return left;
  }

  function multiplicative() {
    let left = unary();
    while (atOp('*', '/')) {
      const op = next().value;
      const right = unary();
      if (op === '/' && right.value === 0) throw new ExpressionError('Division by zero');
      left = { value: op === '*' ? left.value * right.value : left.value / right.value, isPercent: false };
    }
    return left;
  }

  function unary() {
    if (atOp('-')) { next(); const v = unary(); return { value: -v.value, isPercent: v.isPercent }; }
    if (atOp('+')) { next(); return unary(); }
    return power();
  }

  function power() {
    const base = postfix();
    if (atOp('^')) {
      next();
      const exp = unary(); // right-associative
      return { value: base.value ** exp.value, isPercent: false };
    }
    return base;
  }

  function postfix() {
    let v = primary();
    while (atOp('%')) { next(); v = { value: v.value / 100, isPercent: true }; }
    return v;
  }

  function primary() {
    const t = next();
    if (!t) throw new ExpressionError('Expression ends too early');
    if (t.type === 'num') return { value: t.value, isPercent: false };
    if (t.type === '(') {
      const v = additive();
      expect(')');
      return { value: v.value, isPercent: false };
    }
    if (t.type === 'fn') {
      expect('(');
      const args = [];
      if (!(peek() && peek().type === ')')) {
        args.push(additive().value);
        while (peek() && peek().type === ',') { next(); args.push(additive().value); }
      }
      expect(')');
      return { value: FUNCTIONS[t.value](...args), isPercent: false };
    }
    throw new ExpressionError(`Unexpected "${t.value}"`, t.pos);
  }

  const result = additive();
  if (p < tokens.length) throw new ExpressionError(`Unexpected "${peek().value}"`, peek().pos);
  return result.value;
}

/**
 * Evaluate an amount expression. Throws ExpressionError on invalid input.
 * @param {string} input
 * @returns {number}
 */
export function evaluate(input, vars = null) {
  if (typeof input !== 'string') throw new ExpressionError('Expression must be text');
  const text = input.trim().replace(/^=/, '');
  if (!text) throw new ExpressionError('Empty expression');
  const value = parse(tokenize(text, vars));
  if (!Number.isFinite(value)) throw new ExpressionError('Result is not a finite number');
  return value;
}

/** Non-throwing variant for live UI feedback. */
export function tryEvaluate(input) {
  try {
    return { ok: true, value: evaluate(input) };
  } catch (e) {
    if (e instanceof ExpressionError) return { ok: false, error: e.message, position: e.position };
    throw e;
  }
}
