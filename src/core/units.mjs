/**
 * Unit conversion tables and parenthetical verification helpers.
 * Covers SI vs IEC data sizes, bits vs bytes throughput, US vs Imperial vs Metric
 * volume/mass/economy, temperature, and energy (cal/kcal).
 */

/** @typedef {{ dimension: string, toBase: number, label: string, canonical: string, system?: string }} UnitDef */

/** @type {Record<string, UnitDef>} */
export const UNITS = {
  // Length (base: meter)
  mm: { dimension: 'length', toBase: 0.001, label: 'millimeters', canonical: 'mm' },
  cm: { dimension: 'length', toBase: 0.01, label: 'centimeters', canonical: 'cm' },
  m: { dimension: 'length', toBase: 1, label: 'meters', canonical: 'm' },
  km: { dimension: 'length', toBase: 1000, label: 'kilometers', canonical: 'km' },
  in: { dimension: 'length', toBase: 0.0254, label: 'inches', canonical: 'in' },
  ft: { dimension: 'length', toBase: 0.3048, label: 'feet', canonical: 'ft' },
  yd: { dimension: 'length', toBase: 0.9144, label: 'yards', canonical: 'yd' },
  mi: { dimension: 'length', toBase: 1609.344, label: 'miles', canonical: 'mi' },

  // Mass (base: gram)
  mg: { dimension: 'mass', toBase: 0.001, label: 'milligrams', canonical: 'mg' },
  g: { dimension: 'mass', toBase: 1, label: 'grams', canonical: 'g' },
  kg: { dimension: 'mass', toBase: 1000, label: 'kilograms', canonical: 'kg' },
  lb: { dimension: 'mass', toBase: 453.59237, label: 'pounds', canonical: 'lb' },
  lbs: { dimension: 'mass', toBase: 453.59237, label: 'pounds', canonical: 'lb' },
  oz: { dimension: 'mass', toBase: 28.349523125, label: 'avoirdupois ounces', canonical: 'oz' },
  tonne: { dimension: 'mass', toBase: 1e6, label: 'metric tonnes', canonical: 't', system: 'metric' },
  tonnes: { dimension: 'mass', toBase: 1e6, label: 'metric tonnes', canonical: 't', system: 'metric' },
  ton: { dimension: 'mass', toBase: 907184.74, label: 'US short ton (ambiguous)', canonical: 'short ton', system: 'us' },

  // Volume (base: liter)
  ml: { dimension: 'volume', toBase: 0.001, label: 'milliliters', canonical: 'mL' },
  mL: { dimension: 'volume', toBase: 0.001, label: 'milliliters', canonical: 'mL' },
  L: { dimension: 'volume', toBase: 1, label: 'liters', canonical: 'L' },
  l: { dimension: 'volume', toBase: 1, label: 'liters', canonical: 'L' },
  gal: { dimension: 'volume', toBase: 3.785411784, label: 'US gallon', canonical: 'US gal', system: 'us' },
  'us gal': { dimension: 'volume', toBase: 3.785411784, label: 'US gallon', canonical: 'US gal', system: 'us' },
  'imp gal': { dimension: 'volume', toBase: 4.54609, label: 'Imperial gallon', canonical: 'imp gal', system: 'imperial' },

  // Data size (base: byte)
  B: { dimension: 'data', toBase: 1, label: 'bytes', canonical: 'B' },
  KB: { dimension: 'data', toBase: 1e3, label: 'kilobytes (SI, 10^3)', canonical: 'KB', system: 'si' },
  kB: { dimension: 'data', toBase: 1e3, label: 'kilobytes (SI, 10^3)', canonical: 'kB', system: 'si' },
  MB: { dimension: 'data', toBase: 1e6, label: 'megabytes (SI, 10^6)', canonical: 'MB', system: 'si' },
  GB: { dimension: 'data', toBase: 1e9, label: 'gigabytes (SI, 10^9)', canonical: 'GB', system: 'si' },
  TB: { dimension: 'data', toBase: 1e12, label: 'terabytes (SI, 10^12)', canonical: 'TB', system: 'si' },
  PB: { dimension: 'data', toBase: 1e15, label: 'petabytes (SI, 10^15)', canonical: 'PB', system: 'si' },
  KiB: { dimension: 'data', toBase: 1024, label: 'kibibytes (IEC, 2^10)', canonical: 'KiB', system: 'iec' },
  MiB: { dimension: 'data', toBase: 1024 ** 2, label: 'mebibytes (IEC, 2^20)', canonical: 'MiB', system: 'iec' },
  GiB: { dimension: 'data', toBase: 1024 ** 3, label: 'gibibytes (IEC, 2^30)', canonical: 'GiB', system: 'iec' },
  TiB: { dimension: 'data', toBase: 1024 ** 4, label: 'tebibytes (IEC, 2^40)', canonical: 'TiB', system: 'iec' },
  PiB: { dimension: 'data', toBase: 1024 ** 5, label: 'pebibytes (IEC, 2^50)', canonical: 'PiB', system: 'iec' },

  // Data throughput (base: bits per second)
  bps: { dimension: 'rate', toBase: 1, label: 'bits/s', canonical: 'bps' },
  kbps: { dimension: 'rate', toBase: 1e3, label: 'kilobits/s', canonical: 'kbps' },
  Kbps: { dimension: 'rate', toBase: 1e3, label: 'kilobits/s', canonical: 'kbps' },
  Mbps: { dimension: 'rate', toBase: 1e6, label: 'megabits/s', canonical: 'Mbps' },
  Gbps: { dimension: 'rate', toBase: 1e9, label: 'gigabits/s', canonical: 'Gbps' },
  'KB/s': { dimension: 'rate', toBase: 8e3, label: 'kilobytes/s', canonical: 'KB/s' },
  'MB/s': { dimension: 'rate', toBase: 8e6, label: 'megabytes/s', canonical: 'MB/s' },
  'GB/s': { dimension: 'rate', toBase: 8e9, label: 'gigabytes/s', canonical: 'GB/s' },
  MBps: { dimension: 'rate', toBase: 8e6, label: 'megabytes/s', canonical: 'MB/s' },
  GBps: { dimension: 'rate', toBase: 8e9, label: 'gigabytes/s', canonical: 'GB/s' },
  'KiB/s': { dimension: 'rate', toBase: 8 * 1024, label: 'kibibytes/s', canonical: 'KiB/s' },
  'MiB/s': { dimension: 'rate', toBase: 8 * 1024 ** 2, label: 'mebibytes/s', canonical: 'MiB/s' },

  // Energy (base: joule)
  J: { dimension: 'energy', toBase: 1, label: 'joules', canonical: 'J' },
  kJ: { dimension: 'energy', toBase: 1000, label: 'kilojoules', canonical: 'kJ' },
  cal: { dimension: 'energy', toBase: 4.184, label: 'small calories (thermochemical)', canonical: 'cal' },
  kcal: { dimension: 'energy', toBase: 4184, label: 'kilocalories (food Calories)', canonical: 'kcal' },
  Cal: { dimension: 'energy', toBase: 4184, label: 'food Calories (kcal)', canonical: 'kcal' },

  // Speed (base: m/s)
  'km/h': { dimension: 'speed', toBase: 1 / 3.6, label: 'km/h', canonical: 'km/h' },
  kph: { dimension: 'speed', toBase: 1 / 3.6, label: 'km/h', canonical: 'km/h' },
  mph: { dimension: 'speed', toBase: 0.44704, label: 'mph', canonical: 'mph' },
  'm/s': { dimension: 'speed', toBase: 1, label: 'm/s', canonical: 'm/s' },
};

