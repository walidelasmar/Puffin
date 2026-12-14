import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSpans, isRecognized, locateSpans, splitValue, widenValues } from '../src/indicators.js';
import { diff, applyEdit, pin, compose, toHTML, numberRange } from '../src/capsules.js';

const show = (t) => findSpans(t).map((s) => `${s.kind[0]}:${s.text}`);

test('spans: the rent sentence', () => {
  assert.deepEqual(show("I pay rent once a month, on the 15th. It's $2000 and it's due to increase by $500 in January 2027."),
    ['t:once a month', 't:15th', 'v:$2000', 'v:$500', 't:January 2027']);
});

test('spans: non-financial and other languages', () => {
  assert.deepEqual(show('We deliver 40 tons of wheat at the end of every quarter'), ['v:40 tons of wheat', 't:end of every quarter']);
  assert.deepEqual(show('We harvest a ton of wheat every July, starting next year'), ['v:a ton of wheat', 't:every July', 't:starting next year']);
  assert.deepEqual(show('Je paie 1 200 € de loyer le 5 de chaque mois'), ['v:1 200 €', 't:5', 't:chaque mois']);
  assert.deepEqual(show('Pago 500 euros cada mes a partir de marzo de 2027'), ['v:500 euros', 't:cada mes', 't:marzo de 2027']);
  assert.deepEqual(show('Car loan: 36 payments of $415 on the 5th of each month, first one on 5 February 2027.'),
    ['t:36 payments', 'v:$415', 't:5th', 't:each month', 't:5 February 2027']);
});

test('isRecognized checks a capsule on its own', () => {
  assert.ok(isRecognized('every month', 'timing'));
  assert.ok(isRecognized('March 2027', 'timing'));
  assert.ok(isRecognized('$2,500', 'value'));
  assert.ok(isRecognized('12 tons', 'value'));
  assert.ok(!isRecognized('blah', 'timing'));
  assert.ok(!isRecognized('lots', 'value'));
  assert.ok(!isRecognized('every month', 'value'));
});

test('locateSpans places Claude spans in the text', () => {
  const t = 'Pay $500 now and $500 next spring';
  assert.deepEqual(locateSpans(t, [{ text: '$500', kind: 'value' }, { text: '$500', kind: 'value' }, { text: 'next spring', kind: 'timing' }, { text: 'missing', kind: 'value' }])
    .map((s) => [s.start, s.text]), [[4, '$500'], [17, '$500'], [22, 'next spring']]);
});

test('diff finds the changed region', () => {
  assert.deepEqual(diff('abc', 'abXc'), { start: 2, oldEnd: 2, inserted: 1 });
  assert.deepEqual(diff('abc', 'ac'), { start: 1, oldEnd: 2, inserted: 0 });
  assert.deepEqual(diff('aaa', 'aaaa'), { start: 3, oldEnd: 3, inserted: 1 });
});

test('editing a clicked capsule keeps it a capsule and resizes it', () => {
  const before = 'Rent $2000 every month';
  const cap = pin({ start: 5, end: 10, kind: 'value' });           // "$2000"
  // the capsule is selected and replaced by "$2500 or so"
  const after = 'Rent $2500 or so every month';
  const { pinned, edited } = applyEdit([cap], before, after, cap.id);
  assert.deepEqual(edited, [cap.id]);
  assert.equal(after.slice(pinned[0].start, pinned[0].end), '$2500 or so');
});

test('typing elsewhere shifts or leaves pinned capsules', () => {
  const cap = { ...pin({ start: 5, end: 10, kind: 'value' }), edited: true };
  const before = 'Rent $2000 every month';
  let r = applyEdit([cap], before, 'My Rent $2000 every month', null);
  assert.equal(r.pinned[0].start, 8);
  r = applyEdit([cap], before, 'Rent $2000, every month', null);     // typed right after it, not editing it
  assert.deepEqual([r.pinned[0].start, r.pinned[0].end], [5, 10]);
  assert.deepEqual(r.edited, []);
  r = applyEdit([cap], before, 'Rent  every month', cap.id);          // all deleted -> capsule gone
  assert.equal(r.pinned.length, 0);
});

