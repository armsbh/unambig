/**
 * Real IANA timezone solver built on Intl.DateTimeFormat (runtime tzdata).
 * Zero static DST transition tables — handles Northern & Southern hemispheres,
 * half-hour/45-minute offsets (IST +05:30, NPT +05:45, ACST +09:30),
 * spring-forward DST gaps, and fall-back DST folds.
 */

import { formatIsoDate, weekdayIndex, WEEKDAYS } from './calendar.mjs';

/** @type {Map<string, Intl.DateTimeFormat>} */
const formatterCache = new Map();
// Live editing probes the same instants on each keystroke. Cache exact seconds,
// never whole days (an offset may change mid-day). Keep only a small FIFO.
const offsetCache = new Map();
const OFFSET_LIMIT = 512;

/**
 * Gets or caches an Intl.DateTimeFormat producing exact numeric parts.
 * @param {string} zone
 */
function getFormatter(zone) {
  let fmt = formatterCache.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(zone, fmt);
  }
  return fmt;
}

/**
 * Validates whether an IANA zone string is recognized by the runtime.
 * @param {string} zone
 */
export function isValidIanaZone(zone) {
  try {
    getFormatter(zone);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns local calendar & clock parts for a UTC millisecond instant in `zone`.
 * @param {number} utcMs
 * @param {string} zone
 */
export function getLocalParts(utcMs, zone) {
  const parts = getFormatter(zone).formatToParts(new Date(utcMs));
  /** @type {Record<string, number>} */
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }
  // Guard against rare ICU quirk returning hour 24 at midnight
  const hour = map.hour === 24 ? 0 : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
    weekday: weekdayIndex(map.year, map.month, map.day),
  };
}

/**
 * Returns the UTC offset in minutes (e.g., +330 for IST, -240 for EDT)
 * at a given UTC millisecond instant in `zone`.
 * @param {number} utcMs
 * @param {string} zone
 */
