/**
 * Pure Gregorian calendar math using UTC integer epoch days (immune to host TZ).
 */

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** @type {Record<string, number>} */
export const MONTH_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

/** @type {Record<string, number>} */
export const WEEKDAY_MAP = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

/** @param {number} year */
export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * @param {number} year
 * @param {number} month 1-12
 * @returns {number}
 */
export function daysInMonth(year, month) {
  switch (month) {
    case 1: case 3: case 5: case 7: case 8: case 10: case 12:
      return 31;
    case 4: case 6: case 9: case 11:
      return 30;
    case 2:
      return isLeapYear(year) ? 29 : 28;
    default:
      return 0;
  }
}

/**
 * @param {number} year
 * @param {number} month 1-12
 * @param {number} day 1-31
 * @returns {boolean}
 */
export function isValidDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1 || year > 9999) return false;
  if (month < 1 || month > 12) return false;
  const max = daysInMonth(year, month);
  return day >= 1 && day <= max;
}

/**
 * Converts a valid Gregorian date to integer days since 1970-01-01.
 * @param {number} year
 * @param {number} month 1-12
 * @param {number} day 1-31
 */
export function toEpochDay(year, month, day) {
  const dt = new Date(0);
  dt.setUTCFullYear(year, month - 1, day);
  dt.setUTCHours(0, 0, 0, 0);
  return Math.round(dt.getTime() / 86_400_000);
}

/**
 * Converts an integer epoch day back to { year, month, day }.
 * @param {number} epochDay
 */
export function fromEpochDay(epochDay) {
  const dt = new Date(epochDay * 86_400_000);
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

/**
 * Returns 0=Sunday .. 6=Saturday for a valid Gregorian date.
 * @param {number} year
 * @param {number} month 1-12
 * @param {number} day 1-31
 */
export function weekdayIndex(year, month, day) {
  const d = toEpochDay(year, month, day);
  // 1970-01-01 was Thursday (4)
  return (((d + 4) % 7) + 7) % 7;
}

/**
 * Returns full weekday name ("Monday", etc.).
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
export function weekdayName(year, month, day) {
  return WEEKDAYS[weekdayIndex(year, month, day)];
}

/**
 * Formats YYYY-MM-DD.
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
export function formatIsoDate(year, month, day) {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses an ISO date string YYYY-MM-DD into components, or null.
 * @param {string | Date | undefined | null} ref
 * @returns {{ year: number, month: number, day: number }}
 */
export function parseRefDate(ref) {
  if (ref && typeof ref === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ref.trim());
    if (m) {
      const year = Number(m[1]);
      const month = Number(m[2]);
      const day = Number(m[3]);
      if (isValidDate(year, month, day)) {
        return { year, month, day };
      }
    }
    const parsed = new Date(ref);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        year: parsed.getUTCFullYear(),
        month: parsed.getUTCMonth() + 1,
        day: parsed.getUTCDate(),
      };
    }
  }
  if (ref instanceof Date && !Number.isNaN(ref.getTime())) {
    return {
      year: ref.getUTCFullYear(),
      month: ref.getUTCMonth() + 1,
      day: ref.getUTCDate(),
    };
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

/**
 * Computes day difference (a - b) in whole days.
 * @param {{ year: number, month: number, day: number }} a
 * @param {{ year: number, month: number, day: number }} b
 */
export function diffDays(a, b) {
  return toEpochDay(a.year, a.month, a.day) - toEpochDay(b.year, b.month, b.day);
}

/**
 * Adds whole days to a Gregorian date.
 * @param {{ year: number, month: number, day: number }} date
 * @param {number} days
 */
export function addDays(date, days) {
  return fromEpochDay(toEpochDay(date.year, date.month, date.day) + days);
}

/**
 * Parses a month name or abbreviation (case-insensitive) to 1..12, or null.
 * @param {string} str
 */
export function parseMonthName(str) {
  return MONTH_MAP[str.toLowerCase().replace(/\.$/, '')] ?? null;
}

/**
 * Parses a weekday name or abbreviation (case-insensitive) to 0..6, or null.
 * @param {string} str
 */
export function parseWeekdayName(str) {
  return WEEKDAY_MAP[str.toLowerCase().replace(/\.$/, '')] ?? null;
}

/**
 * Human-friendly explanation when a calendar date is invalid.
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
export function explainInvalidDate(year, month, day) {
  if (month < 1 || month > 12) {
    return `Month ${month} is out of range (must be 1–12).`;
  }
  if (day < 1) {
    return `Day ${day} is invalid (must be at least 1).`;
  }
  const max = daysInMonth(year, month);
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return `${year} is not a leap year (February ${year} has 28 days).`;
  }
  return `${MONTHS[month - 1]} ${year} only has ${max} days (got day ${day}).`;
}
