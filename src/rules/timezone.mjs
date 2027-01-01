/**
 * Timezone, DST, and cross-timezone arithmetic verification rules (TZ001–TZ009).
 * Uses real IANA tzdata via src/core/timezone.mjs — zero hardcoded DST dates.
 */

import { formatIsoDate, WEEKDAYS } from '../core/calendar.mjs';
import {
  formatOffset,
  formatTime12h,
  formatTime24h,
  getLocalParts,
  getStandardOffsetMinutes,
  getZoneOffsetMinutes,
  isValidIanaZone,
  parseClockTime,
  resolveLocalTime,
  resolveTzToken,
  TZ_ABBREVS,
} from '../core/timezone.mjs';

const TZ_TOKEN_PATTERN =
  '(?:UTC|GMT)\\s*[+-]\\s*\\d{1,2}(?::?\\d{2})?|(?:[A-Z][a-z]+\\/[A-Za-z_]+(?:\\/[A-Za-z_]+)?)|\\b(?:EST|EDT|ET|PST|PDT|PT|CST|CDT|CT|MST|MDT|MT|AKST|AKDT|HST|AST|BST|CET|CEST|WET|WEST|EET|EEST|IST|IDT|GST|AMT|AEST|AEDT|ACST|ACDT|AWST|NZST|NZDT|JST|KST|SGT|HKT|PKT|NPT|BRT|SAST|ACT|SST|ECT|WST|UTC|GMT)\\b';

const TIME_PATTERN = '(?:\\d{1,2}:\\d{2}|\\d{1,2})(?:\\s*(?:a\\.?m\\.?|p\\.?m\\.?))?';

/**
 * Formats a corrected time keeping roughly the writer's 12h/24h preference.
 * @param {number} minutesOfDay 0..1439
 * @param {boolean} is12h
 */
