/**
 * First-pass document context inference.
 * Detects document-wide conventions and contradictions before individual rules fire:
 * - Date locale evidence (`dmy` vs `mdy` vs mixed)
 * - Number separator evidence (`us`/`indian` vs `eu` vs mixed)
 * - Explicit ISO currencies declared in text (`USD`, `INR`, `EUR`, etc.)
 * - Regional/country hints for colliding timezone abbreviations (`IST`, `CST`, `BST`, `MST`, `AST`)
 * - Anchor dates present in the document (used when checking times on nearby lines)
 */

import { isValidDate, parseMonthName, parseRefDate } from './calendar.mjs';

const ISO_CURRENCY_RE = /\b(USD|INR|EUR|GBP|CAD|AUD|SGD|HKD|NZD|MXN|JPY|CNY|CHF|SEK|NOK|DKK|ISK|ZAR|BRL|PKR|NPR|LKR|BDT|AED|SAR|ILS)\b/g;

const REGION_PATTERNS = [
  { region: 'IN', re: /\b(?:India|Indian|Mumbai|New Delhi|Delhi|Bengaluru|Bangalore|Chennai|Hyderabad|Kolkata|Pune|Ahmedabad|Noida|Gurugram|Jaipur|Lucknow|Unnao|INR|UPI|UPSC|RBI|SEBI|lakh|lakhs|crore|crores|Asia\/Kolkata)\b|₹/i },
  { region: 'IE', re: /\b(?:Ireland|Irish|Dublin|Cork|Galway|Europe\/Dublin)\b/i },
  { region: 'IL', re: /\b(?:Israel|Israeli|Tel Aviv|Jerusalem|Haifa|ILS|Asia\/Jerusalem)\b|₪/i },
  { region: 'US', re: /\b(?:United States|USA|U\.S\.|New York|NYC|San Francisco|Los Angeles|Seattle|Chicago|Boston|Austin|Miami|Denver|Atlanta|Houston|America\/New_York|America\/Los_Angeles|America\/Chicago|America\/Denver|USD)\b/i },
  { region: 'CA', re: /\b(?:Canada|Canadian|Toronto|Vancouver|Montreal|Ottawa|CAD|America\/Toronto)\b/i },
  { region: 'AU', re: /\b(?:Australia|Australian|Sydney|Melbourne|Brisbane|Perth|Adelaide|AUD|Australia\/Sydney)\b/i },
  { region: 'SG', re: /\b(?:Singapore|SGD|Asia\/Singapore)\b/i },
  { region: 'UK', re: /\b(?:United Kingdom|UK|U\.K\.|Britain|British|London|Manchester|Edinburgh|Oxford|Cambridge|GBP|Europe\/London)\b/i },
  { region: 'BD', re: /\b(?:Bangladesh|Dhaka|BDT|Asia\/Dhaka)\b/i },
  { region: 'CN', re: /\b(?:China|Chinese|Beijing|Shanghai|Shenzhen|Guangzhou|CNY|RMB|Asia\/Shanghai)\b/i },
  { region: 'MY', re: /\b(?:Malaysia|Kuala Lumpur|MYR|Asia\/Kuala_Lumpur)\b/i },
  { region: 'SA', re: /\b(?:Saudi Arabia|Riyadh|Jeddah|SAR|Asia\/Riyadh)\b/i },
  { region: 'AE', re: /\b(?:UAE|Dubai|Abu Dhabi|AED|Asia\/Dubai)\b/i },
  { region: 'EU', re: /\b(?:Germany|Berlin|Munich|France|Paris|Spain|Madrid|Italy|Rome|Netherlands|Amsterdam|EUR|Europe\/Berlin|Europe\/Paris)\b|€/i },
  { region: 'PK', re: /\b(?:Pakistan|Karachi|Lahore|Islamabad|PKR|Asia\/Karachi)\b/i },
  { region: 'NP', re: /\b(?:Nepal|Kathmandu|NPR|Asia\/Kathmandu)\b/i },
  { region: 'LK', re: /\b(?:Sri Lanka|Colombo|LKR|Asia\/Colombo)\b/i },
];

