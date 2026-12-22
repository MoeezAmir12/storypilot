#!/usr/bin/env node
'use strict';
/**
 * Completion dates for a story's build estimate, counting working days (Monday to Friday) from the start date.
 *
 *   node estimate-dates.cjs --best 12 --likely 17 --worst 25 [--start 2026-11-13]
 *
 * The start is the first working day of development: by default the next working day after today (the day after the
 * artifacts are published). The start day is day 1. Saturdays and Sundays are skipped; public holidays are not
 * counted, and the map says so. Prints JSON:
 *   {"start", "best": {"days", "by", "label"}, "likely": {…}, "worst": {…}, "note"}
 * Copy the dates into the map's Timeline section, its facts row, the report and the planned record.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const label = d => `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const isWorkday = d => d.getDay() !== 0 && d.getDay() !== 6;
const nextDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

/** The first working day on or after d. */
function onOrAfter(d) { let x = d; while (!isWorkday(x)) x = nextDay(x); return x; }

/** The date on which working day n ends, the start being day 1. */
function addWorkingDays(start, n) {
  let d = onOrAfter(start);
  for (let count = 1; count < n; ) { d = nextDay(d); if (isWorkday(d)) count++; }
  return d;
}

function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? d : null;
}

function estimateDates({ start, best, likely, worst }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const s = onOrAfter(start || nextDay(today));
  const out = { start: iso(s), startLabel: label(s) };
  for (const [name, days] of [['best', best], ['likely', likely], ['worst', worst]]) {
    if (!Number.isInteger(days) || days < 1) throw new Error(`--${name} must be a whole number of working days (1 or more).`);
    const by = addWorkingDays(s, days);
    out[name] = { days, by: iso(by), label: label(by) };
  }
  out.note = 'Working days are Monday to Friday; public holidays and leave are not counted.';
  return out;
}

if (require.main === module) {
  const a = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
  try {
    const start = a.start ? parseDate(a.start) : null;
    if (a.start && !start) throw new Error('--start must be a date, yyyy-mm-dd.');
    console.log(JSON.stringify(estimateDates({ start, best: Number(a.best), likely: Number(a.likely), worst: Number(a.worst) }), null, 2));
  } catch (e) { console.error(e.message); process.exit(1); }
} else {
  module.exports = { estimateDates, addWorkingDays };
}
