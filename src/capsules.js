// Unit Projection — capsule bookkeeping for the editor.
//
// The text is the source of truth. Capsules are ranges over it:
//  - auto capsules come from detection (local, or Claude's spans) and are
//    recomputed on every change;
//  - pinned capsules are ones the user clicked to edit. They keep their
//    identity and kind while their text changes, and are checked 2 s after
//    the user stops typing in them.
//  - in a value capsule only the number is edited; the currency or unit
//    around it ("$", " tons of wheat") stays.
//  - any other edit that reaches into a capsule (Backspace right after it,
//    Delete right before it, typing in its unit) dissolves it into plain
//    text; detection then redraws a capsule if the text still reads as one.

import { splitValue } from './indicators.js';

let nextId = 1;

/**
 * Where one string differs from another: removed [start, oldEnd) of `before`,
 * replaced by `inserted` characters of `after`.
 */
export function diff(before, after, caret = null) {
  let p = 0;
  const max = Math.min(before.length, after.length);
  while (p < max && before[p] === after[p]) p++;
  let s = 0;
  while (s < max - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
  // A pure insertion or deletion next to identical characters can sit in several
  // places (a space typed before a space). The caret after the edit says where
  // it really happened; without it, the rightmost place is used.
  if (caret != null && p + s === max && before.length !== after.length) {
    const len = Math.abs(after.length - before.length);
    let lo = 0;
    while (lo < max && before[before.length - 1 - lo] === after[after.length - 1 - lo]) lo++;
    const left = max - lo;                                   // the leftmost place it can sit
    const want = before.length < after.length ? caret - len : caret;
    const start = Math.max(left, Math.min(p, want));
    return before.length < after.length
      ? { start, oldEnd: start, inserted: len }
      : { start, oldEnd: start + len, inserted: 0 };
  }
  return { start: p, oldEnd: before.length - s, inserted: after.length - p - s };
}

/**
 * Move pinned capsules to follow an edit. The active capsule (the one being
 * edited) absorbs edits at the edges of its number; any other capsule an edit
 * reaches into is dissolved (dropped, so detection takes over again).
 * Returns the new list and the ids that were edited.
 */
export function applyEdit(pinned, before, after, activeId = null, caret = null) {
  const { start, oldEnd, inserted } = diff(before, after, caret);
  const delta = inserted - (oldEnd - start);
  const edited = [];
  const out = [];
  for (const c of pinned) {
    const active = c.id === activeId;
    const n = numberRange(c);
    let next;
    if (active && start >= n.start && oldEnd <= n.end) {
      next = { ...c, end: c.end + delta, edited: true };
      edited.push(c.id);
    } else if (start < c.end && oldEnd > c.start) {
      continue;                                                      // edited as plain text: dissolve
    } else if (c.start >= oldEnd) {
      next = { ...c, start: c.start + delta, end: c.end + delta };
    } else {
      next = { ...c };
    }
    if (next.end > next.start) out.push(next);
  }
  return { pinned: out, edited };
}

/** The editable part of a capsule: the number of a value, all of a timing capsule. */
export function numberRange(c) {
  return { start: c.start + (c.prefix || 0), end: c.end - (c.suffix || 0) };
}

/** Is the range [a, b) inside the editable part of capsule c? */
export function inNumber(c, a, b = a) {
  const n = numberRange(c);
  return a >= n.start && b <= n.end;
}

/** Pin a capsule (from an auto span) so it keeps its identity while edited. */
export function pin(span, text) {
  const c = { id: `p${nextId++}`, start: span.start, end: span.end, kind: span.kind, status: 'ok', edited: false, prefix: 0, suffix: 0 };
  if (span.kind === 'value' && text != null) {
    const p = splitValue(text.slice(span.start, span.end));
    c.prefix = p.prefix; c.suffix = p.suffix;
  }
  return c;
}

/**
 * Capsules to draw: pinned ones, plus auto spans that don't overlap them.
 * Auto capsules get stable-ish ids from their position.
 */
export function compose(pinned, autoSpans) {
  const auto = autoSpans
    .filter((a) => !pinned.some((p) => a.start < p.end && p.start < a.end))
    .map((a) => ({ id: `a${a.start}-${a.end}`, start: a.start, end: a.end, kind: a.kind, status: 'ok', auto: true }));
  return [...pinned, ...auto].sort((a, b) => a.start - b.start);
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Longest any capsule shows; longer ones lose their middle to "...". */
export const SHOW_MAX = 40;

/**
 * How a dependency capsule's text is shown: all of it, or [head, middle, tail]
 * where the middle is hidden and "..." stands in for it, so that head + "..." +
 * tail is SHOW_MAX characters. The full text stays in the editor, so the caret
 * and the text model are unchanged; only what is shown is shorter.
 */
export function abbreviate(t, max = SHOW_MAX) {
  if (t.length <= max) return null;
  const keep = max - 3, head = Math.ceil(keep / 2), tail = keep - head;
  return [t.slice(0, head), t.slice(head, t.length - tail), t.slice(t.length - tail)];
}

/**
 * Classification capsules written one after the other with a "/" between them
 * ([division]/[category], [category]/[account], [division]/[category]/[account])
 * are shown as ONE capsule, in the colour of its first level. Each piece stays its
 * own capsule underneath (clicking it lists its level); only the look is joined.
 */
const CHAIN_KINDS = ['division', 'category', 'account'];
export function chainLinks(text, capsules) {
  const next = new Map(), group = new Map();
  for (let k = 0; k < capsules.length; k++) {
    const c = capsules[k], n = capsules[k + 1];
    const ci = CHAIN_KINDS.indexOf(c.kind);
    if (ci < 0 || !n || CHAIN_KINDS.indexOf(n.kind) !== ci + 1 || n.start !== c.end + 1 || text[c.end] !== '/') continue;
    next.set(c, n);
  }
  for (const c of capsules) {
    if ([...next.values()].includes(c) || !next.has(c)) continue;      // only group heads
    for (let x = c; x; x = next.get(x)) group.set(x, c.kind);
  }
  return { next, group };
}

/**
 * HTML for the editor: plain text with capsules wrapped in spans.
 * Every capsule (a joined classification capsule counting as one) longer than
 * SHOW_MAX characters loses its middle to "...": the full text stays in the
 * editor (hidden, skipped by the caret), and hovering shows all of it.
 * The capsule whose number is being edited is always shown in full.
 */
export function toHTML(text, capsules, activeId = null) {
  let html = '';
  let i = 0;
  const { next, group } = chainLinks(text, capsules);
  const joinedLeft = new Set(next.values());
  // what is shown as one capsule: a single capsule, or a joined group (head to last piece)
  const unitOf = new Map();
  for (const c of capsules) {
    if (joinedLeft.has(c)) continue;
    let last = c, members = [c];
    while (next.has(last)) { last = next.get(last); members.push(last); }
    const u = { start: c.start, end: last.end, members };
    const t = text.slice(u.start, u.end);
    u.title = t;
    const ab = members.some((m) => m.id === activeId) ? null : abbreviate(t);
    u.hide = ab ? [u.start + ab[0].length, u.end - ab[2].length] : null;
    for (const m of members) unitOf.set(m, u);
  }
  // the text from a to b, with the hidden middle and the "..." where the shown tail starts
  const piece = (a, b, u) => {
    if (!u.hide) return esc(text.slice(a, b));
    const [hs, he] = u.hide;
    let out = '';
    if (a < Math.min(b, hs)) out += esc(text.slice(a, Math.min(b, hs)));
    if (Math.max(a, hs) < Math.min(b, he)) out += `<span class="mid">${esc(text.slice(Math.max(a, hs), Math.min(b, he)))}</span>`;
    if (Math.max(a, he) < b) out += a <= he ? `<span class="tail">${esc(text.slice(he, b))}</span>` : esc(text.slice(a, b));
    return out;
  };
  const gone = (a, b, u) => !!u.hide && u.hide[0] <= a && b <= u.hide[1];   // a piece that is all middle
  for (const c of capsules) {
    if (c.start < i) continue;
    html += esc(text.slice(i, c.start));
    const g = group.get(c), u = unitOf.get(c);
    const cls = ['cap', c.kind, c.money ? 'money' : '', c.status === 'error' ? 'error' : '', c.id === activeId ? 'active' : '',
      g ? `in-${g}` : '', joinedLeft.has(c) ? 'join-l' : '', next.has(c) ? 'join-r' : '', u.hide ? 'abbr' : '', gone(c.start, c.end, u) ? 'gone' : ''].filter(Boolean).join(' ');
    const title = u.hide || c.kind === 'dependency' ? ` title="${esc(u.title)}"` : '';
    if (c.kind === 'counterpart' && text.startsWith('->', c.start)) {
      // "->" never splits across two lines (the font draws it as one arrow)
      html += `<span class="${cls}" data-id="${c.id}"${title}><span class="arrow">-&gt;</span>${piece(c.start + 2, c.end, u)}</span>`;
    } else {
      html += `<span class="${cls}" data-id="${c.id}"${title}>${piece(c.start, c.end, u)}</span>`;
    }
    i = c.end;
    if (next.has(c)) {                         // the "/" inside a joined capsule
      html += `<span class="cap-join in-${g}${gone(c.end, c.end + 1, u) ? ' gone' : ''}"${title}>${piece(c.end, c.end + 1, u)}</span>`;
      i = c.end + 1;
    }
  }
  html += esc(text.slice(i));
  // A trailing newline needs something after it to be visible in a contenteditable.
  if (text.endsWith('\n')) html += '<br data-end>';
  return html;
}
