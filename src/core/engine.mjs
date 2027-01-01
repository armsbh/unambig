/**
 * Core orchestration engine connecting masking -> context inference ->
 * all prose rule packs -> suppression -> deduplication -> scoring -> fixer.
 */

import { LineIndex } from './span.mjs';
import { maskText } from './mask.mjs';
import { inferContext } from './context.mjs';
import { deduplicateDiagnostics, makeDiagnostic, summarizeDiagnostics } from './diagnostics.mjs';
import { isRuleEnabled } from './rules.mjs';
import { applyFixes, createUnifiedDiff } from './fixer.mjs';
import { runCalendarRules } from '../rules/calendar.mjs';
import { runTimezoneRules } from '../rules/timezone.mjs';
import { runNumericRules } from '../rules/numeric.mjs';
import { runCurrencyRules } from '../rules/currency.mjs';
import { runUnitRules } from '../rules/units.mjs';
import { runCommitmentRules } from '../rules/commitments.mjs';

const RULE_PACKS = [
  runCalendarRules,
  runTimezoneRules,
  runNumericRules,
  runCurrencyRules,
  runUnitRules,
  runCommitmentRules,
];

/**
 * Lints text or Markdown for silent date, weekday, DST, timezone-math,
 * numeric, Indian-scale, currency, unit, and commitment ambiguities.
 *
 * @param {string} text
 * @param {{
 *   filename?: string,
 *   markdown?: boolean,
 *   profile?: 'relaxed' | 'balanced' | 'strict' | 'india-global',
 *   refDate?: string | Date,
 *   dateOrder?: 'auto' | 'dmy' | 'mdy' | 'ymd',
 *   numberFormat?: 'auto' | 'us' | 'eu' | 'in',
 *   defaultCurrency?: string,
 *   audiences?: string[],
 *   checkPast?: boolean,
 *   ignoreRules?: string[],
 *   onlyRules?: string[] | null,
 * }} [options]
 */
export function lintText(text, options = {}) {
  const input = typeof text === 'string' ? text : String(text ?? '');
  const filename = options.filename ?? '<input>';
  const profile = options.profile ?? 'balanced';
  const isMarkdown = options.markdown ?? (/\.(?:md|mdx|markdown)$/i.test(filename) || filename === '<input>' || /[`#]/.test(input));

  const lineIndex = new LineIndex(input);
  const { masked, suppressions } = maskText(input, { markdown: isMarkdown });
  const ctx = inferContext(masked, options);

  const ignoreSet = new Set((options.ignoreRules ?? []).map((r) => r.toUpperCase()));
  const onlySet = options.onlyRules && options.onlyRules.length > 0
    ? new Set(options.onlyRules.map((r) => r.toUpperCase()))
    : null;

  /** @type {Array<any>} */
  const rawFindings = [];
  const ruleInput = {
    text: input,
    masked,
    lineIndex,
    ctx,
    options: { ...options, profile },
    emit(finding) {
      rawFindings.push(finding);
    },
  };

  for (const pack of RULE_PACKS) {
    pack(ruleInput);
  }

  const normalized = [];
  for (const f of rawFindings) {
    if (!isRuleEnabled(f.ruleId, profile, ignoreSet, onlySet)) continue;
    // Also honor opt-in checkPast flag for CAL010
    if (f.ruleId === 'CAL010' && !ctx.checkPast && !(onlySet && onlySet.has('CAL010'))) continue;
    // Clamp offsets strictly inside [0, input.length]
    const start = Math.max(0, Math.min(f.start, input.length));
    const end = Math.max(start, Math.min(f.end, input.length));
    const diag = makeDiagnostic({ ...f, start, end, raw: input.slice(start, end) }, lineIndex);
    if (suppressions.isSuppressed(diag.line, diag.ruleId)) continue;
    normalized.push(diag);
  }

  const diagnostics = deduplicateDiagnostics(normalized);
  const summary = summarizeDiagnostics(diagnostics);

  return {
    filename,
    profile,
    score: summary.score,
    grade: summary.grade,
    counts: summary.counts,
    byCategory: summary.byCategory,
    byRule: summary.byRule,
    context: {
      refDate: `${String(ctx.refDate.year).padStart(4, '0')}-${String(ctx.refDate.month).padStart(2, '0')}-${String(ctx.refDate.day).padStart(2, '0')}`,
      inferredDateOrder: ctx.inferredDateOrder,
      dateOrderConflict: ctx.dateOrderConflict,
      inferredNumberStyle: ctx.inferredNumberStyle,
      numberStyleConflict: ctx.numberStyleConflict,
      explicitCurrencies: [...ctx.explicitCurrencies],
      regionHints: [...ctx.regionHints],
      isMultiRegion: ctx.isMultiRegion,
      audiences: ctx.audiences,
    },
    diagnostics,
  };
}

/**
 * Lints and applies only provably deterministic fixes.
 * @param {string} text
 * @param {Parameters<typeof lintText>[1]} [options]
 */
export function fixText(text, options = {}) {
  const result = lintText(text, options);
  const { fixed, applied, skipped } = applyFixes(text, result.diagnostics);
  const diff = createUnifiedDiff(text, fixed, result.filename);
  const after = fixed === text ? result : lintText(fixed, options);
  return {
    filename: result.filename,
    original: text,
    fixed,
    changed: fixed !== text,
    appliedCount: applied.length,
    skippedCount: skipped,
    applied,
    diff,
    before: result,
    after,
  };
}
