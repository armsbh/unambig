import test from 'node:test';
import assert from 'node:assert/strict';
import { fixText } from '../src/index.mjs';
import { TEXT_PRESETS } from '../web/presets.mjs';

test('the opening example corrects two facts while keeping the numeric date open', () => {
  const sample = TEXT_PRESETS[0];
  const result = fixText(sample.text, sample);
  assert.equal(result.appliedCount, 2);
  assert.match(result.fixed, /Thursday, July 15, 2027/);
  assert.match(result.fixed, /15 million/);
  assert.match(result.fixed, /03\/04\/2027/);
  assert.deepEqual(result.after.diagnostics.map(d => d.ruleId), ['CAL004']);
  assert.equal(result.after.diagnostics[0].candidates.length, 2);
});

test('the portfolio example rolls over without guessing a zone or changing the draft', () => {
  const sample = TEXT_PRESETS.find(p => p.id === 'rollover');
  const result = fixText(sample.text, sample);
  assert.equal(result.changed, false);
  assert.ok(result.before.diagnostics.some(d => d.message.includes('Saturday')));
  assert.ok(result.before.diagnostics.some(d => d.message.includes('IST') && d.candidates.length > 1));
});
