import { describe, it, expect } from 'vitest';
import { migratePerson } from '../src/modules/people.js';
import { worksOn } from '../src/modules/schedule.js';

describe('migratePerson', () => {
  it('leaves modern persons untouched', () => {
    const p = { mode: 'block', onDays: 4, offDays: 4, blockAnchor: '2026-01-01' };
    expect(migratePerson(p)).toBe(p);
  });

  it('upgrades an old constrained person to block + restriction', () => {
    const old = {
      id: 1,
      name: 'Brother',
      mode: 'constrained',
      cMinWork: 7,
      cOffLen: 2,
      cFirstOff: '2026-07-06',
      cForbidStart: [2, 3], // Wed, Thu in Monday-first indices
    };
    const m = migratePerson(old);

    expect(m.mode).toBe('block');
    expect(m.onDays).toBe(7);
    expect(m.offDays).toBe(2);
    // Anchor (first working day) sits onDays before the old first day off.
    expect(m.blockAnchor).toBe('2026-06-29');
    // Forbidden Monday-first [2,3] maps back to JS [Wed=3, Thu=4].
    expect(m.restrictOff).toBe(true);
    expect(m.restrictDays).toEqual([3, 4]);
    // Old constrained-only fields are dropped.
    expect(m.cMinWork).toBeUndefined();
    expect(m.cForbidStart).toBeUndefined();
    // The migrated cycle is expressed as a single block too.
    expect(m.blocks).toEqual([{ on: 7, off: 2 }]);
  });

  it('leaves a legacy single-block person working as a one-block cycle', () => {
    // Stored before multi-block support: no `blocks`, just onDays / offDays.
    const p = { mode: 'block', onDays: 4, offDays: 4, blockAnchor: '2026-06-15' };
    expect(migratePerson(p)).toBe(p);
    expect(worksOn(p, new Date(2026, 5, 15))).toBe(true); // first ON day
    expect(worksOn(p, new Date(2026, 5, 19))).toBe(false); // OFF block
  });

  it('keeps the old first day off as a genuine day off after migration', () => {
    const old = {
      mode: 'constrained',
      cMinWork: 7,
      cOffLen: 2,
      cFirstOff: '2026-07-06',
      cForbidStart: [2, 3],
    };
    const m = migratePerson(old);
    expect(worksOn(m, new Date(2026, 6, 6))).toBe(false); // Mon 6 Jul off
  });
});
