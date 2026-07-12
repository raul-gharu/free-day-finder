/**
 * View renderers — turn the in-memory state into HTML strings and inject
 * them into known mount points in `index.html`.
 *
 * Render functions are intentionally pure with respect to the DOM they
 * own: each render call regenerates the markup for a single section.
 */

import { DOW, DOW_ORDER, stripTime, MS_PER_DAY, parseISO, fmt } from './dates.js';
import { worksOn, isFree, summarise, findFreeDates, blocksOf, cycleLength } from './schedule.js';
import { PRESETS } from './presets.js';
import { esc } from './people.js';

function chips(arr, attr) {
  return DOW_ORDER.map(
    (i) =>
      `<button class="day-chip ${arr[i] ? 'on' : ''}" data-${attr}="${i}">${DOW[i]}<span class="chip-state">${arr[i] ? 'Work' : 'Off'}</span></button>`,
  ).join('');
}

function rotChips(arr, wi) {
  return DOW_ORDER.map(
    (i) =>
      `<button class="day-chip ${arr[i] ? 'on' : ''}" data-rwk="${wi}-${i}">${DOW[i]}<span class="chip-state">${arr[i] ? 'Work' : 'Off'}</span></button>`,
  ).join('');
}

function weekdayOptions(selected) {
  return DOW_ORDER.map(
    (i) => `<option value="${i}" ${i === selected ? 'selected' : ''}>${DOW[i]}</option>`,
  ).join('');
}

/**
 * Optional "never off on two chosen days together" section for block mode.
 * Collapsed (checkbox off) by default; ticking it reveals two weekday pickers.
 */
function restrictionBlock(p) {
  const on = Boolean(p.restrictOff);
  const days = p.restrictDays || [3, 4];
  const pickers = on
    ? `<div class="row restrict-pickers"><div><span class="minilabel">First day</span><select data-restrict-a>${weekdayOptions(days[0])}</select></div><div><span class="minilabel">Second day</span><select data-restrict-b>${weekdayOptions(days[1])}</select></div></div><small>We'll keep the pattern going but nudge each break so it never falls on both of these days at once. The odd working stretch may run a day or two longer as a result.</small>`
    : '';
  return `<div class="restrict"><label class="restrict-toggle"><input type="checkbox" data-restrict-toggle ${on ? 'checked' : ''}> Add a restriction (optional)</label><p class="preset-hint">Never off on two days in a row that I choose — handy if a job means you're always in on, say, a Wednesday and Thursday.</p>${pickers}</div>`;
}

/**
 * One "days on / days off" row for block index `i`. When the cycle has more
 * than one block each row is labelled and carries a remove button.
 */
function blockRow(b, i, total) {
  const heading =
    total > 1
      ? `<div class="block-rowhead"><span class="block-tag">Block ${i + 1}</span><button class="block-remove" data-blockdel="${i}" aria-label="Remove block ${i + 1}">Remove</button></div>`
      : '';
  return `<div class="block-row">${heading}<div class="row"><div><span class="minilabel">Days working in a row</span><input type="number" min="1" max="30" step="1" data-on="${i}" value="${b.on}"></div><div><span class="minilabel">Days off in a row</span><input type="number" min="1" max="30" step="1" data-off="${i}" value="${b.off}"></div></div></div>`;
}

/** Live "Repeats every N days" line, adding a weeks figure when it divides. */
function cycleSummary(p) {
  const days = cycleLength(p);
  const weeks = days % 7 === 0 ? ` (${days / 7} week${days / 7 === 1 ? '' : 's'})` : '';
  return `Repeats every ${days} day${days === 1 ? '' : 's'}${weeks}.`;
}

/** Editor body for the repeating block-cycle mode. */
function renderBlockEditor(p) {
  const blocks = blocksOf(p);
  const multi = blocks.length > 1;
  const quickFill = multi
    ? ''
    : `<div class="wlabel">Quick fill<span class="quick"><button data-blockfill="4-4">4 on, 4 off</button><button data-blockfill="7-7">7 on, 7 off</button><button data-blockfill="5-2">5 on, 2 off</button></span></div>`;
  const rows = blocks.map((b, i) => blockRow(b, i, blocks.length)).join('');
  return `<div class="field"><label>Repeating pattern</label><p class="preset-hint">Work a set number of days, then have a set number off — the same cycle over and over. Most rotas need just one block; add more only if your cycle changes week to week.</p>${quickFill}<div class="block-list">${rows}</div><div class="row block-actions"><button class="btn btn-ghost" data-addblock>+ Add another block (optional)</button><div><span class="minilabel">Pattern starts on</span><input type="date" data-blockanchor value="${p.blockAnchor}"></div></div><small class="cycle-summary">${cycleSummary(p)} Pick the date of your first working day.</small>${restrictionBlock(p)}</div>`;
}

