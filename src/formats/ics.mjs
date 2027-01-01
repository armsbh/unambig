/**
 * RFC 5545 iCalendar (.ics) ambiguity and consistency auditor (ICS001–ICS005 + TZ003/TZ004).
 * Zero dependencies: supports line unfolding, VTIMEZONE awareness, floating times,
 * invalid TZIDs, DST spring-forward gaps & fall-back folds, inverted/zero duration,
 * monthly RRULE day 29/30/31 warnings, and SUMMARY/DESCRIPTION vs DTSTART contradiction checks.
 */

import { formatIsoDate, isValidDate, parseMonthName, parseWeekdayName, WEEKDAYS } from '../core/calendar.mjs';
import { summarizeDiagnostics } from '../core/diagnostics.mjs';
import {
  formatInstantInZone,
  formatOffset,
  isValidIanaZone,
  parseClockTime,
  resolveLocalTime,
} from '../core/timezone.mjs';

/**
 * Unfolds RFC 5545 folded lines (CRLF/LF followed by single space or tab).
 * Keeps track of the original 1-indexed line number where each logical property starts.
 * @param {string} raw
 */
export function unfoldIcsLines(raw) {
  const physical = raw.replace(/^\uFEFF/, '').split(/\r?\n/);
  /** @type {Array<{ line: number, text: string }>} */
  const logical = [];
  for (let i = 0; i < physical.length; i++) {
    const ln = physical[i];
    if ((ln.startsWith(' ') || ln.startsWith('\t')) && logical.length > 0) {
      logical[logical.length - 1].text += ln.slice(1);
    } else if (ln.length > 0) {
      logical.push({ line: i + 1, text: ln });
    }
  }
  return logical;
}

/**
 * Unescapes RFC 5545 TEXT values.
 * @param {string} val
 */
function unescapeIcsText(val) {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

/**
 * Parses a single RFC 5545 property line into { name, params, value }.
 * @param {string} line
 */
function parseIcsProp(line) {
  const colonIdx = line.indexOf(':');
  if (colonIdx === -1) return null;
  const head = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);
  const parts = head.split(';');
  const name = parts[0].toUpperCase();
  /** @type {Record<string, string>} */
  const params = {};
  for (let i = 1; i < parts.length; i++) {
    const eq = parts[i].indexOf('=');
    if (eq === -1) continue;
    params[parts[i].slice(0, eq).toUpperCase()] = parts[i].slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name, params, value };
}

/**
 * Parses an iCalendar date or date-time value.
 * @param {string} value
 */
function parseIcsDateTime(value) {
  const v = value.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (dateOnly) {
    return {
      dateOnly: true,
      isUtc: false,
      year: Number(dateOnly[1]),
      month: Number(dateOnly[2]),
      day: Number(dateOnly[3]),
      hour: 0,
      minute: 0,
      second: 0,
    };
  }
  const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i.exec(v);
  if (!dt) return null;
  return {
    dateOnly: false,
    isUtc: Boolean(dt[7]),
    year: Number(dt[1]),
    month: Number(dt[2]),
    day: Number(dt[3]),
    hour: Number(dt[4]),
    minute: Number(dt[5]),
    second: Number(dt[6]),
  };
}

/**
 * Audits an iCalendar (.ics) string.
 * @param {string} icsContent
 * @param {{ filename?: string, audiences?: string[] }} [options]
 */
