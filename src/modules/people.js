/**
 * Person factory and small helpers.
 *
 * State management is kept simple — a module-scoped counter assigns
 * monotonic IDs. Callers own the people array.
 */

import { isoToday, mondayOf, parseISO, iso } from './dates.js';
import { PALETTE } from './schedule.js';

let nextId = 1;

/** Reset the internal id counter — useful for tests. */
export function resetIds() {
  nextId = 1;
}

/**
 * Build a new person with sensible defaults: weekly Mon–Fri.
 * @param {string} name
 * @param {number} colourIndex used to pick a colour from the palette
 */
export function defaultPerson(name, colourIndex = 0) {
  return {
    id: nextId++,
    name,
    color: PALETTE[colourIndex % PALETTE.length],
    mode: 'weekly',
    work: [false, true, true, true, true, true, false],
    weeks: [
      [false, true, true, false, false, false, true],
      [false, false, false, true, true, true, false],
    ],
    rotAnchor: mondayOf(new Date()),
    // Repeating block cycle: one or more "on / off" blocks played in order,
    // then repeated. One block is the common case (4 on / 4 off here).
    blocks: [{ on: 4, off: 4 }],
    blockAnchor: isoToday(),
    // Optional "never off on these two days together" restriction for block
    // mode. Off by default; restrictDays holds two JS weekday indices
    // (0=Sun … 6=Sat), defaulting to Wednesday + Thursday.
    restrictOff: false,
    restrictDays: [3, 4],
  };
}

/**
 * Upgrade a person object loaded from an older version of the app.
 *
 * The old "constrained block" mode is now a plain repeating "block" pattern
 * plus the optional weekday restriction. Map any such person across so their
 * saved rota still works: minimum working run → days on, break length → days
 * off, forbidden start days → the restriction. The block anchor is the first
 * working day, so it sits `onDays` before the old first day off.
 */
export function migratePerson(p) {
  if (p && p.mode === 'constrained') {
    const onDays = Math.max(1, p.cMinWork | 0) || 4;
    const offDays = Math.max(1, p.cOffLen | 0) || 4;
    const firstOff = p.cFirstOff ? parseISO(p.cFirstOff) : parseISO(isoToday());
    firstOff.setDate(firstOff.getDate() - onDays);
    // Old cForbidStart used Monday-first indices; convert back to JS days.
    const restrictDays = (p.cForbidStart || []).slice(0, 2).map((d) => (d + 1) % 7);
    const migrated = {
      ...p,
      mode: 'block',
      onDays,
      offDays,
      blocks: [{ on: onDays, off: offDays }],
      blockAnchor: iso(firstOff),
      restrictOff: restrictDays.length >= 2,
      restrictDays: restrictDays.length >= 2 ? restrictDays : [3, 4],
    };
    delete migrated.cMinWork;
    delete migrated.cOffLen;
    delete migrated.cFirstOff;
    delete migrated.cForbidStart;
    return migrated;
  }
  return p;
}

/** Escape HTML-sensitive characters for safe insertion into innerHTML. */
export function esc(s) {
  return String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
}
