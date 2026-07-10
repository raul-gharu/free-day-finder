import { describe, it, expect } from 'vitest';
import { PRESETS } from '../src/modules/presets.js';

describe('PRESETS', () => {
  it('exposes a unique id for every preset', () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('configures the 9–5 preset to weekly Mon–Fri', () => {
    const p = {};
    PRESETS.find((x) => x.id === '9to5').apply(p);
    expect(p.mode).toBe('weekly');
    expect(p.work).toEqual([false, true, true, true, true, true, false]);
  });

  it('no longer lists simple on/off block presets', () => {
    // Simple on/off cycles are handled by the single "Repeating pattern"
    // editor and its quick-fill buttons, not by standalone presets.
    const modes = PRESETS.map((x) => {
      const p = {};
      x.apply(p);
      return p.mode;
    });
    expect(modes).not.toContain('block');
    expect(modes).not.toContain('constrained');
  });

  it('configures the DuPont preset as a 4-week rotation', () => {
    const p = {};
    PRESETS.find((x) => x.id === 'dupont').apply(p);
    expect(p.mode).toBe('rotweek');
    expect(p.weeks).toHaveLength(4);
  });
});
