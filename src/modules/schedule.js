/**
 * Schedule domain logic.
 *
 * A Person has one of three rota `mode`s:
 *   - 'weekly'  — fixed Mon–Sun working-day mask
 *   - 'rotweek' — multi-week rotation, anchored to a Monday
 *   - 'block'   — repeating cycle of one or more "N on / M off" blocks,
 *                 anchored to the cycle's first working day
 *
 * A 'block' person carries a `blocks` array — a list of `{ on, off }` pairs
 * that play out in order and then repeat. The common case is a single block
 * (e.g. 4 on / 4 off); a multi-block cycle strings several together, so the
 * whole cycle is the sum of every block. Older saved people without a `blocks`
 * array fall back to their single `onDays` / `offDays` pair.
 *
 * A 'block' person may also carry an optional restriction: two weekdays that
 * must never both fall inside the same days-off block (e.g. "never off on
 * Wednesday and Thursday together"). When set, the off-block is nudged
 * forward past the forbidden pair, which lengthens the working run before it.
 *
 * All functions in this module are pure: given the same inputs they
 * always return the same output and never mutate their arguments.
 */

import { parseISO, daysBetween, iso } from './dates.js';

/** Default palette used when creating a new person. */
export const PALETTE = [
  '#01696f',
  '#a12c7b',
  '#964219',
  '#437a22',
  '#006494',
  '#7a39bb',
  '#da7101',
  '#a13544',
];

// ---------------------------------------------------------------------------
// Block-cycle helpers
// ---------------------------------------------------------------------------

/**
 * Normalise a block person's cycle into an array of `{ on, off }` blocks.
 *
 * A modern person stores this directly on `person.blocks`. People saved by
 * older versions only had a single `onDays` / `offDays` pair, so treat those
 * as a one-block cycle. Every value is clamped to a whole number ≥ 1.
 */
export function blocksOf(person) {
  const raw =
    Array.isArray(person.blocks) && person.blocks.length
      ? person.blocks
      : [{ on: person.onDays, off: person.offDays }];
  return raw.map((b) => ({ on: Math.max(1, b.on | 0), off: Math.max(1, b.off | 0) }));
}

/** Total length in days of one full block cycle. */
export function cycleLength(person) {
  return blocksOf(person).reduce((sum, b) => sum + b.on + b.off, 0);
}

// ---------------------------------------------------------------------------
// Restricted block helpers
// ---------------------------------------------------------------------------

/** Day-of-week in Monday-first order (Mon=0 … Sun=6). */
function dowMon(d) {
  return (d.getDay() + 6) % 7;
}

/** Return a new local Date `n` days after `d`. */
function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Read a block person's restriction as a list of Monday-first weekday indices. */
function forbidPair(person) {
  if (!person.restrictOff) return [];
  return (person.restrictDays || []).map((d) => ((d | 0) + 6) % 7);
}

/**
 * Does the days-off block that starts on `start` (offLen days long) land on
 * ALL of the forbidden weekdays? Only then is the placement disallowed, so a
 * pair like Wed+Thu blocks a Wed start but still allows Tue+Wed or Thu+Fri.
 */
function blockHitsForbidden(start, offLen, forbid) {
  if (forbid.length < 2) return false;
  const covered = new Set();
  for (let k = 0; k < offLen; k++) covered.add(dowMon(addDays(start, k)));
  return forbid.every((x) => covered.has(x));
}

/**
 * Build the set of ISO date strings that are OFF days for a block person with
 * a weekday restriction, covering [frm, to] (both Date objects).
 *
 * The cycle's rhythm is preserved block for block, but whenever an off-block
 * would cover the forbidden pair its start is pushed forward one day at a time
 * until it clears the pair — silently lengthening the working run before it.
 *
 * Off-blocks are walked as a chain, each one placed a fixed gap (the rest of
 * the current off + the next block's working run) after the previous, then
 * nudged clear of the forbidden pair. For a single-block cycle this collapses
 * to the classic "N on / M off, nudge past the pair" behaviour.
 */