function formatLike(minutesOfDay, is12h) {
  const wrapped = ((minutesOfDay % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return is12h ? formatTime12h(h, m) : formatTime24h(h, m);
}

/**
 * Returns true if the context indicates a no-DST sub-region for an otherwise seasonal abbrev.
 * @param {string} abbrev
 * @param {string} masked
 */
function isNoDstException(abbrev, masked) {
  if (abbrev === 'MST' && /\b(?:Arizona|Phoenix|Tucson|Scottsdale|America\/Phoenix)\b/i.test(masked)) {
    return true;
  }
  if (abbrev === 'AEST' && /\b(?:Queensland|Brisbane|Australia\/Brisbane)\b/i.test(masked)) {
    return true;
  }
  if (abbrev === 'CST' && /\b(?:China|Beijing|Shanghai|Shenzhen|CNY|Asia\/Shanghai)\b/i.test(masked)) {
    return true;
  }
  return false;
}

/**
 * Determines whether a time occurrence is immediately followed by an explicit offset/IANA clarification.
 * @param {string} masked
 * @param {number} end
 */
function hasExplicitClarification(masked, end) {
  const tail = masked.slice(end, end + 38);
  return /^\s*\(\s*(?:UTC|GMT|[A-Z][a-z]+\/[A-Za-z_]+)/.test(tail);
}

/** @param {any} input */
export function runTimezoneRules({ masked, lineIndex, ctx, emit }) {
  // --- TZ009: Invalid UTC/GMT offsets ---
  const badOffRe = /\b(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::(\d{2}))?\b/gi;
  let m;
  while ((m = badOffRe.exec(masked)) !== null) {
    const sign = m[1] === '-' ? -1 : 1;
    const h = Number(m[2]);
    const min = m[3] ? Number(m[3]) : 0;
    const total = sign * (h * 60 + min);
    if (min >= 60 || total < -12 * 60 || total > 14 * 60) {
      emit({
        ruleId: 'TZ009',
        category: 'timezone',
        severity: 'error',
        start: m.index,
        end: m.index + m[0].length,
        message: `Invalid timezone offset "${m[0]}".`,
        explanation: 'Valid UTC offsets lie between UTC-12:00 and UTC+14:00 with minutes in 00–59.',
        suggestion: 'Correct the offset (for example, UTC+05:30 or UTC-04:00).',
        autoFixable: false,
      });
    }
  }

  // Extract all time+timezone mentions with positions
  /** @type {Array<{
   *   start: number, end: number, line: number,
   *   timeRaw: string, timeStart: number, timeEnd: number,
   *   tzRaw: string, tzStart: number, tzEnd: number,
   *   clock: { hour: number, minute: number, is12h: boolean, meridiem: string | null },
   *   anchor: { year: number, month: number, day: number } | null
   * }>} */
  const timedZones = [];

  const timeTzRe = new RegExp(`(?<!\\d)(${TIME_PATTERN})\\s+(${TZ_TOKEN_PATTERN})`, 'gi');
  while ((m = timeTzRe.exec(masked)) !== null) {
    const timeRaw = m[1];
    const tzRaw = m[2];

    // Guard against bare integers matching phrases like "10 EST" vs "10 IST" vs "2027 GMT"
    const clock = parseClockTime(timeRaw);
    if (!clock) continue;
    // If bare integer with no colon and no AM/PM, require explicit 0..24 and skip obvious years/quantities
    if (!timeRaw.includes(':') && !clock.is12h) {
      // Allow "14 UTC" only if followed/preceded nicely; skip things like "100 IST" (already rejected >24)
      const prevWord = masked.slice(Math.max(0, m.index - 15), m.index);
      if (!/(?:at|@|from|by|to|[/|,(]|^|\s)$/i.test(prevWord)) continue;
      // Bare small integers without ':' or AM/PM before colliding words like "10 ACT" are almost never times
      if (/^(?:ACT|AMT|SST|ECT|WST|AST|GST|CAT)$/i.test(tzRaw)) continue;
    }

    // Require timezone token to be uppercase (or UTC/GMT offset or IANA slash name)
    // so "3pm est" works only when clearly matching known tz tokens, while "3pm act" doesn't fire on prose
    const isIana = tzRaw.includes('/') && isValidIanaZone(tzRaw);
    const isOffset = /^(?:UTC|GMT)/i.test(tzRaw);
    if (!isIana && !isOffset && tzRaw !== tzRaw.toUpperCase()) {
      // Only allow lowercase for unmistakable abbreviations when paired with a colon or am/pm
      if (!/^(?:est|edt|pst|pdt|cst|cdt|mst|mdt|ist|bst|cet|cest|gmt|utc|jst|sgt)$/i.test(tzRaw)) continue;
      if (!clock.is12h && !timeRaw.includes(':')) continue;
    }

    const pos = lineIndex.positionAt(m.index);
    const anchorInfo = ctx.anchorDateForLine(pos.line);
    const tzOffsetInMatch = m[0].lastIndexOf(tzRaw);
    timedZones.push({
      start: m.index,
      end: m.index + m[0].length,
      line: pos.line,
      timeRaw,
      timeStart: m.index,
      timeEnd: m.index + timeRaw.length,
      tzRaw,
      tzStart: m.index + tzOffsetInMatch,
      tzEnd: m.index + tzOffsetInMatch + tzRaw.length,
      clock,
      anchor: anchorInfo ? anchorInfo.date : null,
    });
  }

  // Group adjacent timedZones on the same line separated only by `/`, `|`, `=`, `(`, `,`, `;`, `or`
  /** @type {Array<typeof timedZones>} */
  const groups = [];
  for (const item of timedZones) {
    const prevGroup = groups[groups.length - 1];
    if (prevGroup) {
      const prev = prevGroup[prevGroup.length - 1];
      if (prev.line === item.line) {
        const gap = masked.slice(prev.end, item.start);
        if (/^\s*(?:\/|\||=|,|;|\(|\)|and|or|which is|equals?|i\.e\.,?)\s*$/i.test(gap)) {
          prevGroup.push(item);
          continue;
        }
      }
    }
    groups.push([item]);
  }

  // Resolve each dated wall clock once. On a transition date, the offset at
  // noon can differ from the one in force when the meeting actually starts.
  /** @type {Map<number, {
   *   zone: string,
   *   date: { year: number, month: number, day: number },
   *   local: ReturnType<typeof resolveLocalTime>,
   *   offset: number | null,
   *   label: string
   * }>} */
  const wallTimes = new Map();
  for (const group of groups) {
    const base = group[0];
    if (!base.anchor) continue;
    /** @type {number | null} */
    let instant = null;
    for (const item of group) {
      const upper = item.tzRaw.toUpperCase();
      const seasonal = TZ_ABBREVS[upper]?.seasonal;
      const isBangladesh = upper === 'BST' && ctx.regionHints.has('BD') && !ctx.regionHints.has('UK');
      const zone = item.tzRaw.includes('/') && isValidIanaZone(item.tzRaw)
        ? item.tzRaw
        : isBangladesh || isNoDstException(upper, masked) ? null : seasonal?.zone;
      if (zone) {
        // Other audiences may be on a different date or side of the transition.
        const date = instant === null ? base.anchor : getLocalParts(instant, zone);
        const local = resolveLocalTime(date.year, date.month, date.day, item.clock.hour, item.clock.minute, zone);
        const offset = instant === null ? local.offsetMinutes : getZoneOffsetMinutes(instant, zone);
        wallTimes.set(item.start, { zone, date, local, offset, label: item.tzRaw });
        if (item === base && local.status === 'unique') instant = local.utcMs;
      } else if (item === base && group.length > 1) {
        const tz = resolveTzToken(item.tzRaw, base.anchor, { regionHints: ctx.regionHints });
        const { year, month, day } = base.anchor;
        if (tz) instant = Date.UTC(year, month - 1, day, item.clock.hour, item.clock.minute - tz.offsetMinutes);
      }
    }
  }

  for (const item of timedZones) {
    const upper = item.tzRaw.toUpperCase();
    const wall = wallTimes.get(item.start);
    const info = TZ_ABBREVS[upper];

    // --- TZ001: Seasonal DST abbreviation mismatch ---
    if (info?.seasonal && info.seasonal.kind !== 'generic' && wall?.local.status === 'unique') {
      const { zone, date, offset: actualOffset } = wall;
      const { observesDst, standardOffset } = getStandardOffsetMinutes(zone, date.year);
      if (observesDst) {
        const actualIsDst = actualOffset > standardOffset;
        const writtenIsDst = info.seasonal.kind === 'daylight';
        if (actualIsDst !== writtenIsDst) {
          const expectedAbbrev = info.seasonal.counterpart;
          wall.label = expectedAbbrev;
          emit({
            ruleId: 'TZ001',
            category: 'timezone',
            severity: 'error',
            start: item.tzStart,
            end: item.tzEnd,
            message: `DST mismatch: on ${formatIsoDate(date.year, date.month, date.day)}, ${zone} uses ${expectedAbbrev} (${formatOffset(actualOffset)}), not ${upper}.`,
            explanation: `Writing "${upper}" during ${actualIsDst ? 'daylight saving' : 'standard'} time shifts the instant by 60 minutes.`,
            suggestion: `Replace "${item.tzRaw}" with "${expectedAbbrev}" (${formatOffset(actualOffset)}, ${zone}).`,
            replacement: expectedAbbrev,
            autoFixable: true,
            meta: { zone, expectedAbbrev, expectedOffset: formatOffset(actualOffset), date: formatIsoDate(date.year, date.month, date.day) },
          });
        }
      }
    }

    // --- TZ002: Colliding timezone abbreviation ---
    if (info?.ambiguous && !hasExplicitClarification(masked, item.end)) {
      // Skip if we already emitted TZ001 on exact same span? Keep both only when genuinely colliding across countries!
      const isBstUk = upper === 'BST' && ctx.regionHints.has('UK') && !ctx.regionHints.has('BD');
      const isCstUs = upper === 'CST' && ctx.regionHints.has('US') && !ctx.regionHints.has('CN');
      if (!isBstUk && !isCstUs) {
        const opts = info.candidates.map((c) => `${c.label} (${formatOffset(c.offsetMinutes)})`);
        const hinted = info.candidates.find((c) => c.regionHint && ctx.regionHints.has(c.regionHint));
        const hintNote = hinted
          ? ` Document context suggests ${hinted.label} (${formatOffset(hinted.offsetMinutes)}, ${hinted.zone}), but external readers may still misread "${upper}".`
          : '';
        emit({
          ruleId: 'TZ002',
          category: 'timezone',
          severity: 'warning',
          start: item.tzStart,
          end: item.tzEnd,
          message: `Ambiguous timezone abbreviation "${item.tzRaw}" (${info.candidates.length} regions share it).`,
          explanation: `Possible meanings: ${opts.join('; ')}.${hintNote}`,
          suggestion: hinted
            ? `Clarify as "${item.tzRaw} (${formatOffset(hinted.offsetMinutes)}, ${hinted.zone})".`
            : `Append an explicit UTC offset or IANA zone (e.g., "${item.tzRaw} (UTC+05:30)").`,
          candidates: opts,
          autoFixable: false,
        });
      }
    }

    // --- TZ003 / TZ004: DST spring-forward gap & fall-back fold ---
    if (wall) {
      const { zone: targetZone, date, local: res } = wall;
      if (res.status === 'gap' && res.shiftedForward) {
        const shifted = res.shiftedForward.local;
        emit({
          ruleId: 'TZ003',
          category: 'timezone',
          severity: 'error',
          start: item.start,
          end: item.end,
          message: `Non-existent local time: "${item.timeRaw}" on ${formatIsoDate(date.year, date.month, date.day)} falls inside a DST spring-forward gap in ${targetZone}.`,
          explanation: `Clocks skip forward by ${res.gapMinutes} minutes; this wall-clock time literally never occurs.`,
          suggestion: `Move to a valid time such as ${formatTime24h(shifted.hour, shifted.minute)} (${formatOffset(res.shiftedForward.offsetMinutes)}) or choose an earlier hour.`,
          autoFixable: false,
          meta: { zone: targetZone, gapMinutes: res.gapMinutes },
        });
      } else if (res.status === 'fold') {
        const first = res.matches[0];
        const second = res.matches[1];
        emit({
          ruleId: 'TZ004',
          category: 'timezone',
          severity: 'warning',
          start: item.start,
          end: item.end,
          message: `Ambiguous local time: "${item.timeRaw}" on ${formatIsoDate(date.year, date.month, date.day)} occurs TWICE during DST fall-back in ${targetZone}.`,
          explanation: `Occurs at both ${formatOffset(first.offsetMinutes)} (first) and ${formatOffset(second.offsetMinutes)} (second, 1 hour later).`,
          suggestion: `Specify an explicit UTC offset (${formatOffset(first.offsetMinutes)} or ${formatOffset(second.offsetMinutes)}) to remove ambiguity.`,
          candidates: [
            `First occurrence: ${formatOffset(first.offsetMinutes)}`,
            `Second occurrence: ${formatOffset(second.offsetMinutes)}`,
          ],
          autoFixable: false,
          meta: { zone: targetZone },
        });
      }
    }
  }

  // --- TZ005 & TZ006: Cross-timezone pairing math & weekday rollover verifier ---
  for (const group of groups) {
    if (group.length < 2) continue;
    const base = group[0];
    const anchor = base.anchor ?? ctx.refDate;
    const baseWall = wallTimes.get(base.start);
    // Never rewrite a conversion that depends on a skipped or repeated clock time.
    if (baseWall && baseWall.local.status !== 'unique') continue;
    const baseOffset = baseWall?.offset ?? resolveTzToken(base.tzRaw, anchor, { regionHints: ctx.regionHints })?.offsetMinutes;
    if (baseOffset == null) continue;
    const baseLabel = baseWall?.label ?? base.tzRaw;
    const baseUtcMinutes = base.clock.hour * 60 + base.clock.minute - baseOffset;

    for (let i = 1; i < group.length; i++) {
      const peer = group[i];
      if (peer.tzRaw.toUpperCase() === base.tzRaw.toUpperCase()) continue;

      const peerWall = wallTimes.get(peer.start);
      if (peerWall && peerWall.local.status !== 'unique') continue;
      const peerOffset = peerWall?.offset ?? resolveTzToken(peer.tzRaw, anchor, { regionHints: ctx.regionHints })?.offsetMinutes;
      if (peerOffset == null) continue;
      const peerLabel = peerWall?.label ?? peer.tzRaw;
      const expectedLocal = baseUtcMinutes + peerOffset;

      const peerWrittenMinutes = peer.clock.hour * 60 + peer.clock.minute;

      const modDiff = (a, b) => {
        let d = ((a - b) % 1440 + 1440) % 1440;
        if (d > 720) d -= 1440;
        return d;
      };

      const err = modDiff(peerWrittenMinutes, expectedLocal);
      if (Math.abs(err) >= 1) {
        const expectedTime = formatLike(expectedLocal, peer.clock.is12h);
        const dayShift = Math.floor(expectedLocal / 1440);
        const shiftText = dayShift === 1 ? ' (next day)' : dayShift === -1 ? ' (previous day)' : '';
        const absErr = Math.abs(err);
        const errLabel = absErr >= 60 && absErr % 60 === 0
          ? `${absErr / 60} hour${absErr === 60 ? '' : 's'}`
          : `${absErr} minute${absErr === 1 ? '' : 's'}`;
        emit({
          ruleId: 'TZ005',
          category: 'timezone',
          severity: 'error',
          start: peer.timeStart,
          end: peer.timeEnd,
          message: `Cross-timezone math error: ${base.timeRaw} ${baseLabel} equals ${expectedTime}${shiftText} ${peerLabel}, not ${peer.timeRaw} ${peer.tzRaw} (off by ${errLabel}).`,
          explanation: `On ${formatIsoDate(anchor.year, anchor.month, anchor.day)}, ${baseLabel} is ${formatOffset(baseOffset)} and ${peerLabel} is ${formatOffset(peerOffset)}.`,
          suggestion: `Change "${peer.timeRaw}" to "${expectedTime}"${shiftText}.`,
          replacement: expectedTime,
          autoFixable: true,
          meta: { base: `${base.timeRaw} ${base.tzRaw}`, expected: `${expectedTime} ${peerLabel}`, diffMinutes: err },
        });
      } else {
        // --- TZ006: Check weekday/day rollover ---
        const dayShift = Math.floor(expectedLocal / 1440);
        if (dayShift !== 0 && base.anchor) {
          const lineContext = masked.slice(Math.max(0, peer.start - 35), Math.min(masked.length, peer.end + 35));
          const anchorWdIdx = new Date(Date.UTC(anchor.year, anchor.month - 1, anchor.day)).getUTCDay();
          const shiftedWdIdx = ((anchorWdIdx + dayShift) % 7 + 7) % 7;
          const shiftedWd = WEEKDAYS[shiftedWdIdx];
          const shiftedShort = shiftedWd.slice(0, 3);
          const mentionsShift = new RegExp(`\\b(?:${shiftedWd}|${shiftedShort}|next\\s+day|following\\s+day|prev(?:ious)?\\s+day|\\+1\\s*d(?:ay)?|-1\\s*d(?:ay)?|tomorrow|yesterday)\\b`, 'i').test(lineContext);
          if (!mentionsShift) {
            emit({
              ruleId: 'TZ006',
              category: 'timezone',
              severity: 'warning',
              start: peer.start,
              end: peer.end,
              message: `Day rollover omitted: ${peer.timeRaw} ${peer.tzRaw} falls on the ${dayShift > 0 ? 'next' : 'previous'} day (${shiftedWd}).`,
              explanation: `Because ${base.timeRaw} ${base.tzRaw} crosses midnight when converted to ${peer.tzRaw}, readers may book the wrong date.`,
              suggestion: `Write "${shiftedWd}, ${peer.timeRaw} ${peer.tzRaw}" or add "(${dayShift > 0 ? '+1 day' : '-1 day'})".`,
              autoFixable: false,
            });
          }
        }
      }
    }
  }

  // --- TZ007: Inverted or overnight time range ---
  const rangeRe = /(?<!\d)(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)\s*(?:to|[-–—])\s*(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)(?!\d)/gi;
  while ((m = rangeRe.exec(masked)) !== null) {
    const raw1 = m[1].trim();
    const raw2 = m[2].trim();
    // Require at least one colon or AM/PM on both ends so we don't flag "3-5 days" or "10-20"
    const hasTimeShape = (s) => s.includes(':') || /a\.?m\.?|p\.?m\.?/i.test(s);
    if (!hasTimeShape(raw1) || !hasTimeShape(raw2)) continue;
    const c1 = parseClockTime(raw1);
    const c2 = parseClockTime(raw2);
    if (!c1 || !c2) continue;
    // Skip if one has AM/PM and the other doesn't (e.g. "2-3 PM" is handled safely)
    if (c1.is12h !== c2.is12h && (!raw1.includes(':') || !raw2.includes(':'))) continue;
    // Skip if right after is a different timezone (could be paired range, though "/" usually separates those)
    const min1 = c1.hour * 60 + c1.minute;
    const min2 = c2.hour * 60 + c2.minute;
    if (min2 < min1) {
      const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 40);
      if (/\b(?:next\s+day|following\s+day|overnight|\+1)\b/i.test(after)) continue;
      emit({
        ruleId: 'TZ007',
        category: 'timezone',
        severity: 'warning',
        start: m.index,
        end: m.index + m[0].length,
        message: `Inverted or overnight time range "${m[0]}" (${formatTime24h(c2.hour, c2.minute)} is earlier than ${formatTime24h(c1.hour, c1.minute)}).`,
        explanation: 'Could be an AM/PM typo or an overnight window missing "+1 day".',
        suggestion: 'Fix the end time or explicitly note "(next day)" / include both dates.',
        autoFixable: false,
      });
    }
  }

  // --- TZ008: Clock time missing timezone (strict profile) ---
  const coveredStarts = new Set(timedZones.map((t) => t.timeStart));
  const bareTimeRe = /(?<![A-Za-z0-9:])(\d{1,2}:\d{2}\s*(?:a\.?m\.?|p\.?m\.?)?|\d{1,2}\s*(?:a\.?m\.?|p\.?m\.?))(?![A-Za-z0-9:])/gi;
  while ((m = bareTimeRe.exec(masked)) !== null) {
    if (coveredStarts.has(m.index)) continue;
    const raw = m[1].trim();
    const c = parseClockTime(raw);
    if (!c) continue;
    // Skip ratios/durations like "1:30" if preceded by ratio/duration words
    const before = masked.slice(Math.max(0, m.index - 18), m.index);
    if (/\b(?:ratio|scale|duration|elapsed|aspect|pace|takes|lasts|version)\s*$/i.test(before)) continue;
    // Skip if followed directly by a timezone token (already handled)
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 20);
    if (/^\s*(?:UTC|GMT|[A-Z]{2,5}\b|[A-Z][a-z]+\/[A-Za-z_]+)/.test(after)) continue;
    emit({
      ruleId: 'TZ008',
      category: 'timezone',
      severity: 'info',
      start: m.index,
      end: m.index + m[0].length,
      message: `Clock time "${raw}" does not specify a timezone.`,
      explanation: 'Without a timezone or UTC offset, readers assume their own local clock.',
      suggestion: 'Append an explicit timezone with UTC offset, e.g. "UTC+05:30" or "EDT (UTC-04:00)".',
      autoFixable: false,
    });
  }
}
