import test from 'node:test';
import assert from 'node:assert/strict';
import { lintText, fixText, convertUnit, convertNumberExpr, classifyFormattedNumber } from '../src/index.mjs';

test('classifyFormattedNumber handles US, EU, Indian, ambiguous, and malformed formats', () => {
  assert.equal(classifyFormattedNumber('1,234.56').kind, 'us');
  assert.equal(classifyFormattedNumber('1.234,56').kind, 'eu');
  assert.equal(classifyFormattedNumber('12,34,567').kind, 'indian');
  assert.equal(classifyFormattedNumber('1,234').kind, 'ambiguous-comma');
  assert.equal(classifyFormattedNumber('1.234').kind, 'ambiguous-dot');
  assert.equal(classifyFormattedNumber('1,23,4567').kind, 'malformed');
});

test('NUM001, NUM003, NUM004, NUM005, NUM006 fire with exact math', () => {
  const mix = lintText('Invoice A: 1,250.50. Invoice B: 1.250,50. Typo: 1,23,4567.');
  assert.equal(mix.diagnostics.filter((d) => d.ruleId === 'NUM001').length, 1);
  assert.equal(mix.diagnostics.filter((d) => d.ruleId === 'NUM003').length, 1);

  const scale = fixText('Reserve: 10 lakh (100,000). Round: $5 crore (1.5 crore = 1.5 million).');
  assert.equal(scale.before.diagnostics.filter((d) => d.ruleId === 'NUM004').length, 2);
  assert.match(scale.fixed, /10 lakh \(1,000,000\)/);
  assert.match(scale.fixed, /1\.5 crore = 15 million/);

  // Do NOT false-positive on FX pairs with different currencies ($1M vs ₹8.4 Cr)
  const fx = lintText('Deal: $1M (₹8.4 crore) USD.');
  assert.equal(fx.diagnostics.filter((d) => d.ruleId === 'NUM004').length, 0);

  const pp = lintText('Conversion rose from 10% to 15%, a 5% increase.');
  assert.equal(pp.diagnostics.filter((d) => d.ruleId === 'NUM006').length, 1);

  const indStrict = lintText('Budget: ₹5 crore.', { profile: 'india-global' });
  assert.equal(indStrict.diagnostics.filter((d) => d.ruleId === 'NUM005').length, 1);
});

test('CUR001, CUR002, CUR003 behave with document-level currency scope', () => {
  const bare = lintText('Fee: $500. Deposit: ¥10000. Bail: £200. Post: Rs. 500.');
  assert.equal(bare.diagnostics.filter((d) => d.ruleId === 'CUR001').length, 3);
  assert.equal(bare.diagnostics.filter((d) => d.ruleId === 'CUR003').length, 1);

  // When USD/INR are declared, CUR001/CUR003 stay quiet!
  const scoped = lintText('All figures in USD or INR. Fee: $500. Post: Rs. 500.');
  assert.equal(scoped.diagnostics.filter((d) => d.ruleId === 'CUR001').length, 0);
  assert.equal(scoped.diagnostics.filter((d) => d.ruleId === 'CUR003').length, 0);

  const mismatch = lintText('Budget: $5 crore.');
  assert.equal(mismatch.diagnostics.filter((d) => d.ruleId === 'CUR002').length, 1);
});

test('UNIT001–UNIT006 catch SI/IEC, bits/bytes, Imperial, cal, bare degree, and bad conversions', () => {
  const res = fixText(
    'Quota: 500 GB. Link: 100 mb/s and 100 Mbps (100 MB/s). ' +
    'Tank: 20 gal. Burned 500 cal. Bake at 180°. ' +
    'Distance: 100 km (50 mi). Fever: 37°C (90°F).'
  );
  const ids = new Set(res.before.diagnostics.map((d) => d.ruleId));
  assert.ok(ids.has('UNIT001'));
  assert.ok(ids.has('UNIT002'));
  assert.ok(ids.has('UNIT003'));
  assert.ok(ids.has('UNIT004'));
  assert.ok(ids.has('UNIT005'));
  assert.ok(ids.has('UNIT006'));
  assert.match(res.fixed, /100 Mbps \(12\.5 MB\/s\)/);
  assert.match(res.fixed, /100 km \(62\.14 mi\)/);
  assert.match(res.fixed, /37°C \(98\.6°F\)/);

  // Angles must NOT trigger UNIT005
  const angle = lintText('Rotate the beam by an angle of 45° clockwise.');
  assert.equal(angle.diagnostics.filter((d) => d.ruleId === 'UNIT005').length, 0);
});

test('convertUnit and convertNumberExpr return accurate values', () => {
  const tb = convertUnit(10, 'TB', 'TiB');
  assert.ok(tb && Math.abs(tb.value - 9.094947) < 0.001);
  const c = convertUnit(100, '°C', '°F');
  assert.ok(c && Math.abs(c.value - 212) < 0.001);
  const ind = convertNumberExpr('12.5 crore');
  assert.ok(ind && ind.value === 125_000_000);
});
