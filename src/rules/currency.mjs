/**
 * Currency symbol and scale-system consistency rules (CUR001–CUR003).
 */

/** @param {any} input */
export function runCurrencyRules({ masked, ctx, emit }) {
  let m;

  // --- CUR002: Non-South-Asian currency symbol paired with Indian scale words ---
  const mismatchRe = /([$€£¥])\s*(\d[\d.,]*)\s*(lakhs?|lacs?|crores?|arab)\b/gi;
  while ((m = mismatchRe.exec(masked)) !== null) {
    const sym = m[1];
    emit({
      ruleId: 'CUR002',
      category: 'currency',
      severity: 'error',
      start: m.index,
      end: m.index + m[0].length,
      message: `Currency/scale mismatch: "${sym}" paired with Indian scale unit "${m[3]}".`,
      explanation: `Mixing "${sym}" with "${m[3]}" is usually a typo for ₹ (INR) or mixes two incompatible financial reporting conventions.`,
      suggestion: 'Use "₹" / "INR" with lakh/crore, or convert to million/billion with an explicit ISO currency code.',
      autoFixable: false,
    });
  }

  // --- CUR001: Ambiguous bare currency symbols ($ / ¥ / £) ---
  // Skip if document declares an unambiguous ISO code for that family
  const dollarCodes = ['USD', 'CAD', 'AUD', 'SGD', 'HKD', 'NZD', 'MXN', 'TWD'];
  const yenCodes = ['JPY', 'CNY'];
  const poundCodes = ['GBP', 'EGP', 'LBP'];
  const hasDollarCode =
    (ctx.defaultCurrency && dollarCodes.includes(ctx.defaultCurrency.toUpperCase())) ||
    dollarCodes.some((c) => ctx.explicitCurrencies.has(c));
  const hasYenCode =
    (ctx.defaultCurrency && yenCodes.includes(ctx.defaultCurrency.toUpperCase())) ||
    yenCodes.some((c) => ctx.explicitCurrencies.has(c));
  const hasPoundCode =
    (ctx.defaultCurrency && poundCodes.includes(ctx.defaultCurrency.toUpperCase())) ||
    poundCodes.some((c) => ctx.explicitCurrencies.has(c));

  const symRe = /(?<![A-Za-z])([$¥£])\s*(\d[\d.,]*)/g;
  while ((m = symRe.exec(masked)) !== null) {
    const sym = m[1];
    // Skip shell/template prefixes like ${var}
    if (m.index > 0 && masked[m.index - 1] === '\\') continue;
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 20);
    // Skip if already followed by ISO code like "$500 USD"
    if (/^\s*(?:[A-Za-z]+\s+)?(USD|CAD|AUD|SGD|HKD|NZD|MXN|JPY|CNY|RMB|GBP|EGP)\b/i.test(after)) continue;
    // Skip if prefixed with country letter (US$, C$, A$, S$, HK$, NZ$, R$)
    const before = masked.slice(Math.max(0, m.index - 3), m.index);
    if (/(?:US|CA|AU|SG|HK|NZ|MX|NT|C|A|S|R)$/i.test(before)) continue;
    // Skip if CUR002 already fires on "$5 crore"
    if (/^\s*(?:lakhs?|lacs?|crores?|arab)\b/i.test(after)) continue;

    if (sym === '$' && !hasDollarCode) {
      emit({
        ruleId: 'CUR001',
        category: 'currency',
        severity: 'warning',
        start: m.index,
        end: m.index + m[0].length,
        message: `Ambiguous currency symbol "${sym}" in "${m[0]}".`,
        explanation: '"$" is used by USD, CAD, AUD, SGD, HKD, NZD, MXN, and others with materially different exchange rates.',
        suggestion: 'Add an ISO 4217 code (e.g., USD, CAD, AUD) at least once in the document.',
        candidates: ['USD', 'CAD', 'AUD', 'SGD', 'HKD', 'NZD', 'MXN'],
        autoFixable: false,
      });
    } else if (sym === '¥' && !hasYenCode) {
      emit({
        ruleId: 'CUR001',
        category: 'currency',
        severity: 'warning',
        start: m.index,
        end: m.index + m[0].length,
        message: `Ambiguous currency symbol "¥" in "${m[0]}" (JPY vs CNY).`,
        explanation: 'Japanese Yen (JPY) and Chinese Yuan Renminbi (CNY) share the "¥" symbol despite ~20× value difference.',
        suggestion: 'Specify JPY or CNY explicitly.',
        candidates: ['JPY', 'CNY'],
        autoFixable: false,
      });
    } else if (sym === '£' && !hasPoundCode) {
      emit({
        ruleId: 'CUR001',
        category: 'currency',
        severity: 'warning',
        start: m.index,
        end: m.index + m[0].length,
        message: `Ambiguous currency symbol "£" in "${m[0]}".`,
        explanation: '"£" denotes GBP (British Pound), EGP (Egyptian Pound), LBP, and others.',
        suggestion: 'Specify GBP (or the relevant ISO 4217 code).',
        candidates: ['GBP', 'EGP', 'LBP'],
        autoFixable: false,
      });
    }
  }

  // --- CUR003: Ambiguous "Rs." / "Re." currency abbreviation ---
  const rupeeCodes = ['INR', 'PKR', 'NPR', 'LKR'];
  const hasRupeeCode =
    (ctx.defaultCurrency && rupeeCodes.includes(ctx.defaultCurrency.toUpperCase())) ||
    rupeeCodes.some((c) => ctx.explicitCurrencies.has(c));

  if (!hasRupeeCode) {
    const rsRe = /\b(Rs\.?|Re\.?)\s*(\d[\d.,]*)/g;
    while ((m = rsRe.exec(masked)) !== null) {
      const hinted =
        ctx.regionHints.has('IN') ? 'INR' :
        ctx.regionHints.has('PK') ? 'PKR' :
        ctx.regionHints.has('NP') ? 'NPR' :
        ctx.regionHints.has('LK') ? 'LKR' : null;
      emit({
        ruleId: 'CUR003',
        category: 'currency',
        severity: 'warning',
        start: m.index,
        end: m.index + m[0].length,
        message: `Ambiguous abbreviation "${m[1]}" in "${m[0]}" (INR, PKR, NPR, LKR, etc.).`,
        explanation: hinted
          ? `Context suggests ${hinted}, but external readers outside South Asia may not know which rupee is meant.`
          : '"Rs." is shared by India, Pakistan, Nepal, Sri Lanka, Mauritius, and Seychelles.',
        suggestion: hinted ? `Use "${hinted} ${m[2]}"${hinted === 'INR' ? ` (₹${m[2]})` : ''}.` : 'Use an explicit ISO 4217 code (INR, PKR, NPR, or LKR).',
        candidates: ['INR', 'PKR', 'NPR', 'LKR'],
        autoFixable: false,
      });
    }
  }
}
