import test from 'node:test';
import assert from 'node:assert/strict';
import { lintText } from '../src/index.mjs';

test('COM001, COM002, COM003, COM004 fire accurately and honor clarifications', () => {
  const bad = lintText(
    'Valid until May 5. Refund within 5 days. Syncs biweekly. Review by EOD.',
    { profile: 'strict' }
  );
  const ids = new Set(bad.diagnostics.map((d) => d.ruleId));
  assert.ok(ids.has('COM001'));
  assert.ok(ids.has('COM002'));
  assert.ok(ids.has('COM003'));
  assert.ok(ids.has('COM004'));

  const ok = lintText(
    'Valid until 2027-05-05 (inclusive). Refund within 5 business days. Syncs every two weeks.',
    { profile: 'strict' }
  );
  assert.equal(ok.diagnostics.filter((d) => d.category === 'commitments').length, 0);
});

test('maskText suppresses code blocks, inline code, URLs, emails, semver, IPs, SHAs, and paths', () => {
  const md = [
    'Version v2.4.1 deployed at https://example.com/2027-02-29/100GB from 192.168.1.10/24.',
    'Email ops@example.com or check `src/01/02/app.js` and commit a1b2c3d4e5f6a7b8c9d0.',
    '```bash',
    'echo "03/04/2027 10:00 AM EST $500 500 GB February 29, 2027"',
    '```',
    '<!-- 03/04/2027 $999 -->',
  ].join('\n');

  const res = lintText(md, { markdown: true });
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics, null, 2));
});

test('inline suppression directives silence specific or all rules on target lines', () => {
  const doc = [
    '<!-- unambig-ignore-next-line: CAL004 -->',
    'Legacy date: 03/04/2027 and $500.',
    '<!-- unambig-disable -->',
    'Ignored: 03/04/2027 $500 10 TB.',
    '<!-- unambig-enable -->',
    'Active again: 03/04/2027.',
  ].join('\n');

  const res = lintText(doc, { markdown: true });
  assert.equal(res.diagnostics.filter((d) => d.line === 2 && d.ruleId === 'CAL004').length, 0);
  assert.equal(res.diagnostics.filter((d) => d.line === 2 && d.ruleId === 'CUR001').length, 1);
  assert.equal(res.diagnostics.filter((d) => d.line === 4).length, 0);
  assert.equal(res.diagnostics.filter((d) => d.line === 6 && d.ruleId === 'CAL004').length, 1);
});
