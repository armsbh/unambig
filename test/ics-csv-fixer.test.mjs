import test from 'node:test';
import assert from 'node:assert/strict';
import { lintIcs, lintCsv, fixText, createUnifiedDiff } from '../src/index.mjs';

test('lintIcs detects summary contradiction, floating time, DST gap, invalid TZID, inverted duration, and monthly day-31', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'SUMMARY:Tuesday Sync - 10:00 AM EST',
    'DTSTART:20270715T140000Z',
    'DTEND:20270715T150000Z',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Floating',
    'DTSTART:20270720T090000',
    'DTEND:20270720T100000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Gap Event',
    'DTSTART;TZID=America/New_York:20270314T023000',
    'DTEND;TZID=America/New_York:20270314T033000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Bad Zone',
    'DTSTART;TZID=Mars/Olympus:20270715T100000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Inverted',
    'DTSTART:20270715T150000Z',
    'DTEND:20270715T140000Z',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:Monthly 31',
    'DTSTART:20270131T080000Z',
    'DTEND:20270131T090000Z',
    'RRULE:FREQ=MONTHLY',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const res = lintIcs(ics, { filename: 'test.ics' });
  const ids = new Set(res.diagnostics.map((d) => d.ruleId));
  assert.ok(ids.has('ICS001'));
  assert.ok(ids.has('ICS002'));
  assert.ok(ids.has('ICS003'));
  assert.ok(ids.has('ICS004'));
  assert.ok(ids.has('ICS005'));
  assert.ok(ids.has('TZ003'));
  assert.equal(res.eventCount, 6);
});

test('lintCsv detects BOM, mojibake, ragged row, mixed dates, mixed numbers, leading zeros, big ints, gene traps, and formula injection', () => {
  const csv =
    '\uFEFFid,date,amt,pin,gene,note\n' +
    '1234567890123456789,14/03/2027,"1,250.50",011001,MARCH1,cafÃ©\r\n' +
    '1234567890123456790,03/28/2027,"1.250,50",00123,SEPT2,=SUM(A1:A2)\n' +
    '1234567890123456791,04/05/2027,"900.00",560001\n';

  const res = lintCsv(csv, { filename: 'test.csv' });
  const ids = new Set(res.diagnostics.map((d) => d.ruleId));
  assert.ok(ids.has('CSV001'));
  assert.ok(ids.has('CSV003'));
  assert.ok(ids.has('CSV004'));
  assert.ok(ids.has('CSV005'));
  assert.ok(ids.has('CSV006'));
  assert.ok(ids.has('CSV007'));
});

test('fixText produces valid unified diff and is strictly idempotent', () => {
  const sample =
    'Date: Tuesday, July 15, 2027\n' +
    'Time: 10:00 AM EST / 11:30 PM IST\n' +
    'Budget: 10 lakh (100,000)\n' +
    'Speed: 100 Mbps (100 MB/s)\n' +
    'Dist: 100 km (50 mi)\n' +
    'Temp: 37°C (90°F)\n';

  const pass1 = fixText(sample);
  assert.equal(pass1.changed, true);
  assert.ok(pass1.diff.includes('--- a/'));
  assert.ok(pass1.diff.includes('+++ b/'));

  const pass2 = fixText(pass1.fixed);
  assert.equal(pass2.changed, false);
  assert.equal(pass2.fixed, pass1.fixed);
  assert.equal(createUnifiedDiff('a\nb', 'a\nb'), '');
});
