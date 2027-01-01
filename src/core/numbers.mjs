/**
 * Number grouping, Indian/International scale words, and arithmetic helpers.
 */

/** @type {Record<string, { value: number, system: 'indian' | 'intl', label: string }>} */
export const SCALE_WORDS = {
  thousand: { value: 1e3, system: 'intl', label: 'thousand' },
  k: { value: 1e3, system: 'intl', label: 'thousand' },
  lakh: { value: 1e5, system: 'indian', label: 'lakh' },
  lakhs: { value: 1e5, system: 'indian', label: 'lakh' },
  lac: { value: 1e5, system: 'indian', label: 'lakh' },
  lacs: { value: 1e5, system: 'indian', label: 'lakh' },
  million: { value: 1e6, system: 'intl', label: 'million' },
  mn: { value: 1e6, system: 'intl', label: 'million' },
  m: { value: 1e6, system: 'intl', label: 'million' },
  crore: { value: 1e7, system: 'indian', label: 'crore' },
  crores: { value: 1e7, system: 'indian', label: 'crore' },
  cr: { value: 1e7, system: 'indian', label: 'crore' },
  arab: { value: 1e9, system: 'indian', label: 'arab' },
  billion: { value: 1e9, system: 'intl', label: 'billion' },
  bn: { value: 1e9, system: 'intl', label: 'billion' },
  b: { value: 1e9, system: 'intl', label: 'billion' },
  trillion: { value: 1e12, system: 'intl', label: 'trillion' },
  tn: { value: 1e12, system: 'intl', label: 'trillion' },
  t: { value: 1e12, system: 'intl', label: 'trillion' },
};

/**
 * Classifies a formatted numeric token with grouping/decimal separators.
 * @param {string} raw e.g. "1,234.56", "1.234,56", "1,23,456", "1,234", "1.234"
 * @returns {{
 *   kind: 'us' | 'eu' | 'indian' | 'ambiguous-comma' | 'ambiguous-dot' | 'malformed' | 'plain',
 *   value: number | null,
 *   raw: string
 * }}
 */
export function classifyFormattedNumber(raw) {
  const s = raw.trim();
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (!hasComma && !hasDot) {
    return { kind: 'plain', value: Number(s), raw: s };
  }

  // Indian grouping: 1,23,456 or 12,34,56,789.50 (last group 3 digits, preceding groups 2 digits)
  if (/^\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d+)?$/.test(s)) {
    return { kind: 'indian', value: Number(s.replace(/,/g, '')), raw: s };
  }

  // Both comma and dot present
  if (hasComma && hasDot) {
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastDot > lastComma) {
      // US/UK style: 1,234.56
      if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(s)) {
        return { kind: 'us', value: Number(s.replace(/,/g, '')), raw: s };
      }
      return { kind: 'malformed', value: null, raw: s };
    }
    // EU style: 1.234,56
    if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(s)) {
      return { kind: 'eu', value: Number(s.replace(/\./g, '').replace(',', '.')), raw: s };
    }
    return { kind: 'malformed', value: null, raw: s };
  }

  // Only comma(s)
  if (hasComma) {
    const parts = s.split(',');
    if (parts.length > 2) {
      if (/^\d{1,3}(?:,\d{3})+$/.test(s)) {
        return { kind: 'us', value: Number(s.replace(/,/g, '')), raw: s };
      }
      return { kind: 'malformed', value: null, raw: s };
    }
    // Single comma: 1,234 is ambiguous (1234 vs 1.234); 1,50 is EU decimal comma
    const [left, right] = parts;
    if (right.length === 3 && left.length >= 1 && left.length <= 3) {
      return { kind: 'ambiguous-comma', value: Number(s.replace(',', '')), raw: s };
    }
    if (right.length === 1 || right.length === 2 || right.length >= 4) {
      return { kind: 'eu', value: Number(`${left}.${right}`), raw: s };
    }
    return { kind: 'malformed', value: null, raw: s };
  }

  // Only dot(s)
  const parts = s.split('.');
  if (parts.length > 2) {
    // 1.234.567 -> EU thousands (semver is already masked earlier)
    if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
      return { kind: 'eu', value: Number(s.replace(/\./g, '')), raw: s };
    }
    return { kind: 'malformed', value: null, raw: s };
  }
  const [left, right] = parts;
  if (right.length === 3 && left.length >= 1 && left.length <= 3 && left !== '0') {
    return { kind: 'ambiguous-dot', value: Number(s), raw: s };
  }
  return { kind: 'plain', value: Number(s), raw: s };
}

/**
 * Formats a number in clean international notation (e.g., 1,250,000).
 * @param {number} n
 * @param {number} [maxDecimals=4]
 */
export function formatIntl(n, maxDecimals = 4) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: maxDecimals,
  }).format(n);
}

/**
 * Formats a number in clean Indian grouping (e.g., 12,50,000).
 * @param {number} n
 * @param {number} [maxDecimals=4]
 */
export function formatIndian(n, maxDecimals = 4) {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: maxDecimals,
  }).format(n);
}

/**
 * Produces both international and Indian human-readable scale summaries.
 * @param {number} value
 */
export function describeScale(value) {
  const abs = Math.abs(value);
  const intl =
    abs >= 1e12 ? `${formatIntl(value / 1e12, 3)} trillion` :
    abs >= 1e9 ? `${formatIntl(value / 1e9, 3)} billion` :
    abs >= 1e6 ? `${formatIntl(value / 1e6, 3)} million` :
    abs >= 1e3 ? `${formatIntl(value / 1e3, 3)} thousand` :
    formatIntl(value, 3);

  const indian =
    abs >= 1e7 ? `${formatIntl(value / 1e7, 3)} crore` :
    abs >= 1e5 ? `${formatIntl(value / 1e5, 3)} lakh` :
    formatIndian(value, 3);

  return {
    value,
    exactIntl: formatIntl(value, 4),
    exactIndian: formatIndian(value, 4),
    intlShort: intl,
    indianShort: indian,
  };
}

/**
 * Parses a number + optional scale word (e.g. "12.5 lakh", "1.5M", "1,000,000").
 * @param {string} numRaw
 * @param {string} [scaleRaw]
 */
export function parseNumberWithScale(numRaw, scaleRaw) {
  const cleaned = numRaw.replace(/,/g, '').trim();
  const base = Number(cleaned);
  if (!Number.isFinite(base)) return null;
  if (!scaleRaw) return { value: base, scale: null };
  const key = scaleRaw.toLowerCase().replace(/\.$/, '');
  const info = SCALE_WORDS[key];
  if (!info) return null;
  return { value: base * info.value, scale: info };
}

/**
 * Converts a natural-language numeric expression like "12.5 lakh" or "1.5 crore" or "3.2M".
 * @param {string} expr
 */
export function convertNumberExpr(expr) {
  const m = /^\s*([+-]?\d[\d.,]*)\s*([A-Za-z]+)?\s*$/.exec(expr);
  if (!m) return null;
  const info = classifyFormattedNumber(m[1].replace(/^[+-]/, ''));
  const sign = m[1].startsWith('-') ? -1 : 1;
  const base = info.value;
  if (base === null || !Number.isFinite(base)) return null;
  if (!m[2]) return describeScale(sign * base);
  const scale = SCALE_WORDS[m[2].toLowerCase()];
  if (!scale) return null;
  return describeScale(sign * base * scale.value);
}
