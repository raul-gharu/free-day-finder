/**
 * Canonical shift-pattern presets.
 *
 * Each preset's `apply(person)` mutates the given person object in place to
 * configure that rota — callers are expected to re-render afterwards.
 *
 * Simple "so many days on, so many days off" rotas are NOT listed here — they
 * are all handled by the single "Repeating pattern" editor, which offers its
 * own one-tap quick-fill buttons. These presets only cover patterns that
 * cannot be expressed as a plain on/off cycle.
 */

import { mondayOf } from './dates.js';

export const PRESETS = [
  {
    id: '9to5',
    cat: 'Same every week',
    t: '9–5, Mon to Fri',
    d: 'A standard office week',
    apply: (p) => {
      p.mode = 'weekly';
      p.work = [false, true, true, true, true, true, false];
    },
  },
  {
    id: 'mf-we',
    cat: 'Same every week',
    t: 'Weekends only',
    d: 'Working Saturday and Sunday',
    apply: (p) => {
      p.mode = 'weekly';
      p.work = [true, false, false, false, false, false, true];
    },
  },
  {
    id: '5over7',
    cat: 'Same every week',
    t: '5 days over 7',
    d: 'Working Tuesday to Saturday',
    apply: (p) => {
      p.mode = 'weekly';
      p.work = [false, false, true, true, true, true, true];
    },
  },
  {
    id: 'panama',
    cat: 'Rotating weeks',
    t: 'Panama (2-2-3)',
    d: '2 on, 2 off, 3 on, then it flips',
    apply: (p) => {
      p.mode = 'rotweek';
      p.rotAnchor = mondayOf(new Date());
      p.weeks = [
        [true, true, false, false, true, true, true],
        [false, false, true, true, false, false, false],
      ];
    },
  },
  {
    id: 'altwk',
    cat: 'Rotating weeks',
    t: 'Alternating weeks',
    d: 'Weekends one week, midweek the next',
    apply: (p) => {
      p.mode = 'rotweek';
      p.rotAnchor = mondayOf(new Date());
      p.weeks = [
        [false, true, true, false, false, false, true],
        [false, false, false, true, true, true, false],
      ];
    },
  },
  {
    id: 'everyother',
    cat: 'Rotating weeks',
    t: 'Every other weekend',
    d: 'Mon to Fri, plus every second Sat and Sun',
    apply: (p) => {
      p.mode = 'rotweek';
      p.rotAnchor = mondayOf(new Date());
      p.weeks = [
        [true, true, true, true, true, true, true],
        [false, true, true, true, true, true, false],
      ];
    },
  },
  {
    id: 'dupont',
    cat: 'Rotating weeks',
    t: 'DuPont (4-week)',
    d: 'A 4-week rotating shift cycle',
    apply: (p) => {
      p.mode = 'rotweek';
      p.rotAnchor = mondayOf(new Date());
      p.weeks = [
        [true, true, true, true, false, false, false],
        [false, false, false, true, true, true, true],
        [true, true, true, false, true, true, true],
        [false, false, false, false, false, false, false],
      ];
    },
  },
];
