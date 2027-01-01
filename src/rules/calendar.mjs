/**
 * Calendar & Date integrity rules (CAL001–CAL010).
 */

import {
  diffDays,
  explainInvalidDate,
  formatIsoDate,
  isValidDate,
  MONTHS,
  parseMonthName,
  parseWeekdayName,
  toEpochDay,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  weekdayIndex,
} from '../core/calendar.mjs';

const MONTH_PATTERN =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
const WEEKDAY_PATTERN =
  '(?:Mon(?:day)?|Tue(?:s(?:day)?)?|Wed(?:nesday)?|Thu(?:r(?:s(?:day)?)?)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)\\.?';

/**
 * Formats a replacement weekday matching the capitalization & short/long style of `raw`.
 * @param {string} raw
 * @param {number} actualIdx
 */
function matchWeekdayStyle(raw, actualIdx) {
  const clean = raw.replace(/\.$/, '');
  const hasDot = raw.endsWith('.');
  const isShort = clean.length <= 4;
  const target = isShort ? WEEKDAYS_SHORT[actualIdx] : WEEKDAYS[actualIdx];
  let out = target;
  if (clean === clean.toUpperCase()) out = target.toUpperCase();
  else if (clean === clean.toLowerCase()) out = target.toLowerCase();
  return hasDot ? `${out}.` : out;
}

/**
 * Collects explicit valid dates with spans for range and past-date checks.
 * @param {string} masked
 */
function extractExplicitDates(masked) {
  /** @type {Array<{ start: number, end: number, year: number, month: number, day: number }>} */
  const dates = [];
  let m;

  // ISO YYYY-MM-DD
  const isoRe = /(?<![A-Za-z0-9\-])(\d{4})-(\d{2})-(\d{2})(?![A-Za-z0-9\-])/g;
  while ((m = isoRe.exec(masked)) !== null) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (isValidDate(year, month, day)) {
      dates.push({ start: m.index, end: m.index + m[0].length, year, month, day });
    }
  }

  // Month DD, YYYY
  const mdyRe = new RegExp(`\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi');
  while ((m = mdyRe.exec(masked)) !== null) {
    const month = parseMonthName(m[1]);
    const day = Number(m[2]);
    const year = Number(m[3]);
    if (month && isValidDate(year, month, day)) {
      dates.push({ start: m.index, end: m.index + m[0].length, year, month, day });
    }
  }

  // DD Month YYYY
  const dmyRe = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN}),?\\s+(\\d{4})\\b`, 'gi');
  while ((m = dmyRe.exec(masked)) !== null) {
    const day = Number(m[1]);
    const month = parseMonthName(m[2]);
    const year = Number(m[3]);
    if (month && isValidDate(year, month, day)) {
      dates.push({ start: m.index, end: m.index + m[0].length, year, month, day });
    }
  }

  dates.sort((a, b) => a.start - b.start);
  return dates;
}