/**
 * Infers document-wide context from masked text and user options.
 * @param {string} masked
 * @param {{
 *   refDate?: string | Date,
 *   dateOrder?: 'auto' | 'dmy' | 'mdy' | 'ymd',
 *   numberFormat?: 'auto' | 'us' | 'eu' | 'in',
 *   defaultCurrency?: string,
 *   profile?: string,
 *   audiences?: string[],
 *   checkPast?: boolean,
 * }} [options]
 */
export function inferContext(masked, options = {}) {
  const refDate = parseRefDate(options.refDate);

  /** @type {Set<string>} */
  const regionHints = new Set();
  for (const rp of REGION_PATTERNS) {
    if (rp.re.test(masked)) regionHints.add(rp.region);
  }

  /** @type {Set<string>} */
  const explicitCurrencies = new Set();
  let m;
  ISO_CURRENCY_RE.lastIndex = 0;
  while ((m = ISO_CURRENCY_RE.exec(masked)) !== null) {
    explicitCurrencies.add(m[1]);
  }
  if (masked.includes('₹')) explicitCurrencies.add('INR');
  if (masked.includes('€')) explicitCurrencies.add('EUR');

  // Collect unambiguous DMY / MDY numeric date evidence
  /** @type {Array<{ index: number, raw: string, order: 'dmy' | 'mdy', a: number, b: number, y: number }>} */
  const dateOrderEvidence = [];
  const numDateRe = /(?<![A-Za-z0-9/.\-])(\d{1,2})([/.\-])(\d{1,2})\2(\d{4})(?![A-Za-z0-9/]|[.\-]\d)/g;
  while ((m = numDateRe.exec(masked)) !== null) {
    const a = Number(m[1]);
    const b = Number(m[3]);
    const y = Number(m[4]);
    if (y < 1900 || y > 2100) continue;
    if (a > 12 && a <= 31 && b >= 1 && b <= 12) {
      dateOrderEvidence.push({ index: m.index, raw: m[0], order: 'dmy', a, b, y });
    } else if (b > 12 && b <= 31 && a >= 1 && a <= 12) {
      dateOrderEvidence.push({ index: m.index, raw: m[0], order: 'mdy', a, b, y });
    }
  }

  const hasDmy = dateOrderEvidence.some((e) => e.order === 'dmy');
  const hasMdy = dateOrderEvidence.some((e) => e.order === 'mdy');
  const dateOrderConflict = hasDmy && hasMdy;

  /** @type {'dmy' | 'mdy' | 'mixed' | 'unknown'} */
  let inferredDateOrder = 'unknown';
  if (dateOrderConflict) inferredDateOrder = 'mixed';
  else if (hasDmy) inferredDateOrder = 'dmy';
  else if (hasMdy) inferredDateOrder = 'mdy';

  // Detect explicit prose dates by line (for anchoring timezone/DST checks)
  /** @type {Map<number, { year: number, month: number, day: number, index: number }>} */
  const lineDates = new Map();
  const lines = masked.split(/\r?\n/);
  /** @type {Array<{ year: number, month: number, day: number, line: number }>} */
  const allDates = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    // ISO date YYYY-MM-DD
    const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(line);
    if (iso) {
      const y = Number(iso[1]);
      const mo = Number(iso[2]);
      const d = Number(iso[3]);
      if (isValidDate(y, mo, d)) {
        const entry = { year: y, month: mo, day: d, index: iso.index };
        lineDates.set(lineNo, entry);
        allDates.push({ year: y, month: mo, day: d, line: lineNo });
        continue;
      }
    }
    // Month Day, Year (e.g. July 15, 2027)
    const mdy = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i.exec(line);
    if (mdy) {
      const mo = parseMonthName(mdy[1]);
      const d = Number(mdy[2]);
      const y = mdy[3] ? Number(mdy[3]) : refDate.year;
      if (mo && isValidDate(y, mo, d)) {
        lineDates.set(lineNo, { year: y, month: mo, day: d, index: mdy.index });
        allDates.push({ year: y, month: mo, day: d, line: lineNo });
        continue;
      }
    }
    // Day Month Year (e.g. 15 July 2027)
    const dmy = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?(?:,?\s+(\d{4}))?\b/i.exec(line);
    if (dmy) {
      const d = Number(dmy[1]);
      const mo = parseMonthName(dmy[2]);
      const y = dmy[3] ? Number(dmy[3]) : refDate.year;
      if (mo && isValidDate(y, mo, d)) {
        lineDates.set(lineNo, { year: y, month: mo, day: d, index: dmy.index });
        allDates.push({ year: y, month: mo, day: d, line: lineNo });
      }
    }
  }

  // Document-level single anchor fallback if document has one dominant date
  const docAnchorDate = allDates.length === 1 ? { year: allDates[0].year, month: allDates[0].month, day: allDates[0].day } : null;

  // Number separator style evidence
  /** @type {Array<{ index: number, raw: string, style: 'us' | 'eu' }>} */
  const numberStyleEvidence = [];
  const mixedNumRe = /(?<![A-Za-z0-9.,])(\d{1,3}(?:,\d{3})+\.\d+|\d{1,3}(?:\.\d{3})+,\d+)(?![A-Za-z0-9]|[.,]\d)/g;
  while ((m = mixedNumRe.exec(masked)) !== null) {
    const s = m[1];
    const style = s.lastIndexOf('.') > s.lastIndexOf(',') ? 'us' : 'eu';
    numberStyleEvidence.push({ index: m.index, raw: s, style });
  }
  const hasUsNum = numberStyleEvidence.some((e) => e.style === 'us');
  const hasEuNum = numberStyleEvidence.some((e) => e.style === 'eu');
  const numberStyleConflict = hasUsNum && hasEuNum;

  // Multi-region check: document mentions 2+ distinct timezone regions
  const tzRegionsMentioned = new Set();
  const tzAbbrevScan = /\b(EST|EDT|PST|PDT|CST|CDT|MST|MDT|IST|BST|GMT|UTC|CET|CEST|JST|SGT|AEST|AEDT|NZST|NZDT)\b/g;
  while ((m = tzAbbrevScan.exec(masked)) !== null) {
    tzRegionsMentioned.add(m[1]);
  }
  const isMultiRegion = regionHints.size >= 2 || tzRegionsMentioned.size >= 2;

  return {
    refDate,
    dateOrder: options.dateOrder ?? 'auto',
    numberFormat: options.numberFormat ?? 'auto',
    defaultCurrency: options.defaultCurrency ?? 'auto',
    profile: options.profile ?? 'balanced',
    audiences: options.audiences ?? ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'UTC'],
    checkPast: Boolean(options.checkPast),
    regionHints,
    explicitCurrencies,
    dateOrderEvidence,
    dateOrderConflict,
    inferredDateOrder,
    numberStyleEvidence,
    numberStyleConflict,
    inferredNumberStyle: numberStyleConflict ? 'mixed' : hasUsNum ? 'us' : hasEuNum ? 'eu' : 'unknown',
    isMultiRegion,
    lineDates,
    allDates,
    docAnchorDate,
    /**
     * Resolves the best anchor date for a given line number:
     * 1. Explicit date on same line
     * 2. Most recent explicit date on preceding line within 5 lines
     * 3. Document-wide single anchor date
     * 4. `null` if unknown
     * @param {number} lineNo
     */
    anchorDateForLine(lineNo) {
      const same = lineDates.get(lineNo);
      if (same) return { date: same, source: 'same-line' };
      for (let delta = 1; delta <= 5; delta++) {
        const prev = lineDates.get(lineNo - delta);
        if (prev) return { date: prev, source: 'nearby-line' };
      }
      if (docAnchorDate) return { date: docAnchorDate, source: 'document' };
      return null;
    },
  };
}
