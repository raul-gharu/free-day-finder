import { describe, it, expect } from 'vitest';
import { worksOn, isFree, findFreeDates, summarise } from '../src/modules/schedule.js';

describe('worksOn — weekly mode', () => {
  const person = {
    mode: 'weekly',
    // Sun, Mon, Tue, Wed, Thu, Fri, Sat
    work: [false, true, true, true, true, true, false],
  };

  it('reports a working weekday', () => {
    expect(worksOn(person, new Date(2026, 5, 17))).toBe(true); // Wed
  });

  it('reports a non-working weekend day', () => {
    expect(worksOn(person, new Date(2026, 5, 20))).toBe(false); // Sat
  });
});

describe('worksOn — rotweek mode', () => {
  const person = {
    mode: 'rotweek',
    rotAnchor: '2026-06-15', // Monday
    weeks: [
      // Week 1: Sun Mon Tue Wed Thu Fri Sat
      [false, true, true, false, false, false, true],
      // Week 2
      [false, false, false, true, true, true, false],
    ],
  };

  it('uses week 1 in the anchor week', () => {
    expect(worksOn(person, new Date(2026, 5, 15))).toBe(true); // Mon wk1
    expect(worksOn(person, new Date(2026, 5, 17))).toBe(false); // Wed wk1
  });

  it('rolls into week 2 the following week', () => {
    expect(worksOn(person, new Date(2026, 5, 22))).toBe(false); // Mon wk2
    expect(worksOn(person, new Date(2026, 5, 24))).toBe(true); // Wed wk2
  });

  it('wraps back to week 1 after a full cycle', () => {
    expect(worksOn(person, new Date(2026, 5, 29))).toBe(true); // Mon wk1 again
  });
});

describe('worksOn — block mode', () => {
  const person = {
    mode: 'block',
    onDays: 4,
    offDays: 4,
    blockAnchor: '2026-06-15',
  };

  it('returns true within the first ON block', () => {
    for (let i = 0; i < 4; i++) {
      expect(worksOn(person, new Date(2026, 5, 15 + i))).toBe(true);
    }
  });

  it('returns false within the following OFF block', () => {
    for (let i = 4; i < 8; i++) {
      expect(worksOn(person, new Date(2026, 5, 15 + i))).toBe(false);
    }
  });

  it('cycles correctly after the period', () => {
    expect(worksOn(person, new Date(2026, 5, 23))).toBe(true); // next ON block
  });

  it('handles dates before the anchor', () => {
    // Day before anchor is end of an OFF block by reverse counting
    expect(worksOn(person, new Date(2026, 5, 14))).toBe(false);
  });
});

describe('worksOn — block mode with weekday restriction', () => {
  // Brother: ~7 on / 2 off but never off Wednesday + Thursday together.
  // Base working run is 6, flexing longer to skip past the forbidden pair.
  // First working day is 6 days before his first day off (Mon 6 Jul 2026).
  const brother = {
    mode: 'block',
    onDays: 6,
    offDays: 2,
    blockAnchor: '2026-06-30',
    restrictOff: true,
    restrictDays: [3, 4], // Wed + Thu (JS day indices)
  };

  const offDays = (from, to) => {
    const out = [];
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
      if (!worksOn(brother, new Date(d))) out.push(new Date(d).getDate());
    }
    return out;
  };

  it('places the observed off-blocks across July 2026', () => {
    // Mon-Tue 6-7, Tue-Wed 14-15, Thu-Fri 23-24, Fri-Sat 31 (-1 Aug)
    expect(offDays(new Date(2026, 6, 1), new Date(2026, 6, 31))).toEqual([
      6, 7, 14, 15, 23, 24, 31,
    ]);
  });

  it('carries the pattern into August 2026', () => {
    expect(offDays(new Date(2026, 7, 1), new Date(2026, 7, 31))).toEqual([1, 8, 9, 16, 17, 24, 25]);
  });

  it('never schedules Wednesday and Thursday off back-to-back', () => {
    for (let d = new Date(2026, 0, 1); d <= new Date(2026, 11, 31); d.setDate(d.getDate() + 1)) {
      const today = new Date(d);
      const tomorrow = new Date(d);
      tomorrow.setDate(tomorrow.getDate() + 1);
      if (today.getDay() === 3 && tomorrow.getDay() === 4) {
        const bothOff = !worksOn(brother, today) && !worksOn(brother, tomorrow);
        expect(bothOff).toBe(false);
      }
    }
  });

  it('lengthens the working run when the break would hit the forbidden pair', () => {
    // The break that would naturally land Wed 22 - Thu 23 Jul is pushed to
    // Thu 23 - Fri 24, so Wed 22 Jul becomes a working day.
    expect(worksOn(brother, new Date(2026, 6, 22))).toBe(true); // Wed
    expect(worksOn(brother, new Date(2026, 6, 23))).toBe(false); // Thu (off)
  });

  it('still counts Wednesday as off when it is not paired with Thursday', () => {
    // Tue 14 - Wed 15 Jul is an allowed off-block (Wed without Thu).
    expect(worksOn(brother, new Date(2026, 6, 15))).toBe(false); // Wed off
    expect(worksOn(brother, new Date(2026, 6, 16))).toBe(true); // Thu working
  });

  it('falls back to a plain cycle when no two forbidden days are set', () => {
    const plain = { ...brother, restrictOff: false };
    // Without the restriction the natural break lands Wed 22 - Thu 23 Jul.
    expect(worksOn(plain, new Date(2026, 6, 22))).toBe(false);
    expect(worksOn(plain, new Date(2026, 6, 23))).toBe(false);
  });
});

describe('summarise', () => {
  it('notes the weekday restriction for a block person', () => {
    expect(
      summarise({
        mode: 'block',
        onDays: 6,
        offDays: 2,
        restrictOff: true,
        restrictDays: [3, 4],
      }),
    ).toBe('6 on / 2 off, never Wed+Thu');
  });
});

describe('isFree', () => {
  it('is false when nobody is in the list', () => {
    expect(isFree([], new Date(2026, 5, 17))).toBe(false);
  });

  it('is true when all people are off', () => {
    const a = { mode: 'weekly', work: [false, false, false, false, false, false, false] };
    expect(isFree([a], new Date(2026, 5, 17))).toBe(true);
  });

  it('is false when anyone is working', () => {
    const a = { mode: 'weekly', work: [false, false, false, false, false, false, false] };
    const b = { mode: 'weekly', work: [true, true, true, true, true, true, true] };
    expect(isFree([a, b], new Date(2026, 5, 17))).toBe(false);
  });
});

describe('findFreeDates', () => {
  it('returns every shared free day in the inclusive range', () => {
    const person = {
      mode: 'weekly',
      // Mon–Fri working only
      work: [false, true, true, true, true, true, false],
    };
    const start = new Date(2026, 5, 15); // Mon
    const end = new Date(2026, 5, 21); // Sun
    const frees = findFreeDates([person], start, end);
    expect(frees.map((d) => d.getDay())).toEqual([6, 0]); // Sat, Sun
  });

  it('returns an empty array when the start is after the end', () => {
    const p = { mode: 'weekly', work: [false, false, false, false, false, false, false] };
    expect(findFreeDates([p], new Date(2026, 5, 20), new Date(2026, 5, 10))).toEqual([]);
  });
});
