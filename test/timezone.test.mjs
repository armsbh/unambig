import test from 'node:test';
import assert from 'node:assert/strict';
import { lintText, fixText, resolveLocalTime, getZoneOffsetMinutes } from '../src/index.mjs';

test('IANA timezone offset handles DST, Southern Hemisphere, and fractional offsets', () => {
  assert.equal(getZoneOffsetMinutes(Date.UTC(2027, 0, 15, 12), 'America/New_York'), -300); // EST
  assert.equal(getZoneOffsetMinutes(Date.UTC(2027, 6, 15, 12), 'America/New_York'), -240); // EDT
  assert.equal(getZoneOffsetMinutes(Date.UTC(2027, 0, 15, 12), 'Australia/Sydney'), 660); // AEDT (summer!)
  assert.equal(getZoneOffsetMinutes(Date.UTC(2027, 6, 15, 12), 'Australia/Sydney'), 600); // AEST (winter!)
  assert.equal(getZoneOffsetMinutes(Date.UTC(2027, 6, 15, 12), 'Asia/Kolkata'), 330);     // +05:30
  assert.equal(getZoneOffsetMinutes(Date.UTC(2027, 6, 15, 12), 'Asia/Kathmandu'), 345);   // +05:45
});

test('resolveLocalTime accurately identifies DST spring-forward gaps and fall-back folds', () => {
  // US 2027 DST starts March 14, 2:00 AM -> 3:00 AM
  const gap = resolveLocalTime(2027, 3, 14, 2, 30, 'America/New_York');
  assert.equal(gap.status, 'gap');
  assert.equal(gap.gapMinutes, 60);

  // US 2027 DST ends November 7, 2:00 AM -> 1:00 AM
  const fold = resolveLocalTime(2027, 11, 7, 1, 30, 'America/New_York');
  assert.equal(fold.status, 'fold');
  assert.equal(fold.matches.length, 2);
  assert.equal(fold.matches[0].offsetMinutes, -240); // EDT
  assert.equal(fold.matches[1].offsetMinutes, -300); // EST

  // India has no DST
  const india = resolveLocalTime(2027, 3, 14, 2, 30, 'Asia/Kolkata');
  assert.equal(india.status, 'unique');
});

test('TZ001 catches EST in July and EDT in January and auto-fixes cleanly', () => {
  const summer = fixText('Date: July 15, 2027\nCall starts at 10:00 AM EST.');
  assert.equal(summer.before.diagnostics.filter((d) => d.ruleId === 'TZ001').length, 1);
  assert.match(summer.fixed, /10:00 AM EDT/);

  const winter = fixText('Date: January 15, 2027\nCall starts at 10:00 AM EDT.');
  assert.equal(winter.before.diagnostics.filter((d) => d.ruleId === 'TZ001').length, 1);
  assert.match(winter.fixed, /10:00 AM EST/);

  // Arizona exception: MST is valid in July
  const az = lintText('July 15, 2027 in Phoenix, Arizona: call at 10:00 AM MST.');
  assert.equal(az.diagnostics.filter((d) => d.ruleId === 'TZ001').length, 0);
});

test('TZ002 flags colliding abbreviations and stays silent once clarified', () => {
  const bad = lintText('Sync at 3:00 PM IST.');
  assert.equal(bad.diagnostics.filter((d) => d.ruleId === 'TZ002').length, 1);

  const ok = lintText('Sync at 3:00 PM IST (UTC+05:30, Asia/Kolkata).');
  assert.equal(ok.diagnostics.filter((d) => d.ruleId === 'TZ002').length, 0);
});

test('TZ003 and TZ004 fire in prose for spring-forward gap and fall-back fold', () => {
  const res = lintText(
    'Phase 1: March 14, 2027 at 2:30 AM America/New_York.\n' +
    'Phase 2: November 7, 2027 at 1:30 AM America/New_York.'
  );
  assert.equal(res.diagnostics.filter((d) => d.ruleId === 'TZ003').length, 1);
  assert.equal(res.diagnostics.filter((d) => d.ruleId === 'TZ004').length, 1);
});

