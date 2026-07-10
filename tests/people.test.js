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