/** @param {any} input */
export function runCalendarRules({ masked, lineIndex, ctx, emit }) {
  let m;

  // --- CAL001: Impossible ISO dates YYYY-MM-DD ---
  const isoRe = /(?<![A-Za-z0-9\-])(\d{4})-(\d{2})-(\d{2})(?![A-Za-z0-9\-])/g;
  while ((m = isoRe.exec(masked)) !== null) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (year < 1800 || year > 2200) continue;
    if (!isValidDate(year, month, day)) {
      emit({
        ruleId: 'CAL001',
        category: 'calendar',
        severity: 'error',
        start: m.index,
        end: m.index + m[0].length,
        message: `Impossible calendar date "${m[0]}".`,
        explanation: explainInvalidDate(year, month, day),
        suggestion: 'Verify the month, day, and leap-year status.',
        autoFixable: false,
      });
    }
  }

  // --- CAL001: Impossible Month DD[, YYYY] ---
  const mdyNamedRe = new RegExp(`\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, 'gi');
  while ((m = mdyNamedRe.exec(masked)) !== null) {
    const month = parseMonthName(m[1]);
    const day = Number(m[2]);
    const year = m[3] ? Number(m[3]) : null;
    if (!month) continue;
    const effectiveYear = year ?? 2027; // If year omitted, Feb 29 is checked below carefully
    if (month === 2 && day === 29 && year === null) continue; // Feb 29 without year could be a leap year
    if (day === 0 || !isValidDate(effectiveYear, month, day)) {
      emit({
        ruleId: 'CAL001',
        category: 'calendar',
        severity: 'error',
        start: m.index,
        end: m.index + m[0].length,
        message: `Impossible calendar date "${m[0]}".`,
        explanation: year ? explainInvalidDate(year, month, day) : `${MONTHS[month - 1]} never has day ${day}.`,
        suggestion: 'Correct the day or month to a valid Gregorian date.',
        autoFixable: false,
      });
    }
  }

  // --- CAL001: Impossible DD Month [YYYY] ---
  const dmyNamedRe = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})(?:,?\\s+(\\d{4}))?\\b`, 'gi');
  while ((m = dmyNamedRe.exec(masked)) !== null) {
    const day = Number(m[1]);
    const month = parseMonthName(m[2]);
    const year = m[3] ? Number(m[3]) : null;
    if (!month) continue;
    // Skip prose like "1 May be" — require "May" not followed by lowercase verb words when ambiguous
    if (m[1].length <= 2 && m[2].toLowerCase() === 'may' && !year && /^\s+(?:be|have|not|also|need|want|use|require|include)\b/i.test(masked.slice(m.index + m[0].length))) {
      continue;
    }
    const effectiveYear = year ?? 2027;
    if (month === 2 && day === 29 && year === null) continue;
    if (day === 0 || !isValidDate(effectiveYear, month, day)) {
      emit({
        ruleId: 'CAL001',
        category: 'calendar',
        severity: 'error',
        start: m.index,
        end: m.index + m[0].length,
        message: `Impossible calendar date "${m[0]}".`,
        explanation: year ? explainInvalidDate(year, month, day) : `${MONTHS[month - 1]} never has day ${day}.`,
        suggestion: 'Correct the day or month to a valid Gregorian date.',
        autoFixable: false,
      });
    }
  }

  // --- CAL002: Weekday-vs-date mismatch (only when explicit 4-digit year is present) ---
  const wdMdyRe = new RegExp(
    `\\b(${WEEKDAY_PATTERN}),?\\s+(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,
    'gi'
  );
  while ((m = wdMdyRe.exec(masked)) !== null) {
    const stated = parseWeekdayName(m[1]);
    const month = parseMonthName(m[2]);
    const day = Number(m[3]);
    const year = Number(m[4]);
    if (stated === null || month === null || !isValidDate(year, month, day)) continue;
    const actual = weekdayIndex(year, month, day);
    if (stated !== actual) {
      const replacement = matchWeekdayStyle(m[1], actual);
      emit({
        ruleId: 'CAL002',
        category: 'calendar',
        severity: 'error',
        start: m.index,
        end: m.index + m[1].length,
        message: `Weekday mismatch: ${formatIsoDate(year, month, day)} is a ${WEEKDAYS[actual]}, not ${WEEKDAYS[stated]}.`,
        explanation: `Stated "${m[0]}", which disagrees with the Gregorian calendar.`,
        suggestion: `Change "${m[1]}" to "${replacement}" (or verify the date/year).`,
        replacement,
        autoFixable: true,
        meta: { date: formatIsoDate(year, month, day), stated: WEEKDAYS[stated], actual: WEEKDAYS[actual] },
      });
    }
  }

  const wdDmyRe = new RegExp(
    `\\b(${WEEKDAY_PATTERN}),?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN}),?\\s+(\\d{4})\\b`,
    'gi'
  );
  while ((m = wdDmyRe.exec(masked)) !== null) {
    const stated = parseWeekdayName(m[1]);
    const day = Number(m[2]);
    const month = parseMonthName(m[3]);
    const year = Number(m[4]);
    if (stated === null || month === null || !isValidDate(year, month, day)) continue;
    const actual = weekdayIndex(year, month, day);
    if (stated !== actual) {
      const replacement = matchWeekdayStyle(m[1], actual);
      emit({
        ruleId: 'CAL002',
        category: 'calendar',
        severity: 'error',
        start: m.index,
        end: m.index + m[1].length,
        message: `Weekday mismatch: ${formatIsoDate(year, month, day)} is a ${WEEKDAYS[actual]}, not ${WEEKDAYS[stated]}.`,
        explanation: `Stated "${m[0]}", which disagrees with the Gregorian calendar.`,
        suggestion: `Change "${m[1]}" to "${replacement}" (or verify the date/year).`,
        replacement,
        autoFixable: true,
        meta: { date: formatIsoDate(year, month, day), stated: WEEKDAYS[stated], actual: WEEKDAYS[actual] },
      });
    }
  }

  const wdIsoRe = new RegExp(`\\b(${WEEKDAY_PATTERN}),?\\s+(\\d{4})-(\\d{2})-(\\d{2})\\b`, 'gi');
  while ((m = wdIsoRe.exec(masked)) !== null) {
    const stated = parseWeekdayName(m[1]);
    const year = Number(m[2]);
    const month = Number(m[3]);
    const day = Number(m[4]);
    if (stated === null || !isValidDate(year, month, day)) continue;
    const actual = weekdayIndex(year, month, day);
    if (stated !== actual) {
      const replacement = matchWeekdayStyle(m[1], actual);
      emit({
        ruleId: 'CAL002',
        category: 'calendar',
        severity: 'error',
        start: m.index,
        end: m.index + m[1].length,
        message: `Weekday mismatch: ${formatIsoDate(year, month, day)} is a ${WEEKDAYS[actual]}, not ${WEEKDAYS[stated]}.`,
        explanation: `Stated "${m[0]}", which disagrees with the Gregorian calendar.`,
        suggestion: `Change "${m[1]}" to "${replacement}" (or verify the date).`,
        replacement,
        autoFixable: true,
        meta: { date: formatIsoDate(year, month, day), stated: WEEKDAYS[stated], actual: WEEKDAYS[actual] },
      });
    }
  }

  // --- CAL003: Mixed DMY/MDY numeric date locales in same document ---
  if (ctx.dateOrderConflict) {
    const firstDmy = ctx.dateOrderEvidence.find((e) => e.order === 'dmy');
    const firstMdy = ctx.dateOrderEvidence.find((e) => e.order === 'mdy');
    if (firstDmy && firstMdy) {
      const later = firstDmy.index > firstMdy.index ? firstDmy : firstMdy;
      const earlier = later === firstDmy ? firstMdy : firstDmy;
      emit({
        ruleId: 'CAL003',
        category: 'calendar',
        severity: 'error',
        start: later.index,
        end: later.index + later.raw.length,
        message: `Mixed date locales in document: "${earlier.raw}" (${earlier.order.toUpperCase()}) vs "${later.raw}" (${later.order.toUpperCase()}).`,
        explanation: 'Two contradictory numeric date formats appear in the same document, making ambiguous dates unsafe to interpret.',
        suggestion: 'Standardize all numeric dates to ISO 8601 (YYYY-MM-DD) or spell out the month name.',
        autoFixable: false,
      });
    }
  }

  // --- CAL001 (numeric 4-digit) & CAL004 (locale-ambiguous numeric date) ---
  const numDate4Re = /(?<![A-Za-z0-9/.\-])(\d{1,2})([/.\-])(\d{1,2})\2(\d{4})(?![A-Za-z0-9/]|[.\-]\d)/g;
  while ((m = numDate4Re.exec(masked)) !== null) {
    const a = Number(m[1]);
    const sep = m[2];
    const b = Number(m[3]);
    const y = Number(m[4]);
    if (y < 1800 || y > 2200) continue;

    // Avoid dotted version-like strings like 1.2.2027? Wait: DD.MM.YYYY is real in Europe; check bounds
    const validDmy = isValidDate(y, b, a);
    const validMdy = isValidDate(y, a, b);

    if (!validDmy && !validMdy) {
      emit({
        ruleId: 'CAL001',
        category: 'calendar',
        severity: 'error',
        start: m.index,
        end: m.index + m[0].length,
        message: `Impossible numeric date "${m[0]}" under both DD/MM/YYYY and MM/DD/YYYY.`,
        explanation: 'Neither interpretation forms a valid Gregorian calendar date.',
        suggestion: 'Verify day, month, and leap-year values and write as YYYY-MM-DD.',
        autoFixable: false,
      });
      continue;
    }

    if (validDmy && validMdy && a !== b) {
      const dmyIso = formatIsoDate(y, b, a);
      const mdyIso = formatIsoDate(y, a, b);
      const dmyLabel = `${a} ${MONTHS[b - 1]} ${y} (${dmyIso})`;
      const mdyLabel = `${MONTHS[a - 1]} ${b}, ${y} (${mdyIso})`;
      const forcedOrder = ctx.dateOrder === 'dmy' || ctx.dateOrder === 'mdy' ? ctx.dateOrder : null;
      const replacement = forcedOrder === 'dmy' ? dmyIso : forcedOrder === 'mdy' ? mdyIso : null;
      const inferredNote =
        ctx.inferredDateOrder === 'dmy'
          ? ` Other dates in this document suggest DD/MM (${dmyLabel}), but external readers may still misread it.`
          : ctx.inferredDateOrder === 'mdy'
          ? ` Other dates in this document suggest MM/DD (${mdyLabel}), but external readers may still misread it.`
          : '';
      // Avoid noisy EU dotted version numbers if both <= 12 only when clearly prefixed by v/version
      const before = masked.slice(Math.max(0, m.index - 10), m.index);
      if (sep === '.' && /\b(?:ver(?:sion)?|rel(?:ease)?|build)\s*$/i.test(before)) continue;

      emit({
        ruleId: 'CAL004',
        category: 'calendar',
        severity: 'warning',
        start: m.index,
        end: m.index + m[0].length,
        message: `Ambiguous numeric date "${m[0]}" — ${dmyLabel} (DD/MM) or ${mdyLabel} (MM/DD).`,
        explanation: `Both day and month are <= 12, causing a silent swap across US and UK/India/EU readers.${inferredNote}`,
        suggestion: forcedOrder
          ? `Normalize to ${replacement} using configured dateOrder="${forcedOrder}".`
          : `Use ISO 8601 (${dmyIso} or ${mdyIso}) or spell out the month name.`,
        candidates: [dmyLabel, mdyLabel],
        replacement,
        autoFixable: Boolean(forcedOrder),
      });
    }
  }

  // --- CAL005: Two-digit year ambiguity (e.g., 03/04/05, 05/06/27) ---
  const numDate2Re = /(?<![A-Za-z0-9/.\-])(\d{2})([/\-])(\d{2})\2(\d{2})(?![A-Za-z0-9/]|[.\-]\d)/g;
  while ((m = numDate2Re.exec(masked)) !== null) {
    const a = Number(m[1]);
    const b = Number(m[3]);
    const c = Number(m[4]);
    if (a > 31 && c > 31) continue;
    if (a === 0 || b === 0) continue;
    // Skip times/ratios like 12-34-56 or phone-like segments if preceded/followed by digits
    const valid = isValidDate(2000 + c, b, a) || isValidDate(2000 + c, a, b) || isValidDate(2000 + a, b, c);
    if (!valid) continue;
    emit({
      ruleId: 'CAL005',
      category: 'calendar',
      severity: 'warning',
      start: m.index,
      end: m.index + m[0].length,
      message: `Two-digit year date "${m[0]}" is ambiguous across orderings and centuries.`,
      explanation: 'A 2-digit year can be read as DD/MM/YY, MM/DD/YY, or YY/MM/DD (and 19xx vs 20xx).',
      suggestion: 'Expand to a 4-digit year in ISO 8601 format (YYYY-MM-DD).',
      autoFixable: false,
    });
  }

  // --- CAL006: Inverted date ranges ---
  const explicitDates = extractExplicitDates(masked);
  for (let i = 0; i < explicitDates.length - 1; i++) {
    const d1 = explicitDates[i];
    const d2 = explicitDates[i + 1];
    const between = masked.slice(d1.end, d2.start);
    if (/^\s*(?:to|through|until|[-–—])\s*$/i.test(between)) {
      if (toEpochDay(d2.year, d2.month, d2.day) < toEpochDay(d1.year, d1.month, d1.day)) {
        emit({
          ruleId: 'CAL006',
          category: 'calendar',
          severity: 'error',
          start: d1.start,
          end: d2.end,
          message: `Inverted date range: ${formatIsoDate(d2.year, d2.month, d2.day)} precedes ${formatIsoDate(d1.year, d1.month, d1.day)}.`,
          explanation: 'The end date comes before the start date.',
          suggestion: 'Swap the start and end dates or fix the typo in year/month/day.',
          autoFixable: false,
        });
      }
    }
  }

  // --- CAL007: Midnight / 12 AM / 12 PM ambiguity ---
  const midnightRe = /\b(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\s+)?midnight\b|\b12(?::00)?\s*(?:a\.?m\.?|p\.?m\.?)\b/gi;
  while ((m = midnightRe.exec(masked)) !== null) {
    const token = m[0];
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 30);
    // Already clarified with 00:00 / 23:59 / noon / start of / end of? Skip!
    if (/^\s*\((?:00:00|23:59|24:00|12:00|noon|start|end)/i.test(after)) continue;
    const isMidnight = /midnight/i.test(token);
    emit({
      ruleId: 'CAL007',
      category: 'calendar',
      severity: 'warning',
      start: m.index,
      end: m.index + token.length,
      message: isMidnight
        ? `"${token}" is ambiguous — start of day (00:00) or end of day (23:59 / 24:00)?`
        : `"${token}" is frequently confused between noon (12:00) and midnight (00:00).`,
      explanation: isMidnight
        ? 'Readers routinely split 50/50 between 00:00 at the start of the day and 23:59 at the end — a 24-hour gap.'
        : '12 AM is 00:00 (midnight) and 12 PM is 12:00 (noon), which is non-intuitive in many locales.',
      suggestion: isMidnight
        ? 'Write "23:59" (end of day) or "00:00" (start of day) with an explicit date and timezone.'
        : 'Prefer "12:00 noon" or "00:00 (midnight)" / 24-hour notation.',
      autoFixable: false,
    });
  }

  // --- CAL008: Unanchored relative dates (strict profile) ---
  const relRe = /\b(?:this|next|last)\s+(?:Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?|week|month|quarter|year)\b|\b(?:tomorrow|yesterday|today)\b/gi;
  while ((m = relRe.exec(masked)) !== null) {
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 24);
    if (/^\s*\(?\d{4}-\d{2}-\d{2}/.test(after)) continue;
    emit({
      ruleId: 'CAL008',
      category: 'calendar',
      severity: 'info',
      start: m.index,
      end: m.index + m[0].length,
      message: `Relative date "${m[0]}" shifts once the message is forwarded or read later.`,
      explanation: '"This" vs "next" weekday also varies by speaker and locale.',
      suggestion: 'Add an absolute date in ISO 8601 format (YYYY-MM-DD).',
      autoFixable: false,
    });
  }

  // --- CAL009: Ambiguous fiscal year / quarter ---
  const fyRe = /\b(Q[1-4]\s*(?:FY\s*'?\d{2,4})?|FY\s*'?\d{2,4}(?:\s*[-–/]\s*\d{2,4})?)\b/gi;
  while ((m = fyRe.exec(masked)) !== null) {
    const raw = m[0].trimEnd();
    // Skip explicit range like FY 2026-27 (Wait: FY 2026-27 still varies Apr-Mar vs Jul-Jun, unless clarified nearby!)
    const window = masked.slice(Math.max(0, m.index - 20), Math.min(masked.length, m.index + raw.length + 55));
    if (/(?:Apr(?:il)?\s*[–-]\s*Mar|Oct(?:ober)?\s*[–-]\s*Sep|Jul(?:y)?\s*[–-]\s*Jun|Jan(?:uary)?\s*[–-]\s*Dec|calendar\s+(?:year|Q[1-4])|India\s+FY|US\s+federal\s+FY)/i.test(window)) {
      continue;
    }
    emit({
      ruleId: 'CAL009',
      category: 'calendar',
      severity: 'warning',
      start: m.index,
      end: m.index + raw.length,
      message: `"${raw}" does not specify which fiscal calendar is used.`,
      explanation: 'India/UK/Japan fiscal years run Apr–Mar; US Federal runs Oct–Sep; Australia runs Jul–Jun; calendar quarters start Jan.',
      suggestion: 'Append the explicit month span, e.g. "(Apr 2026–Mar 2027, India FY)" or "(Jul–Sep 2026)".',
      autoFixable: false,
    });
  }

  // --- CAL010: Past-date warning (opt-in --check-past) ---
  if (ctx.checkPast) {
    for (const d of explicitDates) {
      const delta = diffDays(d, ctx.refDate);
      if (delta < 0) {
        emit({
          ruleId: 'CAL010',
          category: 'calendar',
          severity: 'info',
          start: d.start,
          end: d.end,
          message: `Date ${formatIsoDate(d.year, d.month, d.day)} is ${Math.abs(delta)} day${Math.abs(delta) === 1 ? '' : 's'} before reference date ${formatIsoDate(ctx.refDate.year, ctx.refDate.month, ctx.refDate.day)}.`,
          explanation: 'If this is an upcoming schedule or deadline, the date may be stale or copied from an earlier year.',
          suggestion: 'Confirm whether this past date is intentional.',
          autoFixable: false,
        });
      }
    }
  }
}
