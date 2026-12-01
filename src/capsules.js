// Unit Projection — capsule bookkeeping for the editor.
//
// The text is the source of truth. Capsules are ranges over it:
//  - auto capsules come from detection (local, or Claude's spans) and are
//    recomputed on every change;
//  - pinned capsules are ones the user clicked to edit. They keep their
//    identity and kind while their text changes, and are checked 2 s after
//    the user stops typing in them.

let nextId = 1;

/**
 * Where one string differs from another: removed [start, oldEnd) of `before`,
 * replaced by `inserted` characters of `after`.
 */
export function diff(before, after) {
  let p = 0;
  const max = Math.min(before.length, after.length);
  while (p < max && before[p] === after[p]) p++;
  let s = 0;
  while (s < max - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
  return { start: p, oldEnd: before.length - s, inserted: after.length - p - s };
}

/**
 * Move pinned capsules to follow an edit. The active capsule (the one being
 * edited) absorbs edits at its edges; other capsules absorb only edits inside them.
 * Returns the new list (capsules left empty are dropped) and the ids that were edited.
 */
export function applyEdit(pinned, before, after, activeId = null) {
  const { start, oldEnd, inserted } = diff(before, after);
  const delta = inserted - (oldEnd - start);
  const edited = [];
  const out = [];
  for (const c of pinned) {
    const active = c.id === activeId;
    const touches = active ? start <= c.end && oldEnd >= c.start : start < c.end && oldEnd > c.start;
    let next;
    if (touches) {
      const s = Math.min(c.start, start);
      const e = Math.max(c.end, oldEnd) + delta;
      next = { ...c, start: s, end: e, edited: true };
      edited.push(c.id);
    } else if (c.start >= oldEnd) {
      next = { ...c, start: c.start + delta, end: c.end + delta };
    } else {
      next = { ...c };
    }
    if (next.end > next.start) out.push(next);
  }
  return { pinned: out, edited };
}

/** Pin a capsule (from an auto span) so it keeps its identity while edited. */
export function pin(span) {
  return { id: `p${nextId++}`, start: span.start, end: span.end, kind: span.kind, status: 'ok', edited: false };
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

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** HTML for the editor: plain text with capsules wrapped in spans. */
export function toHTML(text, capsules, activeId = null) {
  let html = '';
  let i = 0;
  for (const c of capsules) {
    if (c.start < i) continue;
    html += esc(text.slice(i, c.start));
    const cls = ['cap', c.kind, c.status === 'error' ? 'error' : '', c.id === activeId ? 'active' : ''].filter(Boolean).join(' ');
    html += `<span class="${cls}" data-id="${c.id}">${esc(text.slice(c.start, c.end))}</span>`;
    i = c.end;
  }
  html += esc(text.slice(i));
  // A trailing newline needs something after it to be visible in a contenteditable.
  if (text.endsWith('\n')) html += '<br data-end>';
  return html;
}
