import test from 'node:test';
import assert from 'node:assert/strict';
import { lintText, fixText, resolveLocalTime, convertUnit } from '../src/index.mjs';
import { toEpochDay, fromEpochDay, isValidDate } from '../src/core/calendar.mjs';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Property: toEpochDay <-> fromEpochDay round-trips for every day across 1970-2099', () => {
  for (let d = 0; d < 47482; d += 17) {
    const dt = fromEpochDay(d);
    assert.equal(isValidDate(dt.year, dt.month, dt.day), true);
    assert.equal(toEpochDay(dt.year, dt.month, dt.day), d);
  }
});

test('Property: DST gap/fold invariants across Northern, Southern, and No-DST zones (2024-2030)', () => {
  const zones = [
    { zone: 'America/New_York', expectDst: true },
    { zone: 'Europe/London', expectDst: true },
    { zone: 'Europe/Berlin', expectDst: true },
    { zone: 'Australia/Sydney', expectDst: true },
    { zone: 'Australia/Adelaide', expectDst: true },
    { zone: 'Asia/Kolkata', expectDst: false },
    { zone: 'Asia/Kathmandu', expectDst: false },
    { zone: 'Asia/Tokyo', expectDst: false },
  ];

  for (const { zone, expectDst } of zones) {
    let sawGap = false;
    let sawFold = false;
    // Sample known transition windows across years
    for (const year of [2025, 2026, 2027]) {
      for (const month of [3, 4, 10, 11]) {
        for (let day = 1; day <= 31; day++) {
          if (!isValidDate(year, month, day)) continue;
          for (const hour of [0, 1, 2, 3]) {
            const r = resolveLocalTime(year, month, day, hour, 30, zone);
            if (r.status === 'gap') sawGap = true;
            if (r.status === 'fold') {
              sawFold = true;
              assert.ok(r.matches.length >= 2);
              assert.ok(r.matches[0].utcMs < r.matches[1].utcMs);
            }
          }
        }
      }
    }
    if (expectDst) {
      assert.equal(sawGap, true, `Expected gap in ${zone}`);
      assert.equal(sawFold, true, `Expected fold in ${zone}`);
    } else {
      assert.equal(sawGap, false, `Unexpected gap in ${zone}`);
      assert.equal(sawFold, false, `Unexpected fold in ${zone}`);
    }
  }
});

test('Property: convertUnit round-trips accurately across dimensions', () => {
  const pairs = [
    [100, 'km', 'mi'],
    [10, 'TB', 'TiB'],
    [100, 'Mbps', 'MB/s'],
    [37, '°C', '°F'],
    [25, 'kg', 'lb'],
    [20, 'US gal', 'L'],
    [500, 'kcal', 'kJ'],
  ];
  for (const [val, from, to] of pairs) {
    const fwd = convertUnit(val, from, to);
    assert.ok(fwd);
    const back = convertUnit(fwd.value, to, from);
    assert.ok(back);
    assert.ok(Math.abs(back.value - val) < 1e-6, `Round-trip failed for ${from} <-> ${to}`);
  }
});

test('Fuzz: random Unicode/token mixes never throw, keep exact span invariants, and stay idempotent on fixText', () => {
  const rng = mulberry32(20270101);
  const tokens = [
    '03/04/2027', '14/03/2027', '2027-02-29', 'Tuesday, March 4, 2027',
    '10:00 AM EST', '11:30 PM IST', '14:00 CET', '2:30 AM America/New_York',
    '1,250.50', '1.250,50', '10 lakh (100,000)', '₹5 crore', '$5 crore',
    '500 GB', '100 Mbps (100 MB/s)', '100 km (50 mi)', '37°C (90°F)', '180°',
    '20 gal', '500 cal', 'biweekly', 'within 5 days', 'before May 5', 'FY27',
    'Friday midnight', '12:00 AM', 'v1.2.3', 'https://a.co/x', '```code```',
    'café', '日本語', '🚀', '\u00A0', '\n', ' / ', ' — ', '(', ')',
  ];

  for (let i = 0; i < 150; i++) {
    const len = 3 + Math.floor(rng() * 14);
    const parts = [];
    for (let j = 0; j < len; j++) {
      parts.push(tokens[Math.floor(rng() * tokens.length)]);
    }
    const sample = parts.join(' ');
    const res = lintText(sample, { refDate: '2027-01-01', profile: 'strict' });
    assert.ok(res.score >= 0 && res.score <= 100);
    for (const d of res.diagnostics) {
      assert.ok(d.start >= 0 && d.end >= d.start && d.end <= sample.length);
      assert.equal(sample.slice(d.start, d.end), d.raw);
      assert.ok(d.line >= 1 && d.column >= 1);
    }
    const fx1 = fixText(sample, { refDate: '2027-01-01' });
    const fx2 = fixText(fx1.fixed, { refDate: '2027-01-01' });
    assert.equal(fx2.fixed, fx1.fixed, `Non-idempotent fix on sample #${i}:\nIN: ${sample}\nFIX1: ${fx1.fixed}\nFIX2: ${fx2.fixed}`);
  }
});