function renderPresets() {
  return (
    '<div class="weekblock"><div class="wlabel">Start from a common rota</div><p class="preset-hint">Tap one to set it up in one go, then fine-tune the days or start date below.</p><div class="preset-grid">' +
    PRESETS.map(
      (x) =>
        `<button class="preset-card" data-preset="${x.id}"><span class="pcat">${x.cat}</span><span class="pt">${x.t}</span><span class="pd">${x.d}</span></button>`,
    ).join('') +
    '</div></div>'
  );
}

// ---------------------------------------------------------------------------
// Calendar filter helpers
// ---------------------------------------------------------------------------

/**
 * Return the subset of people to use for the calendar/list,
 * based on state.calFilter (a Set of person IDs).
 * An empty set means "all selected".
 */
export function filteredPeople(state) {
  if (!state.calFilter || state.calFilter.size === 0) return state.people;
  return state.people.filter((p) => state.calFilter.has(p.id));
}

function renderFilterBar(state) {
  if (!state.people.length) return '';
  const allSelected = !state.calFilter || state.calFilter.size === 0;
  const btns = state.people
    .map((p) => {
      const active = allSelected ? false : state.calFilter.has(p.id);
      return `<button
        class="person-filter-btn ${active ? 'pf-active' : ''}"
        data-filter-id="${p.id}"
        style="--pf-color:${p.color}"
        aria-pressed="${active}"
      ><span class="pf-dot"></span>${esc(p.name)}</button>`;
    })
    .join('');

  const allBtn = `<button
    class="person-filter-btn pf-all ${allSelected ? 'pf-active' : ''}"
    data-filter-all
    aria-pressed="${allSelected}"
  >Everyone</button>`;

  return `<div class="cal-filter-bar">${allBtn}${btns}</div>`;
}

// ---------------------------------------------------------------------------
// Exported renderers
// ---------------------------------------------------------------------------

export function renderPeople(state) {
  const el = document.getElementById('peopleList');
  if (!state.people.length) {
    el.innerHTML =
      '<div class="empty"><p>No people yet. Add someone, or load the family example.</p></div>';
    return;
  }
  el.innerHTML = state.people
    .map(
      (p) =>
        `<div class="person ${p.id === state.selId ? 'sel' : ''}" data-sel="${p.id}"><span class="dot" style="background:${p.color}"></span><span class="nm">${esc(p.name)}</span><span class="cnt">${summarise(p)}</span><button class="del" data-del="${p.id}" aria-label="Remove ${esc(p.name)}">&#x2715;</button></div>`,
    )
    .join('');
}