/**
 * Normalizes unit tokens while keeping case-sensitive distinctions
 * (`MB` vs `Mb` vs `MBps` vs `Mbps`, `Cal` vs `cal`, `m` vs `M`).
 * @param {string} raw
 * @returns {string | null}
 */
export function resolveUnitKey(raw) {
  const s = raw.trim().replace(/^°\s*/, 'deg');
  if (s === 'degC' || s === 'C') return '°C';
  if (s === 'degF' || s === 'F') return '°F';
  if (s === 'degK' || s === 'K') return 'K';
  if (Object.hasOwn(UNITS, s)) return s;
  const lower = s.toLowerCase().replace(/\s+/g, ' ');
  if (Object.hasOwn(UNITS, lower)) return lower;
  if (lower === 'miles' || lower === 'mile') return 'mi';
  if (lower === 'kilometers' || lower === 'kilometer' || lower === 'kilometres') return 'km';
  if (lower === 'meters' || lower === 'meter' || lower === 'metres') return 'm';
  if (lower === 'feet' || lower === 'foot') return 'ft';
  if (lower === 'inches' || lower === 'inch') return 'in';
  if (lower === 'pounds' || lower === 'pound') return 'lb';
  if (lower === 'ounces' || lower === 'ounce') return 'oz';
  if (lower === 'gallons' || lower === 'gallon') return 'gal';
  if (lower === 'liters' || lower === 'liter' || lower === 'litres' || lower === 'litre') return 'L';
  if (lower === 'kilograms' || lower === 'kilogram') return 'kg';
  if (lower === 'grams' || lower === 'gram') return 'g';
  if (lower === 'mb/sec') return 'MB/s';
  if (lower === 'kb/sec') return 'KB/s';
  if (lower === 'gb/sec') return 'GB/s';
  if (lower === 'mbps') return 'Mbps';
  if (lower === 'kbps') return 'kbps';
  if (lower === 'gbps') return 'Gbps';
  return null;
}

/**
 * Converts a numeric value between two compatible units (including temperature).
 * Returns null if units are unknown or incompatible dimensions.
 *
 * @param {number} value
 * @param {string} fromRaw
 * @param {string} toRaw
 * @returns {{ value: number, from: string, to: string, dimension: string } | null}
 */
export function convertUnit(value, fromRaw, toRaw) {
  const from = resolveUnitKey(fromRaw);
  const to = resolveUnitKey(toRaw);
  if (!from || !to) return null;

  // Temperature
  const isTemp = (u) => u === '°C' || u === '°F' || u === 'K';
  if (isTemp(from) && isTemp(to)) {
    const celsius =
      from === '°C' ? value :
      from === '°F' ? (value - 32) * (5 / 9) :
      value - 273.15;
    const out =
      to === '°C' ? celsius :
      to === '°F' ? celsius * (9 / 5) + 32 :
      celsius + 273.15;
    return { value: out, from, to, dimension: 'temperature' };
  }

  const fromDef = UNITS[from];
  const toDef = UNITS[to];
  if (!fromDef || !toDef || fromDef.dimension !== toDef.dimension) return null;
  const out = (value * fromDef.toBase) / toDef.toBase;
  return { value: out, from: fromDef.canonical, to: toDef.canonical, dimension: fromDef.dimension };
}

/**
 * SI -> IEC counterpart mapping for divergence annotations.
 */
export const SI_TO_IEC = {
  KB: 'KiB',
  MB: 'MiB',
  GB: 'GiB',
  TB: 'TiB',
  PB: 'PiB',
};

/**
 * Formats a unit conversion result cleanly.
 * @param {number} n
 */
export function formatMeasure(n) {
  const abs = Math.abs(n);
  if (abs === 0) return '0';
  if (abs >= 1000) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
  if (abs >= 1) return Number(n.toFixed(2)).toString();
  return Number(n.toPrecision(3)).toString();
}