export function lintIcs(icsContent, options = {}) {
  const filename = options.filename ?? '<calendar.ics>';
  const audiences = options.audiences ?? ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'UTC'];
  const lines = unfoldIcsLines(icsContent);

  /** @type {Set<string>} */
  const vtimezones = new Set();
  /** @type {Array<Record<string, any>>} */
  const events = [];
  /** @type {Record<string, any> | null} */
  let curEvent = null;
  let inVtimezone = false;

  for (const entry of lines) {
    const prop = parseIcsProp(entry.text);
    if (!prop) continue;
    if (prop.name === 'BEGIN' && prop.value.toUpperCase() === 'VTIMEZONE') {
      inVtimezone = true;
      continue;
    }
    if (prop.name === 'END' && prop.value.toUpperCase() === 'VTIMEZONE') {
      inVtimezone = false;
      continue;
    }
    if (inVtimezone && prop.name === 'TZID') {
      vtimezones.add(prop.value.trim());
      continue;
    }
    if (prop.name === 'BEGIN' && prop.value.toUpperCase() === 'VEVENT') {
      curEvent = { startLine: entry.line, props: {} };
      continue;
    }
    if (prop.name === 'END' && prop.value.toUpperCase() === 'VEVENT') {
      if (curEvent) events.push(curEvent);
      curEvent = null;
      continue;
    }
    if (curEvent) {
      curEvent.props[prop.name] = { ...prop, line: entry.line, raw: entry.text };
    }
  }

  /** @type {Array<any>} */
  const diagnostics = [];
  /** @type {Array<any>} */
  const eventSummaries = [];

  /** @param {any} d */
  const emit = (d) => {
    const lineText = d.rawLine ?? '';
    const idx = d.raw && lineText ? lineText.indexOf(d.raw) : -1;
    const col = idx >= 0 ? idx + 1 : 1;
    diagnostics.push({
      ruleId: d.ruleId,
      category: d.category ?? 'ics',
      severity: d.severity,
      start: 0,
      end: 0,
      line: d.line ?? 1,
      column: col,
      endLine: d.line ?? 1,
      endColumn: col + (d.raw ?? '').length,
      raw: d.raw ?? '',
      message: d.message,
      explanation: d.explanation ?? '',
      suggestion: d.suggestion ?? '',
      candidates: d.candidates ?? [],
      replacement: null,
      autoFixable: false,
      meta: d.meta ?? {},
    });
  };

  for (const ev of events) {
    const summaryProp = ev.props.SUMMARY;
    const descProp = ev.props.DESCRIPTION;
    const startProp = ev.props.DTSTART;
    const endProp = ev.props.DTEND;
    const rruleProp = ev.props.RRULE;
    const title = summaryProp ? unescapeIcsText(summaryProp.value) : '(Untitled event)';
    const desc = descProp ? unescapeIcsText(descProp.value) : '';

    if (!startProp) continue;
    const startDt = parseIcsDateTime(startProp.value);
    if (!startDt || !isValidDate(startDt.year, startDt.month, startDt.day)) {
      emit({
        ruleId: 'CAL001',
        category: 'calendar',
        severity: 'error',
        line: startProp.line,
        raw: startProp.raw,
        message: `Invalid DTSTART date in "${title}": ${startProp.value}.`,
        suggestion: 'Fix DTSTART to a valid Gregorian calendar date.',
      });
      continue;
    }

    const tzid = startProp.params.TZID ?? null;
    /** @type {number | null} */
    let startUtcMs = null;
    let resolvedZone = 'UTC';

    if (startDt.dateOnly) {
      resolvedZone = 'DATE';
    } else if (startDt.isUtc) {
      startUtcMs = Date.UTC(startDt.year, startDt.month - 1, startDt.day, startDt.hour, startDt.minute, startDt.second);
      resolvedZone = 'UTC';
    } else if (tzid) {
      if (!isValidIanaZone(tzid)) {
        emit({
          ruleId: 'ICS002',
          severity: 'error',
          line: startProp.line,
          raw: startProp.raw,
          message: `Invalid or non-IANA TZID "${tzid}" on event "${title}".${vtimezones.has(tzid) ? ' (VTIMEZONE block exists, which clients interpret inconsistently.)' : ' (No matching VTIMEZONE defined either.)'}`,
          explanation: 'Standard IANA timezone names (e.g., America/New_York, Asia/Kolkata) work reliably across all calendar clients.',
          suggestion: `Replace TZID="${tzid}" with a valid IANA zone or convert DTSTART to UTC (ending in Z).`,
        });
      } else {
        resolvedZone = tzid;
        const res = resolveLocalTime(startDt.year, startDt.month, startDt.day, startDt.hour, startDt.minute, tzid);
        if (res.status === 'gap') {
          emit({
            ruleId: 'TZ003',
            category: 'timezone',
            severity: 'error',
            line: startProp.line,
            raw: startProp.raw,
            message: `Event "${title}" starts at a non-existent DST spring-forward time (${formatIsoDate(startDt.year, startDt.month, startDt.day)} ${String(startDt.hour).padStart(2, '0')}:${String(startDt.minute).padStart(2, '0')} in ${tzid}).`,
            explanation: `Clocks jump forward by ${res.gapMinutes} minutes; calendar clients shift this unpredictably.`,
            suggestion: 'Move DTSTART outside the DST transition gap.',
          });
        } else if (res.status === 'fold') {
          emit({
            ruleId: 'TZ004',
            category: 'timezone',
            severity: 'warning',
            line: startProp.line,
            raw: startProp.raw,
            message: `Event "${title}" starts inside an ambiguous DST fall-back hour (${formatIsoDate(startDt.year, startDt.month, startDt.day)} ${String(startDt.hour).padStart(2, '0')}:${String(startDt.minute).padStart(2, '0')} in ${tzid}).`,
            explanation: `Occurs twice: ${formatOffset(res.matches[0].offsetMinutes)} and ${formatOffset(res.matches[1].offsetMinutes)}.`,
            suggestion: 'Convert DTSTART to UTC ("Z") to remove ambiguity.',
          });
          startUtcMs = res.utcMs;
        } else {
          startUtcMs = res.utcMs;
        }
      }
    } else {
      // Floating timestamp (no Z, no TZID)
      emit({
        ruleId: 'ICS001',
        severity: 'warning',
        line: startProp.line,
        raw: startProp.raw,
        message: `Floating DTSTART in "${title}" has neither UTC "Z" nor TZID.`,
        explanation: 'Every attendee’s calendar renders floating times in their own local timezone — splitting global teams across different instants.',
        suggestion: 'Add ";TZID=America/New_York" (or your zone) or convert to UTC with a trailing "Z".',
      });
    }

    // End time / duration check (ICS004)
    if (endProp && startUtcMs !== null) {
      const endDt = parseIcsDateTime(endProp.value);
      if (endDt && isValidDate(endDt.year, endDt.month, endDt.day) && !endDt.dateOnly) {
        let endUtcMs = null;
        if (endDt.isUtc) {
          endUtcMs = Date.UTC(endDt.year, endDt.month - 1, endDt.day, endDt.hour, endDt.minute, endDt.second);
        } else if (endProp.params.TZID && isValidIanaZone(endProp.params.TZID)) {
          const endRes = resolveLocalTime(endDt.year, endDt.month, endDt.day, endDt.hour, endDt.minute, endProp.params.TZID);
          endUtcMs = endRes.utcMs;
        } else if (!endProp.params.TZID) {
          emit({
            ruleId: 'ICS001',
            severity: 'warning',
            line: endProp.line,
            raw: endProp.raw,
            message: `Floating DTEND in "${title}" has neither UTC "Z" nor TZID.`,
            suggestion: 'Add TZID or trailing "Z".',
          });
        }
        if (endUtcMs !== null && endUtcMs <= startUtcMs) {
          emit({
            ruleId: 'ICS004',
            severity: 'error',
            line: endProp.line,
            raw: endProp.raw,
            message: `Event "${title}" has ${endUtcMs === startUtcMs ? 'zero' : 'negative'} duration (DTEND <= DTSTART).`,
            explanation: 'Calendar clients may reject or hide events whose end time does not follow start time.',
            suggestion: 'Ensure DTEND is strictly after DTSTART.',
          });
        }
      }
    }

    // Monthly RRULE on day 29/30/31 (ICS005)
    if (rruleProp && /FREQ=MONTHLY/i.test(rruleProp.value) && !/BYMONTHDAY=-1/i.test(rruleProp.value)) {
      const byDayMatch = /BYMONTHDAY=([0-9,]+)/i.exec(rruleProp.value);
      const dayNum = byDayMatch ? Number(byDayMatch[1].split(',')[0]) : startDt.day;
      if (dayNum >= 29 && dayNum <= 31) {
        emit({
          ruleId: 'ICS005',
          severity: 'warning',
          line: rruleProp.line,
          raw: rruleProp.raw,
          message: `Monthly recurrence in "${title}" targets day ${dayNum}, which silently skips shorter months.`,
          explanation: `RFC 5545 omits months without day ${dayNum} (e.g., February${dayNum === 31 ? ', April, June, September, November' : ''}).`,
          suggestion: 'Use BYMONTHDAY=-1 to mean "last day of every month", or document skipped months.',
        });
      }
    }

    // Prose vs DTSTART contradiction check (ICS003)
    const prose = `${title}\n${desc}`;
    if (startUtcMs !== null && isValidIanaZone(resolvedZone)) {
      const local = formatInstantInZone(startUtcMs, resolvedZone);
      const actualWd = local.weekdayIndex;
      const actualMonth = local.parts.month;
      const actualDay = local.parts.day;

      // Weekday contradiction in SUMMARY/DESCRIPTION (e.g. "Tuesday Sync" on a Thursday event)
      const wdMention = /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)\b\.?/i.exec(title);
      if (wdMention) {
        const statedWd = parseWeekdayName(wdMention[1]);
        // Only flag if weekday doesn't match in EITHER event zone OR any audience zone (avoids false positive on India/US rollover titles!)
        const validWds = new Set([actualWd]);
        for (const z of audiences) {
          if (isValidIanaZone(z)) {
            validWds.add(formatInstantInZone(startUtcMs, z).weekdayIndex);
          }
        }
        if (statedWd !== null && !validWds.has(statedWd)) {
          emit({
            ruleId: 'ICS003',
            severity: 'error',
            line: summaryProp?.line ?? startProp.line,
            raw: title,
            rawLine: summaryProp?.raw ?? '',
            message: `Event summary says "${wdMention[1]}", but DTSTART is ${WEEKDAYS[actualWd]} (${local.date} ${local.time} ${local.label}).`,
            explanation: 'Happens frequently when rescheduling a calendar event without editing the title.',
            suggestion: `Update summary to "${WEEKDAYS[actualWd]}" or verify DTSTART.`,
          });
        }
      }

      // Explicit month+day in title contradicting DTSTART
      const dateMention = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})\b/i.exec(title);
      if (dateMention) {
        const mNum = parseMonthName(dateMention[1]);
        const dNum = Number(dateMention[2]);
        if (mNum && dNum >= 1 && dNum <= 31 && (mNum !== actualMonth || Math.abs(dNum - actualDay) > 1)) {
          emit({
            ruleId: 'ICS003',
            severity: 'error',
            line: summaryProp?.line ?? startProp.line,
            raw: title,
            message: `Event summary mentions "${dateMention[0]}", but DTSTART is ${local.date} (${local.weekday}).`,
            suggestion: 'Reconcile the event title with DTSTART before sending.',
          });
        }
      }

      // Explicit time+zone in summary/description contradicting DTSTART instant
      const timeZoneInProse = /\b(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?))\s*(EST|EDT|PST|PDT|CST|CDT|IST|BST|GMT|UTC|CET|CEST)\b/i.exec(prose);
      if (timeZoneInProse) {
        const parsedClock = parseClockTime(timeZoneInProse[1]);
        const abbrev = timeZoneInProse[2].toUpperCase();
        const zoneMap = {
          EST: 'America/New_York', EDT: 'America/New_York',
          PST: 'America/Los_Angeles', PDT: 'America/Los_Angeles',
          CST: 'America/Chicago', CDT: 'America/Chicago',
          IST: 'Asia/Kolkata',
          BST: 'Europe/London',
          GMT: 'UTC', UTC: 'UTC',
          CET: 'Europe/Berlin', CEST: 'Europe/Berlin',
        };
        const pZone = /** @type {Record<string, string>} */ (zoneMap)[abbrev];
        if (parsedClock && pZone) {
          const actualInP = formatInstantInZone(startUtcMs, pZone);
          const actualMin = actualInP.parts.hour * 60 + actualInP.parts.minute;
          const proseMin = parsedClock.hour * 60 + parsedClock.minute;
          let diff = Math.abs(actualMin - proseMin);
          if (diff > 720) diff = 1440 - diff;
          if (diff >= 15) {
            emit({
              ruleId: 'ICS003',
              severity: 'error',
              line: summaryProp?.line ?? startProp.line,
              raw: timeZoneInProse[0],
              message: `Event text says "${timeZoneInProse[0]}", but DTSTART actually occurs at ${actualInP.time} ${actualInP.label} (${actualInP.offset}) in ${pZone}.`,
              explanation: `Discrepancy of ${diff} minutes between invite copy and machine-readable DTSTART.`,
              suggestion: `Update invite text to "${actualInP.time} ${actualInP.label}" or adjust DTSTART.`,
            });
          }
        }
      }
    }

    // Build cross-audience summary for UI / CLI
    eventSummaries.push({
      title,
      dtstart: startProp.value,
      tzid: tzid ?? (startDt.isUtc ? 'UTC' : startDt.dateOnly ? 'DATE' : 'FLOATING'),
      dateOnly: startDt.dateOnly,
      utcIso: startUtcMs !== null ? new Date(startUtcMs).toISOString() : null,
      times:
        startUtcMs !== null
          ? audiences.filter(isValidIanaZone).map((z) => formatInstantInZone(startUtcMs, z))
          : [],
    });
  }

  const summary = summarizeDiagnostics(diagnostics);
  return {
    filename,
    format: 'ics',
    eventCount: events.length,
    events: eventSummaries,
    score: summary.score,
    grade: summary.grade,
    counts: summary.counts,
    byCategory: summary.byCategory,
    byRule: summary.byRule,
    diagnostics,
  };
}
