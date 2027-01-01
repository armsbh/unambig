/**
 * Public isomorphic API for `unambig`.
 * Runs identically in Node.js (>=18.18) and modern browsers with zero dependencies.
 */

export { lintText, fixText } from './core/engine.mjs';
export { lintIcs, unfoldIcsLines } from './formats/ics.mjs';
export { lintCsv, parseCsv } from './formats/csv.mjs';
export { RULE_CATALOG, RULE_MAP, renderRulesMarkdown } from './core/rules.mjs';
export {
  isLeapYear,
  daysInMonth,
  isValidDate,
  weekdayIndex,
  weekdayName,
  formatIsoDate,
} from './core/calendar.mjs';
export {
  isValidIanaZone,
  getZoneOffsetMinutes,
  resolveLocalTime,
  convertAcrossZones,
  formatInstantInZone,
  formatOffset,
  resolveTzToken,
  TZ_ABBREVS,
} from './core/timezone.mjs';
export { convertUnit, resolveUnitKey, formatMeasure, UNITS } from './core/units.mjs';
export {
  classifyFormattedNumber,
  convertNumberExpr,
  describeScale,
  formatIntl,
  formatIndian,
} from './core/numbers.mjs';
export { createUnifiedDiff } from './core/fixer.mjs';
