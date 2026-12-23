// Refreshes holidays.js from Google's "Holidays in Indonesia" calendar.
// Run every month by .github/workflows/update-holidays.yml, no account or key needed.
// Usage: node scripts/update_holidays.mjs calendar.ics [--today=YYYY-MM-DD]
// It also reads a text file with one event per line: date|title|description
// Exit 0: done, or nothing to change. Exit 2: the reading looks wrong, so holidays.js was not touched.
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const file = new URL('../holidays.js', import.meta.url);
const args = process.argv.slice(2), input = args.find(a => !a.startsWith('--'));
const today = (args.find(a => a.startsWith('--today=')) || '').slice(8) || new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // Jakarta
const stop = m => { console.error('STOPPED, holidays.js not changed: ' + m); process.exit(2); };
if (!input) stop('no events file given');

const old = { window: {} };
vm.runInNewContext(readFileSync(file, 'utf8'), old);
const had = { ...old.window.HOLIDAYS }, years = [...old.window.HOLIDAY_YEARS], worked = [...(old.window.HOLIDAYS_WORKED || [])];

const names = [[/nyepi/i, 'Nyepi'], [/idul fitri/i, 'Idul Fitri'], [/idul adha/i, 'Idul Adha'], [/islamic new year/i, 'Islamic New Year'], [/labou?r day/i, 'Labour Day'],
  [/independence day/i, 'Independence Day'], [/waisak/i, 'Waisak Day'], [/ascension day/i, 'Ascension Day of Jesus Christ'], [/chinese new year joint/i, 'Chinese New Year'], [/christmas eve/i, 'Christmas Eve'], [/good friday/i, 'Good Friday']];
const clean = t => ((names.find(([r]) => r.test(t)) || [])[1] || t.replace(/\s*\(tentative\)/i, '').replace(/["\\<>&]/g, '').trim().slice(0, 60)) + (/joint holiday/i.test(t) ? ' (joint holiday)' : '');

const fresh = {}, tentative = new Set();
let seen = 0;
// calendar file: unfold long lines, then turn each event into date|title|description
const fromIcs = t => t.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1).map(e => {
  const get = k => ((e.match(new RegExp('^' + k + '(?:;[^:\\r\\n]*)?:(.*)$', 'm')) || [])[1] || '').trim().replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').replace(/\|/g, '/');
  return [get('DTSTART').slice(0, 8).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'), get('SUMMARY'), get('DESCRIPTION')].join('|');
});
const text = readFileSync(input, 'utf8');
if (/^\s*</.test(text)) stop('got a web page instead of a calendar');
if (text.includes('BEGIN:VCALENDAR') && !text.includes('END:VCALENDAR')) stop('the calendar download was cut off');
for (const line of (text.includes('BEGIN:VCALENDAR') ? fromIcs(text) : text.split(/\r?\n/)).filter(l => l.trim())) {
  const [date, title, kind = ''] = line.split('|').map(x => x.trim()), d = new Date(date + 'T12:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || isNaN(d) || d.toISOString().slice(0, 10) !== date || !title) stop('cannot read this line: ' + line);
  if (/^public holiday/i.test(kind) && date >= today) seen++;
  if (!/^public holiday/i.test(kind) || d.getUTCDay() % 6 === 0 || worked.includes(date)) continue; // observances, weekends, days the team works
  fresh[date] = clean(title);
  if (/tentative/i.test(title + kind)) tentative.add(date);
}

if (seen < 10) stop(`only ${seen} public holidays from ${today} on; read at least the next 12 months`);

// Days already behind us stay as they are, so old reports never change.
const next = {};
for (const d in had) if (d < today) next[d] = had[d];
for (const d in fresh) if (d >= today) next[d] = fresh[d];
const count = y => Object.keys(next).filter(d => +d.slice(0, 4) === y).length;
const thisYear = +today.slice(0, 4);
for (const y of years) if (y >= thisYear && count(y) < 10) stop(`only ${count(y)} holidays found for ${y}, expected at least 10`);
const added = Object.keys(next).filter(d => !had[d]), removed = Object.keys(had).filter(d => !next[d]), renamed = Object.keys(next).filter(d => had[d] && had[d] !== next[d]);
const moved = [...added, ...removed].filter(d => years.includes(+d.slice(0, 4)));
if (moved.length > 14) stop(`${moved.length} dates would change in years already listed: ${moved.sort().join(', ')}`);
for (const y of new Set(Object.keys(next).map(d => +d.slice(0, 4)))) if (!years.includes(y)) {
  if (count(y) >= 10) years.push(y); else for (const d in next) if (+d.slice(0, 4) === y) { delete next[d]; added.splice(added.indexOf(d), 1); }
}
if (!added.length && !removed.length && !renamed.length) { console.log('NO CHANGES. Years listed: ' + years.join(', ')); process.exit(0); }

const lines = Object.keys(next).sort().map(d => `  "${d}": "${next[d]}",${tentative.has(d) ? ' // tentative, may still move' : ''}`);
writeFileSync(file, `// Public holidays in Indonesia that fall on a weekday, from Google's "Holidays in Indonesia" calendar (read ${today}).
// Not counted as working days in Pulse or on the Sprint board. Joint holidays (cuti bersama) are included.
// Kept up to date by scripts/update_holidays.mjs. HOLIDAY_YEARS lists the years that are filled in.
// If the team works on one of these days, delete its line and add the date to HOLIDAYS_WORKED so it stays out.
window.HOLIDAY_YEARS = [${years.sort().join(', ')}];
window.HOLIDAYS_WORKED = [${worked.map(d => `"${d}"`).join(', ')}];
window.HOLIDAYS = {
${lines.join('\n')}
};
`.replace(/\n/g, '\r\n'));
const show = (t, a, from) => a.length && console.log(t + ': ' + a.sort().map(d => `${d} ${from[d]}`).join('; '));
console.log('UPDATED holidays.js. Years listed: ' + years.join(', '));
show('Added', added, next); show('Removed', removed, had); show('Renamed', renamed, next);
