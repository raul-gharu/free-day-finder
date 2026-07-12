/**
 * Free Day Finder — application entry point.
 *
 * Wires the DOM event handlers to the rendering modules and seeds the
 * initial application state.
 */

import { iso, mondayOf, isoToday } from './modules/dates.js';
import { PRESETS } from './modules/presets.js';
import { defaultPerson, resetIds, migratePerson } from './modules/people.js';
import { PALETTE, blocksOf } from './modules/schedule.js';
import { renderPeople, renderSchedule, renderCal, renderList } from './modules/views.js';

const state = {
  people: [],
  selId: null,
  calMonth: (() => {
    const d = new Date();
    d.setDate(1);
    return d;
  })(),
  lastFrees: [],
  // Set of person IDs currently selected in the calendar filter.
  // Empty set = "Everyone" (all selected).
  calFilter: new Set(),
};

/** Clamp a days-on / days-off entry to a whole number between 1 and 30. */
function clampDays(value) {
  return Math.min(30, Math.max(1, Math.round(+value) || 1));
}

/**
 * Ensure a block person has a concrete `blocks` array to edit, materialising
 * one from an older person's single onDays / offDays pair when needed.
 */
function ensureBlocks(p) {
  if (!Array.isArray(p.blocks) || !p.blocks.length) p.blocks = blocksOf(p);
  return p.blocks;
}

function render() {
  renderPeople(state);
  renderSchedule(state);
  renderCal(state);
  renderList(state);
}

function addPerson(name) {
  const trimmed = (name || '').trim() || 'Person ' + String.fromCharCode(65 + state.people.length);
  const p = defaultPerson(trimmed, state.people.length);
  state.people.push(p);
  state.selId = p.id;
  render();
}

function removePerson(id) {
  state.people = state.people.filter((p) => p.id !== id);
  // Clean up filter if that person was selected
  state.calFilter.delete(id);
  if (state.selId === id) state.selId = state.people[0]?.id ?? null;
  render();
}

function loadSampleData() {
  state.people = [];
  state.calFilter = new Set();
  resetIds();

  const mum = defaultPerson('Mum', 0);
  mum.mode = 'rotweek';
  // weeks array uses JS day order: [Sun, Mon, Tue, Wed, Thu, Fri, Sat]
  // Week 1: works Mon, Tue, Sat, Sun — off Wed, Thu, Fri
  // Week 2: works Wed, Thu, Fri     — off Mon, Tue, Sat, Sun
  mum.weeks = [
    [true, true, true, false, false, false, true],
    [false, false, false, true, true, true, false],
  ];
  mum.rotAnchor = mondayOf(new Date());

  const dad = defaultPerson('Dad', 1);
  dad.color = PALETTE[1];
  dad.mode = 'block';
  dad.blocks = [{ on: 4, off: 4 }];
  dad.blockAnchor = isoToday();

  const brother = defaultPerson('Brother', 2);
  brother.color = PALETTE[2];
  brother.mode = 'block';
  // A real 6-week (42-day) rota: five blocks whose working runs and breaks
  // vary, arranged so a Wednesday + Thursday break never occurs — no weekday
  // restriction needed. The cycle's first working day is Wed 8 Jul 2026, so
  // the previous cycle's closing 3-day break covers Sun–Tue 5–7 Jul.
  brother.blocks = [
    { on: 6, off: 2 },
    { on: 7, off: 2 },
    { on: 6, off: 2 },
    { on: 6, off: 3 },
    { on: 5, off: 3 },
  ];
  brother.blockAnchor = '2026-07-08';

  // Run everyone through migratePerson so rotas saved by older versions of
  // the app are upgraded to the current shape on load.
  state.people = [mum, dad, brother].map(migratePerson);
  state.selId = mum.id;
  render();
}

// --- Event wiring -----------------------------------------------------------

document.getElementById('addBtn').onclick = () => {
  const input = document.getElementById('nameInput');
  addPerson(input.value);
  input.value = '';
  input.focus();
};

document.getElementById('nameInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('addBtn').click();
});

document.getElementById('sampleBtn').onclick = loadSampleData;

document.getElementById('peopleList').addEventListener('click', (e) => {
  const del = e.target.closest('[data-del]');
  if (del) {
    removePerson(+del.dataset.del);
    return;
  }
  const sel = e.target.closest('[data-sel]');
  if (sel) {
    state.selId = +sel.dataset.sel;
    render();
  }
});

