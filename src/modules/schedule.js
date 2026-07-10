/**
 * Schedule domain logic.
 *
 * A Person has one of three rota `mode`s:
 *   - 'weekly'  — fixed Mon–Sun working-day mask
 *   - 'rotweek' — multi-week rotation, anchored to a Monday
 *   - 'block'   — repeating N-on / M-off cycle, anchored to a first working day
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
 * The rhythm stays `onDays` on / `offDays` off, but whenever an off-block
 * would cover the forbidden pair its start is pushed forward one day at a time
 * until it clears the pair — silently lengthening the preceding working run.
 */
function restrictedOffSet(person, frm, to) {
  const minWork = Math.max(1, person.onDays | 0);
  const offLen = Math.max(1, person.offDays | 0);
  const forbid = forbidPair(person);

  const push = (s) => {
    let guard = 0;
    while (blockHitsForbidden(s, offLen, forbid) && guard++ < 14) s = addDays(s, 1);
    return s;
  };
  const nextOffStart = (s) => push(addDays(s, offLen + minWork));

  // First natural off day sits `onDays` after the first working day (the
  // block anchor), then gets pushed clear of any forbidden pair.
  const anchor = push(addDays(parseISO(person.blockAnchor), minWork));

  // Walk forward until past `to`.
  const starts = [anchor];
  let cur = anchor;
  let guardF = 0;
  while (cur <= to && guardF++ < 20000) {
    cur = nextOffStart(cur);
    starts.push(cur);
  }

  // Walk backward until before `frm`, reversing the push so we land on the
  // same off-starts the forward walk would have produced.
  let first = anchor;
  let guardB = 0;
  while (first > frm && guardB++ < 20000) {
    let prev = null;
    for (let extra = 0; extra < offLen + minWork + 8; extra++) {
      const cand = addDays(first, -(offLen + minWork + extra));
      if (blockHitsForbidden(cand, offLen, forbid)) continue;
      if (+nextOffStart(cand) === +first) {
        prev = cand;
        break;
      }
    }
    if (!prev) break;
    starts.unshift(prev);
    first = prev;
  }

  const set = new Set();
  for (const s of starts) {
    for (let k = 0; k < offLen; k++) set.add(iso(addDays(s, k)));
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
    const cyc = person.onDays + person.offDays;
    if (cyc <= 0) return false;

    if (forbidPair(person).length >= 2) {
      // Build the off-set within a wide window around the query date.
      const frm = addDays(date, -400);
      const to = addDays(date, 400);
      return !restrictedOffSet(person, frm, to).has(iso(date));
    }

    const anchor = parseISO(person.blockAnchor);
    let pos = daysBetween(anchor, date) % cyc;
    if (pos < 0) pos += cyc;
    return pos < person.onDays;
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
  let s = p.onDays + ' on / ' + p.offDays + ' off';
  if (p.restrictOff && (p.restrictDays || []).length >= 2) {
    const [a, b] = p.restrictDays;
    s += `, never ${DOW_SHORT[a]}+${DOW_SHORT[b]}`;
  }
  return s;
}
