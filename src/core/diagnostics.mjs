/**
 * Diagnostic model, severity ranking, overlap resolution, and clarity scoring.
 */

export const SEVERITY_RANK = {
  error: 4,
  warning: 3,
  info: 2,
};

export const SEVERITY_PENALTY = {
  error: 14,
  warning: 5,
  info: 1,
};

/**
 * Creates a normalized diagnostic object.
 * @param {{
 *   ruleId: string,
 *   category: string,
 *   severity: 'error' | 'warning' | 'info',
 *   start: number,
 *   end: number,
 *   raw: string,
 *   message: string,
 *   explanation?: string,
 *   suggestion?: string,
 *   candidates?: string[],
 *   replacement?: string | null,
 *   autoFixable?: boolean,
 *   meta?: Record<string, unknown>,
 * }} d
 * @param {import('./span.mjs').LineIndex} lineIndex
 */
export function makeDiagnostic(d, lineIndex) {
  const startPos = lineIndex.positionAt(d.start);
  const endPos = lineIndex.positionAt(d.end);
  return {
    ruleId: d.ruleId,
    category: d.category,
    severity: d.severity,
    start: d.start,
    end: d.end,
    line: startPos.line,
    column: startPos.column,
    endLine: endPos.line,
    endColumn: endPos.column,
    raw: d.raw,
    message: d.message,
    explanation: d.explanation ?? '',
    suggestion: d.suggestion ?? '',
    candidates: d.candidates ?? [],
    replacement: d.replacement ?? null,
    autoFixable: Boolean(d.autoFixable && typeof d.replacement === 'string' && d.replacement !== d.raw),
    meta: d.meta ?? {},
  };
}

/**
 * Deduplicates identical (ruleId, start, end) findings and resolves exact-same-span
 * conflicts by keeping the higher severity entry. Different rules on nearby or
 * partially overlapping spans are kept unless marked redundant by identical span+rule.
 *
 * @template {{ ruleId: string, severity: 'error' | 'warning' | 'info', start: number, end: number }} T
 * @param {T[]} list
 * @returns {T[]}
 */
export function deduplicateDiagnostics(list) {
  const seen = new Map();
  for (const d of list) {
    const key = `${d.ruleId}:${d.start}:${d.end}`;
    if (!seen.has(key)) {
      seen.set(key, d);
    }
  }
  const unique = [...seen.values()];
  unique.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    if (a.end !== b.end) return a.end - b.end;
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return a.ruleId.localeCompare(b.ruleId);
  });
  return unique;
}

/**
 * Computes a transparent 0-100 clarity score and summary breakdown.
 * @param {Array<{ ruleId: string, category: string, severity: 'error' | 'warning' | 'info', autoFixable: boolean }>} diagnostics
 */
export function summarizeDiagnostics(diagnostics) {
  const counts = { error: 0, warning: 0, info: 0, total: diagnostics.length, autoFixable: 0 };
  /** @type {Record<string, number>} */
  const byCategory = {};
  /** @type {Record<string, number>} */
  const byRule = {};

  let penalty = 0;
  for (const d of diagnostics) {
    counts[d.severity] += 1;
    if (d.autoFixable) counts.autoFixable += 1;
    byCategory[d.category] = (byCategory[d.category] ?? 0) + 1;
    byRule[d.ruleId] = (byRule[d.ruleId] ?? 0) + 1;
    penalty += SEVERITY_PENALTY[d.severity];
  }

  // Diminishing curve past severe penalty so score stays interpretable (0..100)
  const rawScore = Math.max(0, 100 - penalty);
  const grade =
    rawScore >= 95 ? 'A' :
    rawScore >= 85 ? 'B' :
    rawScore >= 70 ? 'C' :
    rawScore >= 50 ? 'D' : 'F';

  return { score: rawScore, grade, counts, byCategory, byRule };
}
