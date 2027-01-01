/**
 * Unit ambiguity and parenthetical conversion verification rules (UNIT001–UNIT006).
 */

import { convertUnit, formatMeasure, SI_TO_IEC } from '../core/units.mjs';

const CONV_UNIT_PATTERN =
  '°\\s*[CFK]|km/h|kph|mph|m/s|KiB/s|MiB/s|KB/s|MB/s|GB/s|Mbps|kbps|Kbps|Gbps|bps|MBps|GBps|KiB|MiB|GiB|TiB|PiB|KB|kB|MB|GB|TB|PB|kcal|kJ|cal|Cal|tonnes?|short\\s+tons?|US\\s+gal|imp\\s+gal|gal|lbs?|oz|kg|mg|mm|cm|km|ft|in|yd|mi|mL|ml|L|J|B|m|g';

/** @param {any} input */
export function runUnitRules({ masked, emit }) {
  let m;

  // Track spans already flagged by UNIT006 so we don't also spam UNIT001/UNIT002 on the exact same parenthetical
  /** @type {Array<[number, number]>} */
  const conversionSpans = [];

  // --- UNIT006: Parenthetical unit conversion math error ---
  // Also catches throughput 8× errors like "100 Mbps (100 MB/s)"
  const convRe = new RegExp(
    `(?<![A-Za-z0-9])(\\d[\\d.,]*)\\s*(${CONV_UNIT_PATTERN})(?![A-Za-z])\\s*(?:\\(\\s*(?:≈|~|=|about|around|or)?\\s*|≈\\s*)(\\d[\\d.,]*)\\s*(${CONV_UNIT_PATTERN})(?![A-Za-z])`,
    'g'
  );
  while ((m = convRe.exec(masked)) !== null) {
    const rawVal1 = m[1];
    const u1 = m[2];
    const rawVal2 = m[3];
    const u2 = m[4];
    const v1 = Number(rawVal1.replace(/,/g, ''));
    const v2 = Number(rawVal2.replace(/,/g, ''));
    if (!Number.isFinite(v1) || !Number.isFinite(v2)) continue;

    // Skip single-letter 'm' when paired with something non-length (handled by convertUnit dimension check)
    const converted = convertUnit(v1, u1, u2);
    if (!converted) continue;

    conversionSpans.push([m.index, m.index + m[0].length]);
    const expected = converted.value;
    const isTemp = converted.dimension === 'temperature';
    const absErr = Math.abs(v2 - expected);
    const relErr = Math.abs(expected) > 1e-9 ? absErr / Math.abs(expected) : absErr;

    const failed = isTemp ? absErr > 1.0 : relErr > 0.025;
    if (failed) {
      const formatted = formatMeasure(expected);
      const val2Offset = m[0].lastIndexOf(rawVal2);
      const start2 = m.index + val2Offset;
      const end2 = start2 + rawVal2.length;
      const isRateError = converted.dimension === 'rate' && Math.abs(v2 / (expected || 1) - 8) < 0.25;
      emit({
        ruleId: isRateError ? 'UNIT002' : 'UNIT006',
        category: 'units',
        severity: 'error',
        start: start2,
        end: end2,
        message: isRateError
          ? `Bits-vs-bytes error (8× trap): ${rawVal1} ${u1} equals ${formatted} ${u2}, not ${rawVal2} ${u2}.`
          : `Unit conversion error: ${rawVal1} ${u1} equals ${formatted} ${u2}, not ${rawVal2} ${u2}.`,
        explanation: isRateError
          ? '1 byte = 8 bits, so Mbps to MB/s divides by 8.'
          : `Expected ≈ ${formatted} ${u2} (discrepancy: ${isTemp ? `${absErr.toFixed(1)}°` : `${(relErr * 100).toFixed(1)}%`}).`,
        suggestion: `Change "${rawVal2}" to "${formatted}".`,
        replacement: formatted,
        autoFixable: true,
        meta: { expected: formatted, actual: rawVal2, from: u1, to: u2 },
      });
    }
  }

  const insideConv = (idx) => conversionSpans.some(([s, e]) => idx >= s && idx < e);

  // --- UNIT001: SI vs IEC data-size ambiguity ---
  const dataRe = /(?<![A-Za-z0-9])(\d[\d.,]*)\s*(KB|MB|GB|TB|PB)(?![A-Za-z/])/g;
  while ((m = dataRe.exec(masked)) !== null) {
    if (insideConv(m.index)) continue;
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 28);
    if (/^\s*\(\s*[\d.,]+\s*(?:KiB|MiB|GiB|TiB|PiB)/i.test(after)) continue;
    const val = Number(m[1].replace(/,/g, ''));
    const unit = m[2];
    const iecUnit = /** @type {Record<string, string>} */ (SI_TO_IEC)[unit];
    if (!Number.isFinite(val) || !iecUnit) continue;
    const conv = convertUnit(val, unit, iecUnit);
    if (!conv) continue;
    const gapPct = ((val - conv.value) / val) * 100;
    emit({
      ruleId: 'UNIT001',
      category: 'units',
      severity: 'warning',
      start: m.index,
      end: m.index + m[0].length,
      message: `Decimal vs binary storage ambiguity: "${m[0]}" (${unit} = 1000^n vs ${iecUnit} = 1024^n).`,
      explanation: `${rawLabel(val, unit)} equals ${formatMeasure(conv.value)} ${iecUnit} — a ${gapPct.toFixed(2)}% difference.`,
      suggestion: `Clarify whether you mean ${val} ${unit} (SI) or ${val} ${iecUnit} (binary), e.g., "${m[0]} (${formatMeasure(conv.value)} ${iecUnit})".`,
      autoFixable: false,
    });
  }

  // --- UNIT002: Lowercase ambiguous data/throughput units (mb, gb, tb, mb/s, mbps) ---
  const lowerDataRe = /(?<![A-Za-z0-9])(\d[\d.,]*)\s*(mb\/s|gb\/s|kb\/s|mb|gb|tb|kb)(?![A-Za-z/])/g;
  while ((m = lowerDataRe.exec(masked)) !== null) {
    const unit = m[2];
    // Lowercase "mb" is especially notorious (megabit vs megabyte vs millibar)
    emit({
      ruleId: 'UNIT002',
      category: 'units',
      severity: 'warning',
      start: m.index,
      end: m.index + m[0].length,
      message: `Ambiguous lowercase data unit "${m[0]}".`,
      explanation: 'Lowercase "b" denotes bits while uppercase "B" denotes bytes (an 8× difference). "mb" can also mean millibar.',
      suggestion: unit.includes('/s')
        ? 'Use uppercase "MB/s" (bytes/s) or "Mbps" (bits/s).'
        : 'Use "MB"/"GB"/"TB" (or IEC "MiB"/"GiB"/"TiB") for bytes, or "Mb"/"Gb" for bits.',
      autoFixable: false,
    });
  }

  // --- UNIT003: US Customary vs Imperial unit divergence ---
  const impRe = /(?<![A-Za-z0-9])(\d[\d.,]*)\s*(gal(?:lons?)?|pt|pints?|fl\.?\s*oz|mpg|tons?)(?![A-Za-z])/gi;
  while ((m = impRe.exec(masked)) !== null) {
    const unit = m[2].toLowerCase();
    const before = masked.slice(Math.max(0, m.index - 14), m.index);
    if (/\b(?:metric|short|long|us|u\.s\.|uk|u\.k\.|imperial|imp\.?)\s*$/i.test(before)) continue;
    // Also skip if immediately preceded by number-unit pair like "20 US gal"
    const raw = m[0];
    if (/\b(?:us|imp|metric|short|long)\s+/i.test(raw)) continue;
    const isTon = unit.startsWith('ton');
    const isGal = unit.startsWith('gal');
    const isMpg = unit === 'mpg';
    const explanation = isGal
      ? 'US gallon (3.785 L) vs Imperial/UK gallon (4.546 L) differ by 20.1%.'
      : isTon
      ? 'US short ton (907.2 kg), metric tonne (1,000 kg), and Imperial long ton (1,016 kg) differ by up to 12%.'
      : isMpg
      ? 'US mpg and UK/Imperial mpg differ by 20.1%.'
      : 'US and Imperial fluid/volume measures differ by ~20%.';
    emit({
      ruleId: 'UNIT003',
      category: 'units',
      severity: 'warning',
      start: m.index,
      end: m.index + raw.length,
      message: `Ambiguous unit "${m[2]}" in "${raw}" (US vs Imperial${isTon ? ' vs metric' : ''}).`,
      explanation,
      suggestion: isTon
        ? 'Specify "metric tonne (t)", "US short ton", or "Imperial long ton".'
        : `Prefix with "US" or "Imperial" (or include metric equivalent).`,
      autoFixable: false,
    });
  }

  // --- UNIT004: Small cal vs food kcal (1000× trap) ---
  const calRe = /(?<![A-Za-z0-9])(\d[\d.,]*)\s*(cal(?:ories?)?)\b/g;
  while ((m = calRe.exec(masked)) !== null) {
    const val = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(val) || val < 10) continue;
    emit({
      ruleId: 'UNIT004',
      category: 'units',
      severity: 'warning',
      start: m.index,
      end: m.index + m[0].length,
      message: `Ambiguous energy unit "${m[0]}" (small cal vs food kcal).`,
      explanation: 'Scientific "cal" is 1/1,000 of a food Calorie ("kcal" / capitalized "Cal").',
      suggestion: 'Use "kcal" (or "kJ") for nutritional energy, or note "(small cal)" in lab contexts.',
      autoFixable: false,
    });
  }

  // --- UNIT005: Bare degree symbol without C/F/K ---
  const degRe = /(?<![A-Za-z0-9])(-?\d+(?:\.\d+)?)\s*°(?![CFKcfkA-Za-z0-9])/g;
  while ((m = degRe.exec(masked)) !== null) {
    const before = masked.slice(Math.max(0, m.index - 28), m.index);
    const after = masked.slice(m.index + m[0].length, m.index + m[0].length + 14);
    // Skip angles, compass headings, latitude/longitude
    if (/\b(?:angle|rotate|rotation|turn|heading|bearing|slope|tilt|azimuth|phase|lat(?:itude)?|lon(?:gitude)?|corner|arc|bend|pitch|roll|yaw)\b/i.test(before)) continue;
    if (/^\s*(?:[NSEW]\b|turn|angle|phase|arc|tilt|clockwise|counter)/i.test(after)) continue;
    emit({
      ruleId: 'UNIT005',
      category: 'units',
      severity: 'warning',
      start: m.index,
      end: m.index + m[0].length,
      message: `Bare degree value "${m[0]}" omits temperature scale (°C / °F / K).`,
      explanation: 'Without C, F, or K, temperatures such as 37° or 180° cannot be safely interpreted across regions.',
      suggestion: `Write "${m[1]}°C" or "${m[1]}°F" (or clarify if this is an angle).`,
      autoFixable: false,
    });
  }
}

/**
 * @param {number} val
 * @param {string} unit
 */
function rawLabel(val, unit) {
  return `${val} ${unit}`;
}
