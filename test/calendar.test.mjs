import test from 'node:test';
import assert from 'node:assert/strict';
import { lintText, fixText, isLeapYear, daysInMonth, weekdayName } from '../src/index.mjs';

test('Gregorian calendar primitives handle century leap-year rules', () => {
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(1900), false);
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2027), false);
  assert.equal(isLeapYear(2028), true);
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2027, 2), 28);
  assert.equal(daysInMonth(2100, 2), 28);
  assert.equal(weekdayName(2027, 3, 4), 'Thursday');
  assert.equal(weekdayName(2027, 7, 15), 'Thursday');
  assert.equal(weekdayName(2028, 2, 29), 'Tuesday');
});

test('CAL001 flags impossible dates and accepts valid leap-day 2028-02-29', () => {
  const bad = lintText('Deadlines: 2027-02-29, April 31, 2027, 30 Feb 2027, 13/13/2027.');
  const cal1 = bad.diagnostics.filter((d) => d.ruleId === 'CAL001');
  assert.equal(cal1.length, 4);

  const ok = lintText('Leap deadline: 2028-02-29 and February 29, 2028.');
  assert.equal(ok.diagnostics.filter((d) => d.ruleId === 'CAL001').length, 0);
});

test('CAL002 detects weekday-vs-date mismatch and auto-fixes preserving style', () => {
  const res = fixText('Meet on Tuesday, March 4, 2027 and Mon, 2027-07-15.');
  assert.equal(res.before.diagnostics.filter((d) => d.ruleId === 'CAL002').length, 2);
  assert.equal(res.fixed, 'Meet on Thursday, March 4, 2027 and Thu, 2027-07-15.');
  assert.equal(res.after.diagnostics.filter((d) => d.ruleId === 'CAL002').length, 0);
});

test('CAL002 does NOT false-positive when 4-digit year is omitted', () => {
  const res = lintText('Recall Tuesday, March 4 when the policy changed.');
  assert.equal(res.diagnostics.filter((d) => d.ruleId === 'CAL002').length, 0);
});

test('CAL003 flags mixed DMY/MDY locales in the same document', () => {
  const res = lintText('Start: 14/03/2027. End: 03/28/2027. Review: 04/05/2027.');
  assert.equal(res.context.dateOrderConflict, true);
  assert.equal(res.diagnostics.filter((d) => d.ruleId === 'CAL003').length, 1);
  assert.equal(res.diagnostics.filter((d) => d.ruleId === 'CAL004').length, 1);
});

test('CAL004 skips identical day/month like 05/05/2027 and normalizes with explicit dateOrder', () => {
  const identical = lintText('Event on 05/05/2027.');
  assert.equal(identical.diagnostics.filter((d) => d.ruleId === 'CAL004').length, 0);

  const dmy = fixText('Due 03/04/2027.', { dateOrder: 'dmy' });
  assert.equal(dmy.fixed, 'Due 2027-04-03.');

  const mdy = fixText('Due 03/04/2027.', { dateOrder: 'mdy' });
  assert.equal(mdy.fixed, 'Due 2027-03-04.');

  const auto = fixText('Due 03/04/2027.', { dateOrder: 'auto' });
  assert.equal(auto.changed, false);
});

test('CAL005, CAL006, CAL007, CAL009, CAL010 trigger accurately', () => {
  const res = lintText(
    'Signed 03/04/05. Runs May 10, 2027 to May 8, 2027. Due Friday midnight. Target Q2 FY27.',
    { refDate: '2027-06-01', checkPast: true, profile: 'strict' }
  );
  const ids = new Set(res.diagnostics.map((d) => d.ruleId));
  assert.ok(ids.has('CAL005'));
  assert.ok(ids.has('CAL006'));
  assert.ok(ids.has('CAL007'));
  assert.ok(ids.has('CAL009'));
  assert.ok(ids.has('CAL010'));
});

test('CAL001 does not false-positive on prose "1 May be"', () => {
  const res = lintText('Item 1 May be skipped during initial import.');
  assert.equal(res.diagnostics.filter((d) => d.ruleId === 'CAL001').length, 0);
});