document.getElementById('tab-schedule').addEventListener('click', (e) => {
  const p = state.people.find((x) => x.id === state.selId);
  if (!p) return;

  const pr = e.target.closest('[data-preset]');
  if (pr) {
    const def = PRESETS.find((x) => x.id === pr.dataset.preset);
    if (def) {
      def.apply(p);
      render();
    }
    return;
  }

  const m = e.target.closest('[data-mode]');
  if (m) {
    p.mode = m.dataset.mode;
    render();
    return;
  }

  const wc = e.target.closest('[data-w]');
  if (wc) {
    p.work[+wc.dataset.w] = !p.work[+wc.dataset.w];
    render();
    return;
  }

  if (e.target.closest('[data-wd]')) {
    p.work = [false, true, true, true, true, true, false];
    render();
    return;
  }
  if (e.target.closest('[data-all]')) {
    p.work = [true, true, true, true, true, true, true];
    render();
    return;
  }
  if (e.target.closest('[data-none]')) {
    p.work = [false, false, false, false, false, false, false];
    render();
    return;
  }

  const rwd = e.target.closest('[data-rwd]');
  if (rwd) {
    p.weeks[+rwd.dataset.rwd] = [false, true, true, true, true, true, false];
    render();
    return;
  }

  const rn = e.target.closest('[data-rnone]');
  if (rn) {
    p.weeks[+rn.dataset.rnone] = [false, false, false, false, false, false, false];
    render();
    return;
  }

  const rwk = e.target.closest('[data-rwk]');
  if (rwk) {
    const [W, I] = rwk.dataset.rwk.split('-').map(Number);
    p.weeks[W][I] = !p.weeks[W][I];
    render();
    return;
  }

  const rd = e.target.closest('[data-rdel]');
  if (rd) {
    p.weeks.splice(+rd.dataset.rdel, 1);
    render();
    return;
  }

  if (e.target.closest('[data-addweek]')) {
    p.weeks.push([false, true, true, true, true, true, false]);
    render();
  }

  // Repeating pattern: one-tap quick-fill of the first block's on/off numbers
  const fill = e.target.closest('[data-blockfill]');
  if (fill) {
    const [on, off] = fill.dataset.blockfill.split('-').map(Number);
    p.blocks = [{ on, off }];
    render();
    return;
  }

  // Repeating pattern: append another on/off block to the cycle
  if (e.target.closest('[data-addblock]')) {
    const blocks = ensureBlocks(p);
    const last = blocks[blocks.length - 1];
    blocks.push({ on: last.on, off: last.off });
    render();
    return;
  }

  // Repeating pattern: remove a block (a cycle always keeps at least one)
  const bdel = e.target.closest('[data-blockdel]');
  if (bdel) {
    const blocks = ensureBlocks(p);
    if (blocks.length > 1) blocks.splice(+bdel.dataset.blockdel, 1);
    render();
    return;
  }
});

document.getElementById('tab-schedule').addEventListener('change', (e) => {
  const p = state.people.find((x) => x.id === state.selId);
  if (!p) return;
  if (e.target.matches('[data-rotanchor]')) {
    p.rotAnchor = e.target.value;
    render();
  }
  if (e.target.matches('[data-on]')) {
    ensureBlocks(p)[+e.target.dataset.on].on = clampDays(e.target.value);
    render();
  }
  if (e.target.matches('[data-off]')) {
    ensureBlocks(p)[+e.target.dataset.off].off = clampDays(e.target.value);
    render();
  }
  if (e.target.matches('[data-blockanchor]')) {
    p.blockAnchor = e.target.value;
    render();
  }
  if (e.target.matches('[data-restrict-toggle]')) {
    p.restrictOff = e.target.checked;
    if (!Array.isArray(p.restrictDays) || p.restrictDays.length < 2) p.restrictDays = [3, 4];
    render();
  }
  if (e.target.matches('[data-restrict-a]')) {
    p.restrictDays = [+e.target.value, p.restrictDays?.[1] ?? 4];
    render();
  }
  if (e.target.matches('[data-restrict-b]')) {
    p.restrictDays = [p.restrictDays?.[0] ?? 3, +e.target.value];
    render();
  }
});

// Calendar filter — delegated from the tab-calendar panel
document.getElementById('tab-calendar').addEventListener('click', (e) => {
  // "Everyone" button — clear filter
  if (e.target.closest('[data-filter-all]')) {
    state.calFilter = new Set();
    renderCal(state);
    renderList(state);
    return;
  }
  // Individual person button
  const btn = e.target.closest('[data-filter-id]');
  if (btn) {
    const id = +btn.dataset.filterId;
    if (state.calFilter.has(id)) {
      state.calFilter.delete(id);
    } else {
      state.calFilter.add(id);
    }
    // If all individuals are now selected, normalise back to "Everyone"
    if (state.calFilter.size === state.people.length) {
      state.calFilter = new Set();
    }
    renderCal(state);
    renderList(state);
  }
});

document.querySelectorAll('.tab').forEach((t) => {
  t.onclick = () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
    ['schedule', 'calendar', 'list'].forEach((n) => {
      document.getElementById('tab-' + n).hidden = n !== t.dataset.tab;
    });
  };
});

document.getElementById('prevM').onclick = () => {
  state.calMonth.setMonth(state.calMonth.getMonth() - 1);
  renderCal(state);
};
document.getElementById('nextM').onclick = () => {
  state.calMonth.setMonth(state.calMonth.getMonth() + 1);
  renderCal(state);
};

document.getElementById('rangeStart').onchange = () => renderList(state);
document.getElementById('rangeEnd').onchange = () => renderList(state);

document.getElementById('exportBtn').onclick = () => {
  if (!state.lastFrees.length) return;
  const rows = [['Date', 'Day']].concat(
    state.lastFrees.map((d) => [iso(d), d.toLocaleDateString('en-GB', { weekday: 'long' })]),
  );
  const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'free-dates.csv';
  a.click();
};

// --- Theme toggle -----------------------------------------------------------

(function initTheme() {
  const toggle = document.querySelector('[data-theme-toggle]');
  const root = document.documentElement;
  let theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

  const icons = {
    dark: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    light:
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>',
  };

  root.setAttribute('data-theme', theme);
  toggle.innerHTML = icons[theme];
  toggle.onclick = () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', theme);
    toggle.innerHTML = icons[theme];
  };
})();

// --- Initial seed -----------------------------------------------------------

const today = new Date();
const in60 = new Date();
in60.setDate(today.getDate() + 60);
document.getElementById('rangeStart').value = iso(today);
document.getElementById('rangeEnd').value = iso(in60);

render();