test('compose and toHTML', () => {
  const text = 'Pay $5 <now> monthly';
  const caps = compose([{ id: 'p1', start: 4, end: 6, kind: 'value', status: 'error' }], [{ start: 4, end: 6, kind: 'value' }, { start: 13, end: 20, kind: 'timing' }]);
  assert.equal(caps.length, 2);
  assert.equal(toHTML(text, caps, 'p1'),
    'Pay <span class="cap value error active" data-id="p1">$5</span> &lt;now&gt; <span class="cap timing" data-id="a13-20">monthly</span>');
  assert.ok(toHTML('a\n', []).endsWith('<br data-end>'));
});

test('value capsules include the unit, whatever it is', () => {
  assert.deepEqual(show('We deliver 3 tons every month'), ['v:3 tons', 't:every month']);
  assert.deepEqual(show('We sell 300 croissants every day'), ['v:300 croissants', 't:every day']);
  assert.deepEqual(show('25 kg monthly'), ['v:25 kg', 't:monthly']);
  assert.deepEqual(show('Pay $2000 monthly'), ['v:$2000', 't:monthly']);
  assert.deepEqual(show('12k bottles per month'), ['v:12k bottles', 't:per month']);
  assert.deepEqual(show('12 sacks of flour each week'), ['v:12 sacks of flour', 't:each week']);
  assert.deepEqual(show('3 tons and 2 weeks later'), ['v:3 tons']);   // "2 weeks" is a duration
  assert.deepEqual(show('We sell 100 croissants per day'), ['v:100 croissants', 't:per day']);
  assert.deepEqual(show('We sell 100 croissants a day'), ['v:100 croissants', 't:a day']);
});

test('splitValue separates the number from its currency or unit', () => {
  const parts = (t) => { const p = splitValue(t); return [t.slice(0, p.prefix), t.slice(p.prefix, p.prefix + p.number), t.slice(p.prefix + p.number)]; };
  assert.deepEqual(parts('3 tons'), ['', '3', ' tons']);
  assert.deepEqual(parts('$2,000'), ['$', '2,000', '']);
  assert.deepEqual(parts('40 tons of wheat'), ['', '40', ' tons of wheat']);
  assert.deepEqual(parts('USD 500'), ['USD ', '500', '']);
  assert.deepEqual(parts('3%'), ['', '3', '%']);
  assert.deepEqual(parts('lots'), ['', 'lots', '']);
});

test('Claude spans are widened to include the unit', () => {
  const t = 'We deliver 3 tons every month';
  assert.deepEqual(widenValues(t, locateSpans(t, [{ text: '3', kind: 'value' }, { text: 'every month', kind: 'timing' }])).map((s) => s.text), ['3 tons', 'every month']);
});

test('editing a value capsule changes only the number', () => {
  const before = 'We deliver 3 tons every month';
  const cap = pin({ start: 11, end: 17, kind: 'value' }, before);   // "3 tons"
  const n = numberRange(cap);
  assert.equal(before.slice(n.start, n.end), '3');
  const after = 'We deliver 250 tons every month';                  // "3" replaced by "250"
  const r = applyEdit([cap], before, after, cap.id);
  assert.deepEqual(r.edited, [cap.id]);
  assert.equal(after.slice(r.pinned[0].start, r.pinned[0].end), '250 tons');
  const n2 = numberRange(r.pinned[0]);
  assert.equal(after.slice(n2.start, n2.end), '250');
});

