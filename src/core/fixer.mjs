/**
 * Non-destructive deterministic auto-fixer and unified diff generator.
 * Guarantees:
 * - Only applies patches where `autoFixable === true` and `replacement !== null`
 * - Never applies overlapping patches (higher severity wins, earlier wins on tie)
 * - Guarantees clean coordinate stability by applying patches from end -> start
 */

import { SEVERITY_RANK } from './diagnostics.mjs';
import { spansOverlap } from './span.mjs';

/**
 * Selects the maximal non-overlapping set of deterministic fixes.
 * @param {Array<any>} diagnostics
 */
export function selectFixablePatches(diagnostics) {
  const candidates = diagnostics.filter(
    (d) => d.autoFixable && typeof d.replacement === 'string' && d.replacement !== d.raw && d.end >= d.start
  );
  candidates.sort((a, b) => {
    const sev = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sev !== 0) return sev;
    const lenA = a.end - a.start;
    const lenB = b.end - b.start;
    if (lenB !== lenA) return lenB - lenA;
    return a.start - b.start;
  });

  /** @type {typeof candidates} */
  const accepted = [];
  for (const c of candidates) {
    if (!accepted.some((a) => spansOverlap(a.start, a.end, c.start, c.end))) {
      accepted.push(c);
    }
  }
  // Sort ascending for reporting
  accepted.sort((a, b) => a.start - b.start);
  return accepted;
}

/**
 * Applies all safe deterministic patches to `text`.
 * @param {string} text
 * @param {Array<any>} diagnostics
 * @returns {{ fixed: string, applied: Array<any>, skipped: number }}
 */
export function applyFixes(text, diagnostics) {
  const patches = selectFixablePatches(diagnostics);
  if (patches.length === 0) {
    return { fixed: text, applied: [], skipped: diagnostics.length };
  }
  let out = text;
  // Apply in reverse order so earlier offsets stay valid
  for (let i = patches.length - 1; i >= 0; i--) {
    const p = patches[i];
    if (out.slice(p.start, p.end) !== p.raw) continue;
    out = out.slice(0, p.start) + p.replacement + out.slice(p.end);
  }
  return {
    fixed: out,
    applied: patches,
    skipped: diagnostics.length - patches.length,
  };
}

/**
 * Builds a minimal unified diff (line-based LCS with context lines) with zero dependencies.
 * @param {string} oldText
 * @param {string} newText
 * @param {string} [filename='input']
 * @param {number} [contextLines=2]
 */
export function createUnifiedDiff(oldText, newText, filename = 'input', contextLines = 2) {
  if (oldText === newText) return '';
  const a = oldText.replace(/\r\n/g, '\n').split('\n');
  const b = newText.replace(/\r\n/g, '\n').split('\n');

  // Simple prefix/suffix trim + line diff via LCS matrix (bounded for huge files)
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }

  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);

  /** @type {Array<{ op: ' ' | '-' | '+', text: string, oldLine: number, newLine: number }>} */
  const ops = [];
  for (let i = 0; i < prefix; i++) {
    ops.push({ op: ' ', text: a[i], oldLine: i + 1, newLine: i + 1 });
  }

  if (aMid.length * bMid.length <= 250_000) {
    const n = aMid.length;
    const m = bMid.length;
    /** @type {Int32Array[]} */
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = aMid[i] === bMid[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (aMid[i] === bMid[j]) {
        ops.push({ op: ' ', text: aMid[i], oldLine: prefix + i + 1, newLine: prefix + j + 1 });
        i++; j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ op: '-', text: aMid[i], oldLine: prefix + i + 1, newLine: prefix + j + 1 });
        i++;
      } else {
        ops.push({ op: '+', text: bMid[j], oldLine: prefix + i + 1, newLine: prefix + j + 1 });
        j++;
      }
    }
    while (i < n) {
      ops.push({ op: '-', text: aMid[i], oldLine: prefix + i + 1, newLine: prefix + j + 1 });
      i++;
    }
    while (j < m) {
      ops.push({ op: '+', text: bMid[j], oldLine: prefix + i + 1, newLine: prefix + j + 1 });
      j++;
    }
  } else {
    for (let i = 0; i < aMid.length; i++) {
      ops.push({ op: '-', text: aMid[i], oldLine: prefix + i + 1, newLine: prefix + 1 });
    }
    for (let j = 0; j < bMid.length; j++) {
      ops.push({ op: '+', text: bMid[j], oldLine: prefix + aMid.length + 1, newLine: prefix + j + 1 });
    }
  }

  for (let k = 0; k < suffix; k++) {
    ops.push({
      op: ' ',
      text: a[a.length - suffix + k],
      oldLine: a.length - suffix + k + 1,
      newLine: b.length - suffix + k + 1,
    });
  }

  // Group changed indices into hunks with context
  const changed = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].op !== ' ') changed.push(i);
  }
  if (changed.length === 0) return '';

  const hunks = [];
  let start = Math.max(0, changed[0] - contextLines);
  let end = Math.min(ops.length - 1, changed[0] + contextLines);
  for (let k = 1; k < changed.length; k++) {
    const c = changed[k];
    if (c - contextLines <= end + 1) {
      end = Math.min(ops.length - 1, c + contextLines);
    } else {
      hunks.push([start, end]);
      start = Math.max(0, c - contextLines);
      end = Math.min(ops.length - 1, c + contextLines);
    }
  }
  hunks.push([start, end]);

  const lines = [`--- a/${filename}`, `+++ b/${filename}`];
  for (const [hs, he] of hunks) {
    const slice = ops.slice(hs, he + 1);
    const oldStart = slice[0].oldLine;
    const newStart = slice[0].newLine;
    const oldLen = slice.filter((x) => x.op !== '+').length;
    const newLen = slice.filter((x) => x.op !== '-').length;
    lines.push(`@@ -${oldStart},${oldLen} +${newStart},${newLen} @@`);
    for (const item of slice) {
      lines.push(`${item.op}${item.text}`);
    }
  }
  return lines.join('\n') + '\n';
}