function restrictedOffSet(person, frm, to) {
  const blocks = blocksOf(person);
  const B = blocks.length;
  const forbid = forbidPair(person);

  // Clear an off-block of length `len` starting on `s` past the forbidden pair.
  const push = (s, len) => {
    let guard = 0;
    while (blockHitsForbidden(s, len, forbid) && guard++ < 14) s = addDays(s, 1);
    return s;
  };

  // The first off-block belongs to block 0 and sits `on` days after the
  // anchor (the cycle's first working day), then gets pushed clear.
  const anchor = parseISO(person.blockAnchor);
  const s0 = push(addDays(anchor, blocks[0].on), blocks[0].off);

  // Each off-block records its start date, length and which cycle block it is.
  const runs = [{ start: s0, len: blocks[0].off, m: 0 }];

  // Walk forward: off-block m → off-block (m+1). The natural gap between their
  // starts is the current block's off run plus the next block's working run.
  let cur = s0;
  let m = 0;
  let guardF = 0;
  while (cur <= to && guardF++ < 20000) {
    const next = (m + 1) % B;
    const gap = blocks[m].off + blocks[next].on;
    cur = push(addDays(cur, gap), blocks[next].off);
    runs.push({ start: cur, len: blocks[next].off, m: next });
    m = next;
  }

  // Walk backward: off-block m ← off-block (m-1). Search for the previous
  // off-start whose forward gap + nudge lands exactly on the current one.
  let first = s0;
  let fm = 0;
  let guardB = 0;
  while (first > frm && guardB++ < 20000) {
    const prevM = (fm - 1 + B) % B;
    const gap = blocks[prevM].off + blocks[fm].on;
    let prev = null;
    for (let extra = 0; extra < gap + 8; extra++) {
      const cand = addDays(first, -(gap + extra));
      if (blockHitsForbidden(cand, blocks[prevM].off, forbid)) continue;
      if (+push(addDays(cand, gap), blocks[fm].off) === +first) {
        prev = cand;
        break;
      }
    }
    if (!prev) break;
    runs.unshift({ start: prev, len: blocks[prevM].off, m: prevM });
    first = prev;
    fm = prevM;
  }

  const set = new Set();
  for (const r of runs) {
    for (let k = 0; k < r.len; k++) set.add(iso(addDays(r.start, k)));
  }
  return set;
}

// ---------------------------------------------------------------------------
// Main worksOn
// ---------------------------------------------------------------------------

/**
 * Determine whether `person` is scheduled to work on `date`.
 * @param {object} person
 * @param {Date} date
 * @returns {boolean}
 */
export function worksOn(person, date) {
  const dow = date.getDay();

  if (person.mode === 'weekly') {
    return Boolean(person.work?.[dow]);
  }

  if (person.mode === 'rotweek') {
    const weeks = person.weeks ?? [];
    if (weeks.length === 0) return false;
    const anchor = parseISO(person.rotAnchor);
    const wk = Math.floor(daysBetween(anchor, date) / 7);
    const idx = ((wk % weeks.length) + weeks.length) % weeks.length;
    return Boolean(weeks[idx]?.[dow]);
  }

  if (person.mode === 'block') {
    const blocks = blocksOf(person);
    const cyc = blocks.reduce((sum, b) => sum + b.on + b.off, 0);
    if (cyc <= 0) return false;

    if (forbidPair(person).length >= 2) {
      // Build the off-set within a wide window around the query date.
      const frm = addDays(date, -400);
      const to = addDays(date, 400);
      return !restrictedOffSet(person, frm, to).has(iso(date));
    }

    // Walk the cycle: find where `date` lands and whether it is a working day.
    const anchor = parseISO(person.blockAnchor);
    let pos = daysBetween(anchor, date) % cyc;
    if (pos < 0) pos += cyc;
    for (const b of blocks) {
      if (pos < b.on) return true;
      pos -= b.on;
      if (pos < b.off) return false;
      pos -= b.off;
    }
    return false;
  }

  return false;
}

/**
 * Return true when `people` is non-empty and no one is working on `date`.
 */
export function isFree(people, date) {
  return people.length > 0 && people.every((p) => !worksOn(p, date));
}

/**
 * Find every shared free date in the inclusive range [start, end].
 * @returns {Date[]}
 */
export function findFreeDates(people, start, end) {
  if (!people.length || start > end) return [];
  const out = [];
  for (let cur = new Date(start); cur <= end; cur = new Date(cur.getTime() + 86_400_000)) {
    if (isFree(people, cur)) out.push(new Date(cur));
  }
  return out;
}

const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Short human-readable summary of a person's rota. */
export function summarise(p) {
  if (p.mode === 'weekly') return p.work.filter(Boolean).length + ' days/week';
  if (p.mode === 'rotweek') return p.weeks.length + '-week rota';
  const blocks = blocksOf(p);
  let s =
    blocks.length > 1
      ? `${blocks.length}-block cycle (${cycleLength(p)} days)`
      : `${blocks[0].on} on / ${blocks[0].off} off`;
  if (p.restrictOff && (p.restrictDays || []).length >= 2) {
    const [a, b] = p.restrictDays;
    s += `, never ${DOW_SHORT[a]}+${DOW_SHORT[b]}`;
  }
  return s;
}