export function renderSchedule(state) {
  const host = document.getElementById('tab-schedule');
  if (!state.people.length || !state.selId) {
    host.innerHTML =
      '<div class="empty"><p>Add a person on the left, then choose how their rota works.</p></div>';
    return;
  }
  const p = state.people.find((x) => x.id === state.selId);
  let body = '';

  if (p.mode === 'weekly') {
    body = `<div class="weekblock"><div class="wlabel">Working days (same every week)<span class="quick"><button data-wd>Mon–Fri</button><button data-all>All</button><button data-none>None</button></span></div><div class="daysrow">${chips(p.work, 'w')}</div></div>`;
  } else if (p.mode === 'rotweek') {
    body = p.weeks
      .map(
        (wk, wi) =>
          `<div class="weekblock"><div class="wlabel">Week ${wi + 1}<span class="quick"><button data-rwd="${wi}">Mon–Fri</button><button data-rnone="${wi}">Clear</button>${p.weeks.length > 2 ? `<button data-rdel="${wi}">Remove</button>` : ''}</span></div><div class="daysrow">${rotChips(wk, wi)}</div></div>`,
      )
      .join('');
    body += `<div class="field"><div class="row"><button class="btn btn-ghost" data-addweek>+ Add another week</button><div><span class="minilabel">Pattern started the week of</span><input type="date" data-rotanchor value="${p.rotAnchor}"></div></div><small>Pick the date your pattern starts. It then repeats every ${p.weeks.length} weeks.</small></div>`;
  } else {
    body = renderBlockEditor(p);
  }

  let strip = '';
  const t = stripTime(new Date());
  for (let i = 0; i < 14; i++) {
    const d = new Date(t.getTime() + i * MS_PER_DAY);
    strip += `<i class="${worksOn(p, d) ? 'w' : ''}">${d.getDate()}</i>`;
  }

  host.innerHTML = `
    <div class="edithead">
      <span class="dot" style="background:${p.color}"></span>
      <span class="nm">${esc(p.name)}</span>
    </div>
    <div class="mode-select">
      <button class="mode-btn ${p.mode === 'weekly' ? 'on' : ''}" data-mode="weekly"><span class="t">The same days every week</span><span class="d">e.g. always Mon to Fri</span></button>
      <button class="mode-btn ${p.mode === 'rotweek' ? 'on' : ''}" data-mode="rotweek"><span class="t">A rota that rotates</span><span class="d">A 2, 3 or 4-week cycle</span></button>
      <button class="mode-btn ${p.mode === 'block' ? 'on' : ''}" data-mode="block"><span class="t">So many days on, then off</span><span class="d">e.g. 4 days on, 4 days off</span></button>
    </div>
    ${renderPresets()}
    <div class="daykey">
      <span class="kt">Legend</span>
      <span><i class="ks ks-work"></i> Working</span>
      <span><i class="ks ks-off"></i> Off</span>
    </div>
    ${body}
    <div class="preview">Next 14 days:<div class="previewstrip">${strip}</div></div>
  `;
}

export function renderCal(state) {
  // Month label
  document.getElementById('monthLabel').textContent = state.calMonth.toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  });

  // Filter bar — injected just above the month-nav inside tab-calendar
  const calTab = document.getElementById('tab-calendar');
  const filterEl = calTab.querySelector('.cal-filter-bar');
  // Remove old bar and re-inject so it always reflects latest people list
  if (filterEl) filterEl.remove();
  const barHtml = renderFilterBar(state);
  if (barHtml) {
    const monthNav = calTab.querySelector('.month-nav');
    monthNav.insertAdjacentHTML('beforebegin', barHtml);
  }

  // Determine which people to use
  const people = filteredPeople(state);

  const grid = document.getElementById('calGrid');
  let html = DOW_ORDER.map((i) => `<div class="dow">${DOW[i]}</div>`).join('');
  const startPad = (state.calMonth.getDay() + 6) % 7;
  const dim = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + 1, 0).getDate();
  for (let i = 0; i < startPad; i++) html += '<div class="cell pad"></div>';
  for (let d = 1; d <= dim; d++) {
    const date = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth(), d);
    const free = isFree(people, date);
    const mini =
      !free && people.length
        ? '<div class="mini">' +
          people
            .filter((p) => worksOn(p, date))
            .map((p) => `<i style="background:${p.color}"></i>`)
            .join('') +
          '</div>'
        : '';
    html += `<div class="cell ${free ? 'free' : ''}"><span class="d">${d}</span>${free ? '<span class="free-tag">Free</span>' : mini}</div>`;
  }
  grid.innerHTML = html;
}

export function renderList(state) {
  const s = document.getElementById('rangeStart').value;
  const e = document.getElementById('rangeEnd').value;
  const out = document.getElementById('resultList');
  const sumEl = document.getElementById('listSummary');

  const people = filteredPeople(state);

  if (!s || !e || !people.length) {
    out.innerHTML =
      '<div class="empty"><p>Add people and pick a date range to see every day all of them are free.</p></div>';
    sumEl.textContent = '';
    state.lastFrees = [];
    return;
  }

  const start = parseISO(s);
  const end = parseISO(e);
  const total = Math.floor((end - start) / MS_PER_DAY) + 1;
  const frees = findFreeDates(people, start, end);

  sumEl.innerHTML = `<b>${frees.length}</b> shared free day${frees.length !== 1 ? 's' : ''} out of ${total} across ${people.length} ${people.length === 1 ? 'person' : 'people'}.`;

  out.innerHTML = frees.length
    ? frees
        .map(
          (d) =>
            `<div class="rfree"><span class="rdate">${fmt(d)}</span><span class="rdow">${d.toLocaleDateString('en-GB', { weekday: 'long' })}</span></div>`,
        )
        .join('')
    : '<div class="empty"><p>No days where everyone is off in this range.</p></div>';

  state.lastFrees = frees;
}
