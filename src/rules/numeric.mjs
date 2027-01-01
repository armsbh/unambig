/**
 * Numeric formatting, Indian/International scale math, and percentage-point rules (NUM001–NUM006).
 */

import {
  classifyFormattedNumber,
  describeScale,
  formatIntl,
  parseNumberWithScale,
} from '../core/numbers.mjs';

const SCALE_PATTERN =
  'lakhs?|lacs?|crores?|arab|thousands?|millions?|billions?|trillions?|mn|bn|tn|Cr|K|M|B|T';

/** @param {any} input */
export function runNumericRules({ masked, ctx, emit }) {
  let m;

  // --- NUM001: Mixed US/EU decimal & thousands separators in same document ---
  if (ctx.numberStyleConflict) {
    const firstUs = ctx.numberStyleEvidence.find((e) => e.style === 'us');
    const firstEu = ctx.numberStyleEvidence.find((e) => e.style === 'eu');
    if (firstUs && firstEu) {
      const later = firstUs.index > firstEu.index ? firstUs : firstEu;
      const earlier = later === firstUs ? firstEu : firstUs;
      emit({
        ruleId: 'NUM001',
        category: 'numeric',
        severity: 'error',
        start: later.index,
        end: later.index + later.raw.length,
        message: `Mixed number formatting in document: "${earlier.raw}" (${earlier.style.toUpperCase()}) vs "${later.raw}" (${later.style.toUpperCase()}).`,
        explanation: 'Using both comma-decimal and dot-decimal conventions in the same document risks 1,000× misinterpretation.',
        suggestion: 'Standardize all numbers to one convention (e.g., dot for decimals and comma for thousands).',
        autoFixable: false,
      });
    }
  }

  // --- NUM002 (strict): Ambiguous single separator (1,234 or 1.234) ---
  // --- NUM003: Malformed digit grouping (1,23,4567) ---
  const numTokenRe = /(?<![A-Za-z0-9.,/])(\d[\d.,]*\d)(?![A-Za-z0-9/]|[.,]\d)/g;
  while ((m = numTokenRe.exec(masked)) !== null) {
    const raw = m[1];
    // Skip dates already handled (e.g. 03.04.2027 has 4-digit last segment)
    if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(raw)) continue;
    // Skip trailing period at end of sentence already excluded by regex boundary
    const cls = classifyFormattedNumber(raw);
    if (cls.kind === 'malformed') {
      // Skip numbers that look like dotted section IDs (e.g., 1.2.3.4) or software versions
      if (/^\d+\.\d+\.\d+/.test(raw) && !raw.includes(',')) continue;
      emit({
        ruleId: 'NUM003',
        category: 'numeric',
        severity: 'error',
        start: m.index,
        end: m.index + raw.length,
        message: `Malformed digit grouping "${raw}".`,
        explanation: 'Matches neither international 3-3-3 grouping nor Indian 2-2-3 grouping — possible missing or extra digit.',
        suggestion: 'Verify the exact numeric value and re-group consistently.',
        autoFixable: false,
      });
    } else if (
      (cls.kind === 'ambiguous-comma' || cls.kind === 'ambiguous-dot') &&
      ctx.inferredNumberStyle === 'unknown' &&
      !ctx.numberStyleConflict
    ) {
      // Skip bare decimals like "1.234" preceded by known scientific constants? Keep for strict profile only.
      const isDot = cls.kind === 'ambiguous-dot';
      emit({
        ruleId: 'NUM002',
        category: 'numeric',
        severity: 'warning',
        start: m.index,
        end: m.index + raw.length,
        message: `Ambiguous separator in "${raw}" (${isDot ? '1.234 vs 1,234' : '1,234 vs 1.234'}).`,
        explanation: isDot
          ? 'In EU/Latin America, "." is a thousands separator (1,234); in US/UK/India it is a decimal point.'
          : 'In EU/Latin America, "," is a decimal mark (1.234); in US/UK/India it is a thousands separator.',
        suggestion: 'Establish a document-wide number style or remove unnecessary thousands separators.',
        autoFixable: false,
      });
    }
  }

  // --- NUM004: Scale conversion math error ---
  // Matches either:
  //   (a) parenthetical identity: "[cur1] NUM1 SCALE1 ([≈~=about around or] [cur2] NUM2 [SCALE2])"
  //   (b) inline equation:        "[cur1] NUM1 SCALE1 (=|≈) [cur2] NUM2 [SCALE2]"
  // Requiring ")" on form (a) prevents mis-pairing "$5 crore (1.5 crore = 1.5 million)".
  const eqPatterns = [
    new RegExp(
      `([₹$€£¥]|INR|USD|EUR|GBP)?\\s*(\\d[\\d.,]*)\\s*(${SCALE_PATTERN})\\b\\s*\\(\\s*(?:≈|~|=|about|around|or|i\\.e\\.,?)?\\s*([₹$€£¥]|INR|USD|EUR|GBP)?\\s*(\\d[\\d.,]*)\\s*(${SCALE_PATTERN})?\\s*\\)`,
      'gi'
    ),
    new RegExp(
      `([₹$€£¥]|INR|USD|EUR|GBP)?\\s*(\\d[\\d.,]*)\\s*(${SCALE_PATTERN})\\b\\s*(?:=|≈)\\s*([₹$€£¥]|INR|USD|EUR|GBP)?\\s*(\\d[\\d.,]*)\\s*(${SCALE_PATTERN})?\\b`,
      'gi'
    ),
  ];
  for (const eqRe of eqPatterns) {
  while ((m = eqRe.exec(masked)) !== null) {
    const cur1 = (m[1] ?? '').trim().toUpperCase();
    const rawNum1 = m[2];
    const scale1 = m[3];
    const cur2 = (m[4] ?? '').trim().toUpperCase();
    const rawNum2 = m[5];
    const scale2 = m[6];

    // If currencies are present and DIFFER (e.g. "$1M (₹8.4 Cr)"), skip — that's FX, not scale identity!
    if (cur1 && cur2 && cur1 !== cur2) {
      const normCur = (c) => (c === '₹' ? 'INR' : c === '$' ? 'USD' : c === '€' ? 'EUR' : c === '£' ? 'GBP' : c);
      if (normCur(cur1) !== normCur(cur2)) continue;
    }

    // Avoid false positives when single uppercase 'M'/'B'/'T'/'K' matches unrelated words (e.g. "100 m (328 ft)" — lowercase m!)
    if (/^[kmbt]$/.test(scale1) && scale1 === scale1.toLowerCase()) continue;
    if (scale2 && /^[kmbt]$/.test(scale2) && scale2 === scale2.toLowerCase()) continue;

    // Require scale2 OR a raw number >= 1000 so "10 lakh (2)" footnote index never fires!
    if (!scale2 && Number(rawNum2.replace(/,/g, '')) < 1000) continue;

    const p1 = parseNumberWithScale(rawNum1, scale1);
    const p2 = parseNumberWithScale(rawNum2, scale2);
    if (!p1 || !p2 || p1.value === 0) continue;

    const relErr = Math.abs(p1.value - p2.value) / Math.abs(p1.value);
    if (relErr > 0.02) {
      const expectedInTarget = p2.scale ? p1.value / p2.scale.value : p1.value;
      const expectedNumStr = p2.scale
        ? formatIntl(expectedInTarget, 4)
        : formatIntl(p1.value, 0);
      const num2Offset = m[0].lastIndexOf(rawNum2);
      const start2 = m.index + num2Offset;
      const end2 = start2 + rawNum2.length;
      const factor = p1.value / (p2.value || 1);
      const factorNote =
        Math.abs(factor - 10) < 0.05 ? ' (off by 10×)' :
        Math.abs(factor - 0.1) < 0.005 ? ' (off by 10×)' :
        Math.abs(factor - 100) < 0.5 ? ' (off by 100×)' :
        ` (off by ${(relErr * 100).toFixed(1)}%)`;

      emit({
        ruleId: 'NUM004',
        category: 'numeric',
        severity: 'error',
        start: start2,
        end: end2,
        message: `Scale math error: ${rawNum1} ${scale1} equals ${expectedNumStr}${p2.scale ? ' ' + scale2 : ''}, not ${rawNum2}${p2.scale ? ' ' + scale2 : ''}${factorNote}.`,
        explanation: `${rawNum1} ${scale1} = ${formatIntl(p1.value, 0)} (${describeScale(p1.value).intlShort}).`,
        suggestion: `Change "${rawNum2}" to "${expectedNumStr}".`,
        replacement: expectedNumStr,
        autoFixable: true,
        meta: { expected: expectedNumStr, actual: rawNum2 },
      });
    }
  }
  }

  // --- NUM005: Regional Indian scale unit without international equivalent ---
  const indRe = /\b(\d[\d.,]*)\s*(lakhs?|lacs?|crores?|arab)\b/gi;
  while ((m = indRe.exec(masked)) !== null) {
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 40);
    if (/^\s*\(/.test(after)) continue; // Already parenthetically explained
    const parsed = parseNumberWithScale(m[1], m[2]);
    if (!parsed) continue;
    const desc = describeScale(parsed.value);
    emit({
      ruleId: 'NUM005',
      category: 'numeric',
      severity: 'info',
      start: m.index,
      end: m.index + m[0].length,
      message: `Indian scale unit "${m[0]}" (= ${desc.intlShort} / ${desc.exactIntl}) lacks an international equivalent.`,
      explanation: 'Non-South-Asian readers frequently confuse lakh (10^5 = 100K) and crore (10^7 = 10M).',
      suggestion: `Add "(${desc.intlShort})" for international audiences.`,
      autoFixable: false,
    });
  }

  // --- NUM006: Percentage vs percentage-point confusion ---
  const pctRe =
    /\bfrom\s+(\d+(?:\.\d+)?)\s*%\s+to\s+(\d+(?:\.\d+)?)\s*%([^.\n]{0,40}?)\b(?:a|an|the)\s+(\d+(?:\.\d+)?)\s*%\s+(increase|decrease|rise|drop|jump|gain|decline|reduction|change)\b/gi;
  while ((m = pctRe.exec(masked)) !== null) {
    const v1 = Number(m[1]);
    const v2 = Number(m[2]);
    const claimed = Number(m[4]);
    const verb = m[5];
    const diffPp = Math.abs(v2 - v1);
    if (diffPp === 0 || v1 === 0) continue;
    // Skip if already says "percentage point"
    if (/percentage\s+point/i.test(m[0])) continue;
    const relPct = (diffPp / v1) * 100;
    if (Math.abs(claimed - diffPp) < 0.05 && Math.abs(relPct - claimed) > 1) {
      const claimRaw = `${m[4]}%`;
      const claimOffset = m[0].lastIndexOf(claimRaw);
      emit({
        ruleId: 'NUM006',
        category: 'numeric',
        severity: 'warning',
        start: m.index + claimOffset,
        end: m.index + claimOffset + claimRaw.length,
        message: `Percentage vs percentage points: ${v1}% to ${v2}% is a ${Number(diffPp.toFixed(2))} percentage-point (${Number(relPct.toFixed(1))}% relative) ${verb}, not a ${claimed}% ${verb}.`,
        explanation: 'Conflating percentage points (pp) with relative percentage change is a classic reporting ambiguity.',
        suggestion: `Write "${Number(diffPp.toFixed(2))} percentage points (${Number(relPct.toFixed(1))}% relative ${verb})".`,
        autoFixable: false,
      });
    }
  }
}
