import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/server.mjs';
import { RULE_CATALOG } from '../src/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(HERE, '..', 'bin', 'unambig.mjs');

function runBin(args, input) {
  try {
    const stdout = execFileSync(process.execPath, [BIN, ...args], {
      input,
      encoding: 'utf8',
    });
    return { code: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      code: err.status ?? 1,
      stdout: err.stdout?.toString() ?? '',
      stderr: err.stderr?.toString() ?? '',
    };
  }
}

test('CLI check stdin supports json, sarif, markdown, diff, and exit codes', () => {
  const input = 'Tuesday, July 15, 2027 at 10:00 AM EST.';

  const json = runBin(['check', '--stdin', '--format', 'json'], input);
  assert.equal(json.code, 1);
  const parsed = JSON.parse(json.stdout);
  assert.ok(parsed.counts.error >= 2);

  const sarif = runBin(['check', '--stdin', '--format', 'sarif'], input);
  assert.equal(sarif.code, 1);
  const sObj = JSON.parse(sarif.stdout);
  assert.equal(sObj.version, '2.1.0');
  assert.equal(sObj.runs[0].tool.driver.rules.length, RULE_CATALOG.length);

  const md = runBin(['check', '--stdin', '--format', 'markdown', '--fail-on', 'never'], input);
  assert.equal(md.code, 0);
  assert.match(md.stdout, /^# unambig Report/m);

  const fix = runBin(['fix', '--stdin'], input);
  assert.equal(fix.code, 0);
  assert.match(fix.stdout, /\+Thursday, July 15, 2027 at 10:00 AM EDT\./);
});

test('CLI resolve, convert, rules, and explain work cleanly', () => {
  const res = runBin(['resolve', '2027-07-15 10:00 America/New_York', '--to', 'Asia/Kolkata,UTC', '--format', 'json']);
  assert.equal(res.code, 0);
  const data = JSON.parse(res.stdout);
  assert.equal(data.utcIso, '2027-07-15T14:00:00.000Z');
  assert.equal(data.zones[0].time, '19:30');

  const conv = runBin(['convert', '10 TB to TiB']);
  assert.equal(conv.code, 0);
  assert.match(conv.stdout, /9\.09 TiB/);

  const exp = runBin(['explain', 'TZ001']);
  assert.equal(exp.code, 0);
  assert.match(exp.stdout, /DST abbreviation mismatch/);
});

test('HTTP server serves web UI, ES modules, API endpoints, and blocks path traversal', async () => {
  const { server, address } = await startServer({ port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const req = (pathname, opts = {}) =>
      new Promise((resolve, reject) => {
        const u = new URL(pathname, base);
        const r = http.request(u, opts, (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
        });
        r.on('error', reject);
        if (opts.body) r.write(opts.body);
        r.end();
      });

    const home = await req('/');
    assert.equal(home.status, 200);
    assert.match(home.body, /unambig/);
    assert.ok(home.headers['content-security-policy']);

    const mod = await req('/src/index.mjs');
    assert.equal(mod.status, 200);
    assert.match(mod.headers['content-type'], /javascript/);

    const api = await req('/api/lint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Tuesday, March 4, 2027.' }),
    });
    assert.equal(api.status, 200);
    const lintData = JSON.parse(api.body);
    assert.equal(lintData.diagnostics[0].ruleId, 'CAL002');

    // Path traversal blocked
    const trav = await req('/web/../../package.json');
    assert.ok(trav.status === 403 || trav.status === 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
