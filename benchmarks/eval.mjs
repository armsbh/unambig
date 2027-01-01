/**
 * Evaluates precision, recall, F1, false-positive rate, and latency/throughput
 * over the hand-labeled positive & adversarial-negative corpus.
 *
 * Usage:
 *   node benchmarks/eval.mjs
 *   node benchmarks/eval.mjs --check   (exits 1 if F1 < 0.98 or FPR > 0.0)
 */

import { performance } from 'node:perf_hooks';
import { lintText } from '../src/index.mjs';
import { CORPUS } from './corpus.mjs';

let tp = 0;
let fn = 0;
let fp = 0;
let tn = 0;
const failures = [];

const latencies = [];
for (const c of CORPUS) {
  const t0 = performance.now();
  const res = lintText(c.text, { refDate: '2027-01-01', profile: c.profile ?? 'balanced' });
  latencies.push(performance.now() - t0);
  const fired = new Set(res.diagnostics.map((d) => d.ruleId));

  if (c.expect) {
    for (const ruleId of c.expect) {
      if (fired.has(ruleId)) {
        tp++;
      } else {
        fn++;
        failures.push({ id: c.id, kind: 'FN', expected: ruleId, fired: [...fired], text: c.text });
      }
    }
  }
  if (c.forbid) {
    for (const ruleId of c.forbid) {
      if (fired.has(ruleId)) {
        fp++;
        failures.push({ id: c.id, kind: 'FP', forbidden: ruleId, fired: [...fired], text: c.text });
      } else {
        tn++;
      }
    }
  }
}

// Throughput benchmark: 500 runs over a realistic multi-bug document
const throughputDoc = [
  'Date: Tuesday, July 15, 2027',
  'Time: 10:00 AM EST / 11:30 PM IST',
  'Budget: $5 crore (1.5 crore = 1.5 million).',
  'Infra: 500 GB storage on 100 Mbps (100 MB/s).',
  'Due Friday midnight within 5 days before 03/04/2027.',
].join('\n');
const tStart = performance.now();
const iters = 500;
for (let i = 0; i < iters; i++) {
  lintText(throughputDoc, { refDate: '2027-01-01', profile: 'india-global' });
}
const totalMs = performance.now() - tStart;
const docsPerSec = Math.round((iters / totalMs) * 1000);
const avgMs = totalMs / iters;

latencies.sort((a, b) => a - b);
const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? 0;
const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;

const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
const fpr = fp + tn === 0 ? 0 : fp / (fp + tn);

console.log(`unambig Evaluation Benchmark (${CORPUS.length} labeled cases)`);
console.log(`--------------------------------------------------`);
console.log(`True Positives:    ${tp}`);
console.log(`False Negatives:   ${fn}`);
console.log(`True Negatives:    ${tn}`);
console.log(`False Positives:   ${fp}`);
console.log(`Precision:         ${(precision * 100).toFixed(2)}%`);
console.log(`Recall:            ${(recall * 100).toFixed(2)}%`);
console.log(`F1 Score:          ${(f1 * 100).toFixed(2)}%`);
console.log(`False Positive %:  ${(fpr * 100).toFixed(2)}%`);
console.log(`Latency p50 / p95: ${p50.toFixed(2)} ms / ${p95.toFixed(2)} ms`);
console.log(`Throughput:        ${docsPerSec} docs/sec (${avgMs.toFixed(2)} ms/doc)`);

if (failures.length > 0) {
  console.log('\nFailures:');
  for (const f of failures) {
    console.log(`  [${f.kind}] ${f.id}: ${JSON.stringify(f)}`);
  }
}

if (process.argv.includes('--check') && (f1 < 0.98 || fp > 0)) {
  process.exitCode = 1;
}