test('Backspace after a capsule or Delete before it dissolves it', () => {
  const before = 'We deliver 3 tons every month';
  const cap = { ...pin({ start: 11, end: 17, kind: 'value' }, before), edited: true };
  let r = applyEdit([cap], before, 'We deliver 3 ton every month', null);   // Backspace after "tons"
  assert.equal(r.pinned.length, 0);
  r = applyEdit([cap], before, 'We deliver3 tons every month', null);      // Delete just before it: outside, kept
  assert.equal(r.pinned.length, 1);
  r = applyEdit([cap], before, 'We deliver  tons every month', null);      // Delete of its first character
  assert.equal(r.pinned.length, 0);
  // ...and detection redraws a capsule while the words still read as a value
  assert.deepEqual(show('We deliver 3 ton every month'), ['v:3 ton', 't:every month']);
});

test('division names typed in the text become division spans', async () => {
  const { findNames, isName, withNames } = await import('../src/indicators.js');
  const names = ['Puffin New York', 'Puffin San Francisco', 'Puffin New York City'];
  const t = 'Rent for puffin new  york is $2000 a month; Puffin New York City pays $500. Puffin New Yorker is not one.';
  assert.deepEqual(findNames(t, names).map((s) => s.text), ['puffin new  york', 'Puffin New York City']);
  assert.ok(isName(' puffin  san francisco ', names));
  assert.ok(!isName('Puffin Lyon', names));
  const merged = withNames(findSpans(t), findNames(t, names));
  assert.deepEqual(merged.filter((s) => s.kind === 'division').length, 2);
  assert.ok(merged.some((s) => s.kind === 'value' && s.text === '$2000'));
});

test('an edit next to identical characters lands where the caret says', () => {
  // a space typed at the end of "Puffin", before " pays"
  assert.deepEqual(diff('Puffin pays', 'Puffin  pays', 7), { start: 6, oldEnd: 6, inserted: 1 });
  assert.deepEqual(diff('Puffin pays', 'Puffin  pays', 8), { start: 7, oldEnd: 7, inserted: 1 });
  assert.deepEqual(diff('Puffin pays', 'Puffin  pays'), { start: 7, oldEnd: 7, inserted: 1 });   // no caret: as before
  // Backspace of one of two spaces
  assert.deepEqual(diff('a  b', 'a b', 1), { start: 1, oldEnd: 2, inserted: 0 });
  // the active capsule keeps a space typed at its end
  const cap = { id: 'p1', start: 0, end: 6, kind: 'division', status: 'ok', edited: false, prefix: 0, suffix: 0 };
  const r = applyEdit([cap], 'Puffin pays', 'Puffin  pays', 'p1', 7);
  assert.equal(r.pinned[0].end, 7);
});

test('long dependency capsules show 40 characters, with "..." in the middle', async () => {
  const { abbreviate, toHTML } = await import('../src/capsules.js');
  assert.equal(abbreviate('Puffin New York/Expenses/Shop rent'), null);          // 34 characters: shown whole
  const t = 'Puffin San Francisco/Expenses/Shop rent and utilities';
  const [h, m, tl] = abbreviate(t);
  assert.equal(h + m + tl, t);
  assert.equal(`${h}...${tl}`.length, 40);
  assert.equal(`${h}...${tl}`, 'Puffin San Francisc...rent and utilities');
  const html = toHTML(`See ${t}.`, [{ id: 'p1', start: 4, end: 4 + t.length, kind: 'dependency', status: 'ok' }]);
  assert.match(html, /title="Puffin San Francisco\/Expenses\/Shop rent and utilities"/);
  assert.match(html, /<span class="mid">o\/Expenses\/Shop <\/span>/);
});

test('money values: currency symbols, codes and words', async () => {
  const { isMoney } = await import('../src/indicators.js');
  for (const t of ['$2000', '1 200 €', '500 dollars', 'USD 40', '£300', 'US$3k', '20 euros']) assert.ok(isMoney(t), t);
  for (const t of ['40 tons of wheat', '3 tons', '25 kg', '20%', '300 croissants', '12 pounds']) assert.ok(!isMoney(t), t);
});