test('TZ005 verifies cross-TZ math and fixes 1-hour summer PDT->IST mistake', () => {
  // July 15, 2027: PDT = UTC-7, IST = UTC+5:30 (diff 12h30m) => 10:00 AM PDT = 10:30 PM IST
  const bad = fixText('July 15, 2027: 10:00 AM PDT / 11:30 PM IST.');
  const errs = bad.before.diagnostics.filter((d) => d.ruleId === 'TZ005');
  assert.equal(errs.length, 1);
  assert.match(bad.fixed, /10:30 PM IST/);

  // Winter: PST = UTC-8, IST = UTC+5:30 (diff 13h30m) => 10:00 AM PST = 11:30 PM IST (valid!)
  const good = lintText('January 15, 2027: 10:00 AM PST / 11:30 PM IST (UTC+05:30).');
  assert.equal(good.diagnostics.filter((d) => d.ruleId === 'TZ005').length, 0);
});

test('TZ006 catches omitted weekday rollover across midnight', () => {
  const missing = lintText('Friday, July 16, 2027: 11:00 PM PDT / 11:30 AM IST.');
  assert.equal(missing.diagnostics.filter((d) => d.ruleId === 'TZ006').length, 1);

  const present = lintText('Friday, July 16, 2027: 11:00 PM PDT / Saturday, 11:30 AM IST (UTC+05:30).');
  assert.equal(present.diagnostics.filter((d) => d.ruleId === 'TZ006').length, 0);
});

test('TZ007 and TZ009 flag inverted time ranges and invalid UTC offsets', () => {
  const res = lintText('Window: 14:00 - 09:00 UTC. Log offset UTC+15:70.');
  assert.equal(res.diagnostics.filter((d) => d.ruleId === 'TZ007').length, 1);
  assert.equal(res.diagnostics.filter((d) => d.ruleId === 'TZ009').length, 1);
});

test('DST checks use the meeting instant in both directions, including a different local date', () => {
  for (const text of [
    'March 14, 2027 at 1:30 AM EST / 6:30 AM UTC',
    'March 14, 2027 at 1:30 AM America/New_York / 6:30 AM UTC',
    'March 14, 2027 at 6:30 AM UTC / 1:30 AM ET',
    'March 14, 2027 at 4:30 AM UTC / 11:30 PM EST (previous day)',
    'March 14, 2027 at 3:30 AM EDT / 7:30 AM UTC',
    'October 3, 2027 at 1:30 AM AEST / 15:30 UTC (previous day)',
  ]) {
    const result = fixText(text);
    assert.equal(result.fixed, text);
    assert.deepEqual(result.before.diagnostics, [], text);
  }
});

test('nonexistent and repeated local times require a human decision before automatic conversion', () => {
  for (const [text, rule] of [
    ['March 14, 2027 at 2:30 AM EST / 7:30 AM UTC', 'TZ003'],
    ['November 7, 2027 at 1:30 AM EDT / 5:30 AM UTC', 'TZ004'],
    ['November 7, 2027 at 6:30 AM UTC / 1:30 AM America/New_York', 'TZ004'],
  ]) {
    const result = fixText(text);
    assert.equal(result.fixed, text);
    assert.deepEqual(result.before.diagnostics.map(d => d.ruleId), [rule]);
  }
});

test('DST corrections use consistent labels and times when a peer crosses the transition', () => {
  const result = fixText('March 14, 2027 at 7:30 AM UTC / 1:30 AM EST');
  assert.equal(result.fixed, 'March 14, 2027 at 7:30 AM UTC / 3:30 AM EDT');
  assert.deepEqual(result.after.diagnostics, []);
  assert.match(result.before.diagnostics.find(d => d.ruleId === 'TZ005').message, /3:30 AM EDT/);
});

test('repeated lookups keep distinct offsets across a DST boundary and across zones', () => {
  const boundary = Date.UTC(2027, 2, 14, 7);
  for (let i = 0; i < 2; i++) {
    assert.equal(getZoneOffsetMinutes(boundary - 1, 'America/New_York'), -300);
    assert.equal(getZoneOffsetMinutes(boundary, 'America/New_York'), -240);
    assert.equal(getZoneOffsetMinutes(boundary, 'Asia/Kolkata'), 330);
  }
});