export function getZoneOffsetMinutes(utcMs, zone) {
  const wholeSecMs = Math.floor(utcMs / 1000) * 1000;
  const key = `${zone}:${wholeSecMs}`;
  const cached = offsetCache.get(key);
  if (cached !== undefined) return cached;
  const p = getLocalParts(wholeSecMs, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const offset = Math.round((asUtc - wholeSecMs) / 60_000);
  if (offsetCache.size >= OFFSET_LIMIT) offsetCache.delete(offsetCache.keys().next().value);
  offsetCache.set(key, offset);
  return offset;
}

/**
 * Formats an offset in minutes as `UTC+05:30`, `UTC-04:00`, or `UTC+00:00`.
 * @param {number} offsetMinutes
 * @param {boolean} [includePrefix=true]
 */
export function formatOffset(offsetMinutes, includePrefix = true) {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${includePrefix ? 'UTC' : ''}${sign}${hh}:${mm}`;
}

/**
 * Gets the runtime's short timezone name (e.g., EDT, EST, GMT+5:30, BST, CET).
 * @param {number} utcMs
 * @param {string} zone
 */
export function getShortZoneName(utcMs, zone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      timeZoneName: 'short',
    }).formatToParts(new Date(utcMs));
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
    return tzPart;
  } catch {
    return zone;
  }
}

/**
 * Computes the standard (non-DST) offset for a zone in a given year by sampling
 * January 15 and July 15 and taking the minimum offset (works for both hemispheres).
 * @param {string} zone
 * @param {number} year
 */
export function getStandardOffsetMinutes(zone, year) {
  const jan = getZoneOffsetMinutes(Date.UTC(year, 0, 15, 12, 0), zone);
  const jul = getZoneOffsetMinutes(Date.UTC(year, 6, 15, 12, 0), zone);
  return {
    standardOffset: Math.min(jan, jul),
    summerOffset: Math.max(jan, jul),
    observesDst: jan !== jul,
  };
}

/**
 * Resolves a wall-clock date/time in an IANA zone to exact UTC instant(s).
 * Accurately identifies:
 *  - `unique`: exactly 1 matching UTC instant
 *  - `fold`: DST fall-back overlap (2+ matching UTC instants, sorted earliest first)
 *  - `gap`: DST spring-forward non-existent clock time (0 matching UTC instants)
 *
 * @param {number} year
 * @param {number} month 1-12
 * @param {number} day 1-31
 * @param {number} hour 0-23
 * @param {number} minute 0-59
 * @param {string} zone IANA zone name
 */
export function resolveLocalTime(year, month, day, hour, minute, zone) {
  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const probeHours = [-24, -18, -12, -6, -2, 0, 2, 6, 12, 18, 24];
  /** @type {Set<number>} */
  const candidateOffsets = new Set();
  for (const h of probeHours) {
    candidateOffsets.add(getZoneOffsetMinutes(naiveUtc + h * 3_600_000, zone));
  }

  /** @type {Array<{ utcMs: number, offsetMinutes: number }>} */
  const matches = [];
  for (const off of candidateOffsets) {
    const utcMs = naiveUtc - off * 60_000;
    const p = getLocalParts(utcMs, zone);
    if (
      p.year === year &&
      p.month === month &&
      p.day === day &&
      p.hour === hour &&
      p.minute === minute
    ) {
      matches.push({ utcMs, offsetMinutes: off });
    }
  }
  matches.sort((a, b) => a.utcMs - b.utcMs);

  if (matches.length === 1) {
    return {
      status: /** @type {const} */ ('unique'),
      utcMs: matches[0].utcMs,
      offsetMinutes: matches[0].offsetMinutes,
      matches,
    };
  }
  if (matches.length >= 2) {
    return {
      status: /** @type {const} */ ('fold'),
      utcMs: matches[0].utcMs,
      offsetMinutes: matches[0].offsetMinutes,
      matches,
    };
  }

  // Gap: locate the exact shift using the pre-transition (smaller/winter) offset
  const sortedOffsets = [...candidateOffsets].sort((a, b) => a - b);
  const winterOff = sortedOffsets[0];
  const summerOff = sortedOffsets[sortedOffsets.length - 1];
  const shiftedUtc = naiveUtc - winterOff * 60_000;
  const shiftedLocal = getLocalParts(shiftedUtc, zone);
  const earlierUtc = naiveUtc - summerOff * 60_000;
  const earlierLocal = getLocalParts(earlierUtc, zone);

  return {
    status: /** @type {const} */ ('gap'),
    utcMs: null,
    offsetMinutes: null,
    matches: [],
    gapMinutes: summerOff - winterOff,
    shiftedForward: {
      utcMs: shiftedUtc,
      offsetMinutes: getZoneOffsetMinutes(shiftedUtc, zone),
      local: shiftedLocal,
    },
    shiftedBackward: {
      utcMs: earlierUtc,
      offsetMinutes: getZoneOffsetMinutes(earlierUtc, zone),
      local: earlierLocal,
    },
  };
}

/**
 * Converts a UTC ms instant into formatted display info for `zone`.
 * @param {number} utcMs
 * @param {string} zone
 */
export function formatInstantInZone(utcMs, zone) {
  const p = getLocalParts(utcMs, zone);
  const offsetMinutes = getZoneOffsetMinutes(utcMs, zone);
  const shortLabel = getFriendlyAbbrevForZone(utcMs, zone) ?? getShortZoneName(utcMs, zone);
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  return {
    zone,
    date: formatIsoDate(p.year, p.month, p.day),
    time: `${hh}:${mm}`,
    weekday: WEEKDAYS[p.weekday],
    weekdayIndex: p.weekday,
    offsetMinutes,
    offset: formatOffset(offsetMinutes),
    label: shortLabel,
    parts: p,
  };
}

/**
 * Returns the canonical friendly seasonal abbreviation (e.g. EST/EDT, IST, BST/GMT)
 * for common zones, avoiding generic ICU `GMT+5:30` strings.
 * @param {number} utcMs
 * @param {string} zone
 */
export function getFriendlyAbbrevForZone(utcMs, zone) {
  const year = getLocalParts(utcMs, zone).year;
  const { observesDst, standardOffset } = getStandardOffsetMinutes(zone, year);
  const curOffset = getZoneOffsetMinutes(utcMs, zone);
  const isDst = observesDst && curOffset > standardOffset;

  const map = {
    'America/New_York': isDst ? 'EDT' : 'EST',
    'America/Chicago': isDst ? 'CDT' : 'CST',
    'America/Denver': isDst ? 'MDT' : 'MST',
    'America/Los_Angeles': isDst ? 'PDT' : 'PST',
    'America/Anchorage': isDst ? 'AKDT' : 'AKST',
    'Pacific/Honolulu': 'HST',
    'America/Phoenix': 'MST',
    'Europe/London': isDst ? 'BST' : 'GMT',
    'Europe/Dublin': isDst ? 'IST' : 'GMT',
    'Europe/Lisbon': isDst ? 'WEST' : 'WET',
    'Europe/Berlin': isDst ? 'CEST' : 'CET',
    'Europe/Paris': isDst ? 'CEST' : 'CET',
    'Europe/Amsterdam': isDst ? 'CEST' : 'CET',
    'Europe/Madrid': isDst ? 'CEST' : 'CET',
    'Europe/Rome': isDst ? 'CEST' : 'CET',
    'Europe/Zurich': isDst ? 'CEST' : 'CET',
    'Europe/Athens': isDst ? 'EEST' : 'EET',
    'Europe/Helsinki': isDst ? 'EEST' : 'EET',
    'Asia/Kolkata': 'IST',
    'Asia/Calcutta': 'IST',
    'Asia/Kathmandu': 'NPT',
    'Asia/Colombo': 'IST',
    'Asia/Dhaka': 'BST',
    'Asia/Karachi': 'PKT',
    'Asia/Dubai': 'GST',
    'Asia/Singapore': 'SGT',
    'Asia/Tokyo': 'JST',
    'Asia/Seoul': 'KST',
    'Asia/Shanghai': 'CST',
    'Asia/Hong_Kong': 'HKT',
    'Asia/Jerusalem': isDst ? 'IDT' : 'IST',
    'Australia/Sydney': isDst ? 'AEDT' : 'AEST',
    'Australia/Melbourne': isDst ? 'AEDT' : 'AEST',
    'Australia/Brisbane': 'AEST',
    'Australia/Adelaide': isDst ? 'ACDT' : 'ACST',
    'Australia/Perth': 'AWST',
    'Pacific/Auckland': isDst ? 'NZDT' : 'NZST',
    'UTC': 'UTC',
    'Etc/UTC': 'UTC',
  };
  return /** @type {Record<string, string>} */ (map)[zone] ?? null;
}

/**
 * Curated timezone abbreviation metadata.
 * - `seasonalPair`: if the writer wrote standard abbrev during DST (or vice versa)
 * - `candidates`: all real-world meanings when an abbreviation collides globally
 * - `defaultZone`: primary zone used for calculations when unambiguous or inferred
 * - `ambiguous`: true when 2+ widely-used regions share the abbreviation with different offsets
 *
 * @typedef {{
 *   abbrev: string,
 *   defaultZone: string | null,
 *   fixedOffset: number | null,
 *   ambiguous: boolean,
 *   seasonal?: { zone: string, kind: 'standard' | 'daylight' | 'generic', counterpart: string },
 *   candidates: Array<{ label: string, zone: string, offsetMinutes: number, regionHint?: string }>
 * }} TzAbbrevInfo
 */

/** @type {Record<string, TzAbbrevInfo>} */
export const TZ_ABBREVS = {
  UTC: {
    abbrev: 'UTC',
    defaultZone: 'UTC',
    fixedOffset: 0,
    ambiguous: false,
    candidates: [{ label: 'Coordinated Universal Time', zone: 'UTC', offsetMinutes: 0 }],
  },
  GMT: {
    abbrev: 'GMT',
    defaultZone: 'UTC',
    fixedOffset: 0,
    ambiguous: false,
    candidates: [{ label: 'Greenwich Mean Time (note: UK uses BST in summer)', zone: 'UTC', offsetMinutes: 0 }],
  },
  EST: {
    abbrev: 'EST',
    defaultZone: 'America/New_York',
    fixedOffset: -300,
    ambiguous: false,
    seasonal: { zone: 'America/New_York', kind: 'standard', counterpart: 'EDT' },
    candidates: [{ label: 'Eastern Standard Time (North America)', zone: 'America/New_York', offsetMinutes: -300 }],
  },
  EDT: {
    abbrev: 'EDT',
    defaultZone: 'America/New_York',
    fixedOffset: -240,
    ambiguous: false,
    seasonal: { zone: 'America/New_York', kind: 'daylight', counterpart: 'EST' },
    candidates: [{ label: 'Eastern Daylight Time (North America)', zone: 'America/New_York', offsetMinutes: -240 }],
  },
  ET: {
    abbrev: 'ET',
    defaultZone: 'America/New_York',
    fixedOffset: null,
    ambiguous: false,
    seasonal: { zone: 'America/New_York', kind: 'generic', counterpart: 'ET' },
    candidates: [{ label: 'Eastern Time (America/New_York, DST-aware)', zone: 'America/New_York', offsetMinutes: -300 }],
  },
  PST: {
    abbrev: 'PST',
    defaultZone: 'America/Los_Angeles',
    fixedOffset: -480,
    ambiguous: false,
    seasonal: { zone: 'America/Los_Angeles', kind: 'standard', counterpart: 'PDT' },
    candidates: [{ label: 'Pacific Standard Time (North America)', zone: 'America/Los_Angeles', offsetMinutes: -480 }],
  },
  PDT: {
    abbrev: 'PDT',
    defaultZone: 'America/Los_Angeles',
    fixedOffset: -420,
    ambiguous: false,
    seasonal: { zone: 'America/Los_Angeles', kind: 'daylight', counterpart: 'PST' },
    candidates: [{ label: 'Pacific Daylight Time (North America)', zone: 'America/Los_Angeles', offsetMinutes: -420 }],
  },
  PT: {
    abbrev: 'PT',
    defaultZone: 'America/Los_Angeles',
    fixedOffset: null,
    ambiguous: false,
    seasonal: { zone: 'America/Los_Angeles', kind: 'generic', counterpart: 'PT' },
    candidates: [{ label: 'Pacific Time (America/Los_Angeles, DST-aware)', zone: 'America/Los_Angeles', offsetMinutes: -480 }],
  },
  CST: {
    abbrev: 'CST',
    defaultZone: 'America/Chicago',
    fixedOffset: -360,
    ambiguous: true,
    seasonal: { zone: 'America/Chicago', kind: 'standard', counterpart: 'CDT' },
    candidates: [
      { label: 'Central Standard Time (North America)', zone: 'America/Chicago', offsetMinutes: -360, regionHint: 'US' },
      { label: 'China Standard Time', zone: 'Asia/Shanghai', offsetMinutes: 480, regionHint: 'CN' },
      { label: 'Cuba Standard Time', zone: 'America/Havana', offsetMinutes: -300, regionHint: 'CU' },
    ],
  },
  CDT: {
    abbrev: 'CDT',
    defaultZone: 'America/Chicago',
    fixedOffset: -300,
    ambiguous: true,
    seasonal: { zone: 'America/Chicago', kind: 'daylight', counterpart: 'CST' },
    candidates: [
      { label: 'Central Daylight Time (North America)', zone: 'America/Chicago', offsetMinutes: -300, regionHint: 'US' },
      { label: 'Cuba Daylight Time', zone: 'America/Havana', offsetMinutes: -240, regionHint: 'CU' },
    ],
  },
  CT: {
    abbrev: 'CT',
    defaultZone: 'America/Chicago',
    fixedOffset: null,
    ambiguous: false,
    seasonal: { zone: 'America/Chicago', kind: 'generic', counterpart: 'CT' },
    candidates: [{ label: 'Central Time (America/Chicago, DST-aware)', zone: 'America/Chicago', offsetMinutes: -360 }],
  },
  MST: {
    abbrev: 'MST',
    defaultZone: 'America/Denver',
    fixedOffset: -420,
    ambiguous: true,
    seasonal: { zone: 'America/Denver', kind: 'standard', counterpart: 'MDT' },
    candidates: [
      { label: 'Mountain Standard Time (North America; Arizona stays MST year-round)', zone: 'America/Denver', offsetMinutes: -420, regionHint: 'US' },
      { label: 'Malaysia Standard Time', zone: 'Asia/Kuala_Lumpur', offsetMinutes: 480, regionHint: 'MY' },
    ],
  },
  MDT: {
    abbrev: 'MDT',
    defaultZone: 'America/Denver',
    fixedOffset: -360,
    ambiguous: false,
    seasonal: { zone: 'America/Denver', kind: 'daylight', counterpart: 'MST' },
    candidates: [{ label: 'Mountain Daylight Time (North America)', zone: 'America/Denver', offsetMinutes: -360 }],
  },
  MT: {
    abbrev: 'MT',
    defaultZone: 'America/Denver',
    fixedOffset: null,
    ambiguous: false,
    seasonal: { zone: 'America/Denver', kind: 'generic', counterpart: 'MT' },
    candidates: [{ label: 'Mountain Time (America/Denver, DST-aware)', zone: 'America/Denver', offsetMinutes: -420 }],
  },
  AKST: {
    abbrev: 'AKST',
    defaultZone: 'America/Anchorage',
    fixedOffset: -540,
    ambiguous: false,
    seasonal: { zone: 'America/Anchorage', kind: 'standard', counterpart: 'AKDT' },
    candidates: [{ label: 'Alaska Standard Time', zone: 'America/Anchorage', offsetMinutes: -540 }],
  },
  AKDT: {
    abbrev: 'AKDT',
    defaultZone: 'America/Anchorage',
    fixedOffset: -480,
    ambiguous: false,
    seasonal: { zone: 'America/Anchorage', kind: 'daylight', counterpart: 'AKST' },
    candidates: [{ label: 'Alaska Daylight Time', zone: 'America/Anchorage', offsetMinutes: -480 }],
  },
  HST: {
    abbrev: 'HST',
    defaultZone: 'Pacific/Honolulu',
    fixedOffset: -600,
    ambiguous: false,
    candidates: [{ label: 'Hawaii-Aleutian Standard Time (no DST)', zone: 'Pacific/Honolulu', offsetMinutes: -600 }],
  },
  AST: {
    abbrev: 'AST',
    defaultZone: null,
    fixedOffset: null,
    ambiguous: true,
    candidates: [
      { label: 'Atlantic Standard Time', zone: 'America/Halifax', offsetMinutes: -240, regionHint: 'CA' },
      { label: 'Arabia Standard Time', zone: 'Asia/Riyadh', offsetMinutes: 180, regionHint: 'SA' },
    ],
  },
  BST: {
    abbrev: 'BST',
    defaultZone: 'Europe/London',
    fixedOffset: 60,
    ambiguous: true,
    seasonal: { zone: 'Europe/London', kind: 'daylight', counterpart: 'GMT' },
    candidates: [
      { label: 'British Summer Time (UK)', zone: 'Europe/London', offsetMinutes: 60, regionHint: 'UK' },
      { label: 'Bangladesh Standard Time', zone: 'Asia/Dhaka', offsetMinutes: 360, regionHint: 'BD' },
      { label: 'Bougainville Standard Time', zone: 'Pacific/Bougainville', offsetMinutes: 660 },
    ],
  },
  CET: {
    abbrev: 'CET',
    defaultZone: 'Europe/Berlin',
    fixedOffset: 60,
    ambiguous: false,
    seasonal: { zone: 'Europe/Berlin', kind: 'standard', counterpart: 'CEST' },
    candidates: [{ label: 'Central European Time', zone: 'Europe/Berlin', offsetMinutes: 60 }],
  },
  CEST: {
    abbrev: 'CEST',
    defaultZone: 'Europe/Berlin',
    fixedOffset: 120,
    ambiguous: false,
    seasonal: { zone: 'Europe/Berlin', kind: 'daylight', counterpart: 'CET' },
    candidates: [{ label: 'Central European Summer Time', zone: 'Europe/Berlin', offsetMinutes: 120 }],
  },
  WET: {
    abbrev: 'WET',
    defaultZone: 'Europe/Lisbon',
    fixedOffset: 0,
    ambiguous: false,
    seasonal: { zone: 'Europe/Lisbon', kind: 'standard', counterpart: 'WEST' },
    candidates: [{ label: 'Western European Time', zone: 'Europe/Lisbon', offsetMinutes: 0 }],
  },
  WEST: {
    abbrev: 'WEST',
    defaultZone: 'Europe/Lisbon',
    fixedOffset: 60,
    ambiguous: false,
    seasonal: { zone: 'Europe/Lisbon', kind: 'daylight', counterpart: 'WET' },
    candidates: [{ label: 'Western European Summer Time', zone: 'Europe/Lisbon', offsetMinutes: 60 }],
  },
  EET: {
    abbrev: 'EET',
    defaultZone: 'Europe/Athens',
    fixedOffset: 120,
    ambiguous: false,
    seasonal: { zone: 'Europe/Athens', kind: 'standard', counterpart: 'EEST' },
    candidates: [{ label: 'Eastern European Time', zone: 'Europe/Athens', offsetMinutes: 120 }],
  },
  EEST: {
    abbrev: 'EEST',
    defaultZone: 'Europe/Athens',
    fixedOffset: 180,
    ambiguous: false,
    seasonal: { zone: 'Europe/Athens', kind: 'daylight', counterpart: 'EET' },
    candidates: [{ label: 'Eastern European Summer Time', zone: 'Europe/Athens', offsetMinutes: 180 }],
  },
  IST: {
    abbrev: 'IST',
    defaultZone: 'Asia/Kolkata',
    fixedOffset: 330,
    ambiguous: true,
    candidates: [
      { label: 'India Standard Time', zone: 'Asia/Kolkata', offsetMinutes: 330, regionHint: 'IN' },
      { label: 'Irish Standard Time (summer)', zone: 'Europe/Dublin', offsetMinutes: 60, regionHint: 'IE' },
      { label: 'Israel Standard Time (winter)', zone: 'Asia/Jerusalem', offsetMinutes: 120, regionHint: 'IL' },
    ],
  },
  IDT: {
    abbrev: 'IDT',
    defaultZone: 'Asia/Jerusalem',
    fixedOffset: 180,
    ambiguous: true,
    candidates: [
      { label: 'Israel Daylight Time', zone: 'Asia/Jerusalem', offsetMinutes: 180, regionHint: 'IL' },
    ],
  },
  GST: {
    abbrev: 'GST',
    defaultZone: 'Asia/Dubai',
    fixedOffset: 240,
    ambiguous: true,
    candidates: [
      { label: 'Gulf Standard Time (UAE/Oman)', zone: 'Asia/Dubai', offsetMinutes: 240, regionHint: 'AE' },
      { label: 'South Georgia Time', zone: 'Atlantic/South_Georgia', offsetMinutes: -120 },
    ],
  },
  AMT: {
    abbrev: 'AMT',
    defaultZone: null,
    fixedOffset: null,
    ambiguous: true,
    candidates: [
      { label: 'Amazon Time (Brazil)', zone: 'America/Manaus', offsetMinutes: -240 },
      { label: 'Armenia Time', zone: 'Asia/Yerevan', offsetMinutes: 240 },
    ],
  },
  AEST: {
    abbrev: 'AEST',
    defaultZone: 'Australia/Sydney',
    fixedOffset: 600,
    ambiguous: false,
    seasonal: { zone: 'Australia/Sydney', kind: 'standard', counterpart: 'AEDT' },
    candidates: [{ label: 'Australian Eastern Standard Time (Queensland stays AEST year-round)', zone: 'Australia/Sydney', offsetMinutes: 600 }],
  },
  AEDT: {
    abbrev: 'AEDT',
    defaultZone: 'Australia/Sydney',
    fixedOffset: 660,
    ambiguous: false,
    seasonal: { zone: 'Australia/Sydney', kind: 'daylight', counterpart: 'AEST' },
    candidates: [{ label: 'Australian Eastern Daylight Time', zone: 'Australia/Sydney', offsetMinutes: 660 }],
  },
  ACST: {
    abbrev: 'ACST',
    defaultZone: 'Australia/Adelaide',
    fixedOffset: 570,
    ambiguous: false,
    seasonal: { zone: 'Australia/Adelaide', kind: 'standard', counterpart: 'ACDT' },
    candidates: [{ label: 'Australian Central Standard Time', zone: 'Australia/Adelaide', offsetMinutes: 570 }],
  },
  ACDT: {
    abbrev: 'ACDT',
    defaultZone: 'Australia/Adelaide',
    fixedOffset: 630,
    ambiguous: false,
    seasonal: { zone: 'Australia/Adelaide', kind: 'daylight', counterpart: 'ACST' },
    candidates: [{ label: 'Australian Central Daylight Time', zone: 'Australia/Adelaide', offsetMinutes: 630 }],
  },
  AWST: {
    abbrev: 'AWST',
    defaultZone: 'Australia/Perth',
    fixedOffset: 480,
    ambiguous: false,
    candidates: [{ label: 'Australian Western Standard Time (no DST)', zone: 'Australia/Perth', offsetMinutes: 480 }],
  },
  NZST: {
    abbrev: 'NZST',
    defaultZone: 'Pacific/Auckland',
    fixedOffset: 720,
    ambiguous: false,
    seasonal: { zone: 'Pacific/Auckland', kind: 'standard', counterpart: 'NZDT' },
    candidates: [{ label: 'New Zealand Standard Time', zone: 'Pacific/Auckland', offsetMinutes: 720 }],
  },
  NZDT: {
    abbrev: 'NZDT',
    defaultZone: 'Pacific/Auckland',
    fixedOffset: 780,
    ambiguous: false,
    seasonal: { zone: 'Pacific/Auckland', kind: 'daylight', counterpart: 'NZST' },
    candidates: [{ label: 'New Zealand Daylight Time', zone: 'Pacific/Auckland', offsetMinutes: 780 }],
  },
  JST: {
    abbrev: 'JST',
    defaultZone: 'Asia/Tokyo',
    fixedOffset: 540,
    ambiguous: false,
    candidates: [{ label: 'Japan Standard Time (no DST)', zone: 'Asia/Tokyo', offsetMinutes: 540 }],
  },
  KST: {
    abbrev: 'KST',
    defaultZone: 'Asia/Seoul',
    fixedOffset: 540,
    ambiguous: false,
    candidates: [{ label: 'Korea Standard Time (no DST)', zone: 'Asia/Seoul', offsetMinutes: 540 }],
  },
  SGT: {
    abbrev: 'SGT',
    defaultZone: 'Asia/Singapore',
    fixedOffset: 480,
    ambiguous: false,
    candidates: [{ label: 'Singapore Time (no DST)', zone: 'Asia/Singapore', offsetMinutes: 480 }],
  },
  HKT: {
    abbrev: 'HKT',
    defaultZone: 'Asia/Hong_Kong',
    fixedOffset: 480,
    ambiguous: false,
    candidates: [{ label: 'Hong Kong Time (no DST)', zone: 'Asia/Hong_Kong', offsetMinutes: 480 }],
  },
  PKT: {
    abbrev: 'PKT',
    defaultZone: 'Asia/Karachi',
    fixedOffset: 300,
    ambiguous: false,
    candidates: [{ label: 'Pakistan Standard Time (no DST)', zone: 'Asia/Karachi', offsetMinutes: 300 }],
  },
  NPT: {
    abbrev: 'NPT',
    defaultZone: 'Asia/Kathmandu',
    fixedOffset: 345,
    ambiguous: false,
    candidates: [{ label: 'Nepal Time (UTC+05:45, no DST)', zone: 'Asia/Kathmandu', offsetMinutes: 345 }],
  },
  BRT: {
    abbrev: 'BRT',
    defaultZone: 'America/Sao_Paulo',
    fixedOffset: -180,
    ambiguous: false,
    candidates: [{ label: 'Brasilia Time', zone: 'America/Sao_Paulo', offsetMinutes: -180 }],
  },
  SAST: {
    abbrev: 'SAST',
    defaultZone: 'Africa/Johannesburg',
    fixedOffset: 120,
    ambiguous: false,
    candidates: [{ label: 'South Africa Standard Time (no DST)', zone: 'Africa/Johannesburg', offsetMinutes: 120 }],
  },
  ACT: {
    abbrev: 'ACT',
    defaultZone: null,
    fixedOffset: null,
    ambiguous: true,
    candidates: [
      { label: 'Acre Time (Brazil)', zone: 'America/Rio_Branco', offsetMinutes: -300 },
      { label: 'ASEAN Common Time', zone: 'Asia/Singapore', offsetMinutes: 480 },
    ],
  },
  SST: {
    abbrev: 'SST',
    defaultZone: null,
    fixedOffset: null,
    ambiguous: true,
    candidates: [
      { label: 'Samoa Standard Time', zone: 'Pacific/Pago_Pago', offsetMinutes: -660 },
      { label: 'Singapore Standard Time', zone: 'Asia/Singapore', offsetMinutes: 480 },
    ],
  },
  ECT: {
    abbrev: 'ECT',
    defaultZone: null,
    fixedOffset: null,
    ambiguous: true,
    candidates: [
      { label: 'Ecuador Time', zone: 'America/Guayaquil', offsetMinutes: -300 },
      { label: 'Eastern Caribbean Time', zone: 'America/Port_of_Spain', offsetMinutes: -240 },
    ],
  },
  WST: {
    abbrev: 'WST',
    defaultZone: null,
    fixedOffset: null,
    ambiguous: true,
    candidates: [
      { label: 'Western Standard Time (Australia)', zone: 'Australia/Perth', offsetMinutes: 480 },
      { label: 'West Samoa Time', zone: 'Pacific/Apia', offsetMinutes: 780 },
    ],
  },
};

/**
 * Resolves a timezone abbreviation or explicit UTC offset string to an offset in minutes
 * on the given anchor date. Returns null if unknown/ambiguous without context.
 *
 * @param {string} token e.g. "EST", "EDT", "IST", "UTC+5:30", "GMT-4", "America/New_York"
 * @param {{ year: number, month: number, day: number }} anchorDate
 * @param {{ regionHints?: Set<string> }} [ctx]
 * @returns {{ offsetMinutes: number, zone: string | null, abbrev: string, inferred: boolean } | null}
 */
export function resolveTzToken(token, anchorDate, ctx = {}) {
  const trimmed = token.trim();
  // Explicit UTC/GMT offset: UTC+5:30, GMT-04:00, +05:30, -0400, Z
  if (/^Z$/i.test(trimmed)) {
    return { offsetMinutes: 0, zone: 'UTC', abbrev: 'UTC', inferred: false };
  }
  const offMatch = /^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i.exec(trimmed);
  if (offMatch) {
    const sign = offMatch[1] === '-' ? -1 : 1;
    const h = Number(offMatch[2]);
    const m = offMatch[3] ? Number(offMatch[3]) : 0;
    if (h <= 14 && m < 60) {
      const offsetMinutes = sign * (h * 60 + m);
      return {
        offsetMinutes,
        zone: null,
        abbrev: formatOffset(offsetMinutes),
        inferred: false,
      };
    }
  }

  // Full IANA name
  if (trimmed.includes('/') && isValidIanaZone(trimmed)) {
    const probe = Date.UTC(anchorDate.year, anchorDate.month - 1, anchorDate.day, 12, 0);
    const offsetMinutes = getZoneOffsetMinutes(probe, trimmed);
    return {
      offsetMinutes,
      zone: trimmed,
      abbrev: getFriendlyAbbrevForZone(probe, trimmed) ?? formatOffset(offsetMinutes),
      inferred: false,
    };
  }

  const upper = trimmed.toUpperCase();
  const info = TZ_ABBREVS[upper];
  if (!info) return null;

  const probe = Date.UTC(anchorDate.year, anchorDate.month - 1, anchorDate.day, 12, 0);

  // Region hint overrides for colliding abbreviations
  if (info.ambiguous && ctx.regionHints && ctx.regionHints.size > 0) {
    for (const cand of info.candidates) {
      if (cand.regionHint && ctx.regionHints.has(cand.regionHint)) {
        const off = getZoneOffsetMinutes(probe, cand.zone);
        return { offsetMinutes: off, zone: cand.zone, abbrev: upper, inferred: true };
      }
    }
  }

  // Generic seasonal abbreviations (ET, PT, CT, MT) resolve dynamically by anchor date
  if (info.seasonal?.kind === 'generic') {
    const off = getZoneOffsetMinutes(probe, info.seasonal.zone);
    return { offsetMinutes: off, zone: info.seasonal.zone, abbrev: upper, inferred: false };
  }

  if (info.fixedOffset !== null) {
    return {
      offsetMinutes: info.fixedOffset,
      zone: info.defaultZone,
      abbrev: upper,
      inferred: info.ambiguous,
    };
  }

  return null;
}

/**
 * Formats a resolved instant across multiple audience IANA zones.
 * @param {number} utcMs
 * @param {string[]} zones
 */
export function convertAcrossZones(utcMs, zones) {
  return zones
    .filter((z) => isValidIanaZone(z))
    .map((zone) => formatInstantInZone(utcMs, zone));
}

/**
 * Parses a human clock string like "10am", "10:30 PM", "14:00", "24:00", "noon", "midnight".
 * @param {string} raw
 * @returns {{ hour: number, minute: number, is12h: boolean, meridiem: 'am' | 'pm' | null } | null}
 */
export function parseClockTime(raw) {
  const s = raw.trim().toLowerCase();
  if (s === 'noon') return { hour: 12, minute: 0, is12h: true, meridiem: 'pm' };
  if (s === 'midnight') return { hour: 0, minute: 0, is12h: true, meridiem: 'am' };
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/i.exec(s);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const rawMer = m[3] ? m[3].replace(/\./g, '').toLowerCase() : null;
  if (minute > 59) return null;
  if (rawMer) {
    if (hour < 1 || hour > 12) return null;
    if (rawMer === 'am' && hour === 12) hour = 0;
    else if (rawMer === 'pm' && hour < 12) hour += 12;
    return { hour, minute, is12h: true, meridiem: /** @type {'am' | 'pm'} */ (rawMer) };
  }
  if (hour > 24 || (hour === 24 && minute > 0)) return null;
  return { hour: hour === 24 ? 0 : hour, minute, is12h: false, meridiem: null };
}

/**
 * Formats hour:minute as 12-hour string (e.g., "10:30 PM").
 * @param {number} hour 0-23
 * @param {number} minute 0-59
 */
export function formatTime12h(hour, minute) {
  const meridiem = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const mm = String(minute).padStart(2, '0');
  return `${h12}:${mm} ${meridiem}`;
}

/**
 * Formats hour:minute as 24-hour string (e.g., "22:30").
 * @param {number} hour 0-23
 * @param {number} minute 0-59
 */
export function formatTime24h(hour, minute) {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
