/**
 * Commitment, boundary, frequency, and deadline clarity rules (COM001–COM004).
 */

/** @param {any} input */
export function runCommitmentRules({ masked, emit }) {
  let m;

  // --- COM001: Inclusive vs exclusive deadline boundary ---
  const boundRe =
    /\b(before|until|by)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*)\b/gi;
  while ((m = boundRe.exec(masked)) !== null) {
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 34);
    // Already specifies time or inclusive/exclusive
    if (/^\s*(?:at\s+\d|\d{1,2}:\d{2}|\(?(?:inclusive|exclusive|end\s+of|23:59|00:00|11:59|noon|midnight))/i.test(after)) {
      continue;
    }
    const prep = m[1].toLowerCase();
    emit({
      ruleId: 'COM001',
      category: 'commitments',
      severity: 'warning',
      start: m.index,
      end: m.index + m[0].length,
      message: `Boundary ambiguity in "${m[0]}" — inclusive or exclusive of that date?`,
      explanation: prep === 'before'
        ? `"${m[0]}" may mean 00:00 on that date (excluding it) or 23:59 on the previous day.`
        : `"${m[0]}" does not state whether the entire date is included or at what hour/timezone access closes.`,
      suggestion: 'Write "through YYYY-MM-DD 23:59 <TZ> (inclusive)" or "before YYYY-MM-DD 00:00 <TZ> (exclusive)".',
      autoFixable: false,
    });
  }

  // --- COM002: Business days vs calendar days ---
  const daysRe = /\b(?:within|in|net)\s+(\d+(?:\s*[-–—to]+\s*\d+)?)\s+days\b/gi;
  while ((m = daysRe.exec(masked)) !== null) {
    const window = masked.slice(m.index, Math.min(masked.length, m.index + m[0].length + 28));
    if (/\b(?:business|working|calendar|trading|banking)\s+days\b/i.test(window)) continue;
    emit({
      ruleId: 'COM002',
      category: 'commitments',
      severity: 'warning',
      start: m.index,
      end: m.index + m[0].length,
      message: `"${m[0]}" does not specify business days vs calendar days.`,
      explanation: '5 business days spans 7+ calendar days (and longer across public holidays).',
      suggestion: `Write "within ${m[1]} business days" or "within ${m[1]} calendar days".`,
      autoFixable: false,
    });
  }

  // --- COM003: Ambiguous frequency terms ---
  const freqRe = /\b(bi-?weekly|bi-?monthly|bi-?annual(?:ly)?)\b/gi;
  while ((m = freqRe.exec(masked)) !== null) {
    const word = m[1].toLowerCase().replace(/-/g, '');
    const meaning =
      word === 'biweekly' ? '"twice a week" OR "every two weeks"' :
      word === 'bimonthly' ? '"twice a month" OR "every two months"' :
      '"twice a year" OR "every two years"';
    emit({
      ruleId: 'COM003',
      category: 'commitments',
      severity: 'warning',
      start: m.index,
      end: m.index + m[0].length,
      message: `Ambiguous frequency "${m[1]}" — can mean ${meaning}.`,
      explanation: 'Standard dictionaries recognize both meanings, leading to 4× cadence mismatches in payroll, billing, and schedules.',
      suggestion:
        word === 'biweekly' ? 'Use "every two weeks (fortnightly)" or "twice per week".' :
        word === 'bimonthly' ? 'Use "every two months" or "twice per month (semi-monthly)".' :
        'Use "every two years (biennially)" or "twice per year (semi-annually)".',
      autoFixable: false,
    });
  }

  // --- COM004: Vague deadlines (strict profile) ---
  const vagueRe = /\b(EOD|COB|ASAP|end of day|close of business|by end of week|EOW)\b/g;
  while ((m = vagueRe.exec(masked)) !== null) {
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 20);
    if (/^\s*\(?[A-Z]{2,5}|^\s*\(?\d{1,2}:\d{2}/.test(after)) continue;
    emit({
      ruleId: 'COM004',
      category: 'commitments',
      severity: 'info',
      start: m.index,
      end: m.index + m[0].length,
      message: `Vague deadline "${m[1]}" lacks a cutoff time and timezone.`,
      explanation: 'Across US, European, and Indian teams, "EOD" spans an 18-hour window.',
      suggestion: 'Replace with an explicit date, 24-hour time, and timezone offset.',
      autoFixable: false,
    });
  }
}
