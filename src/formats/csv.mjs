/**
 * RFC 4180 CSV / TSV silent-corruption & ambiguity auditor (CSV001–CSV007).
 * Detects:
 * - Mixed DMY/MDY dates within the same column (CSV001)
 * - Ambiguous all-<=12 date columns (CSV002)
 * - Mixed US/EU number separators within a column (CSV003)
 * - Leading-zero identifiers at risk of Excel stripping (CSV004)
 * - Integers exceeding IEEE-754 safe precision / Excel 15-digit limit (CSV005)
 * - Spreadsheet auto-coercion traps: gene names (MARCH1, SEPT2, DEC10), short
 *   fractions (1-2, 3/4), and formula-injection prefixes (=, +, -, @) (CSV006)
 * - Structural/encoding hygiene: ragged rows, BOM, mixed line endings,
 *   non-breaking spaces, zero-width chars, suspected UTF-8/CP1252 mojibake (CSV007)
 */

import { summarizeDiagnostics } from '../core/diagnostics.mjs';
import { classifyFormattedNumber } from '../core/numbers.mjs';

const GENE_DATE_TRAP_RE = /^(?:DEC|DEC1|MARCH|MAR|SEPT|SEP|OCT|NOV|APR|MAY|JUN|JUL|AUG|JAN|FEB)-?\d{1,2}$/i;
const SHORT_DATE_COERCE_RE = /^(?:[1-9]|1[0-2])[-/](?:[1-9]|[12]\d|3[01])$/;
const MOJIBAKE_RE = /(?:Ã©|Ã¨|Ãª|Ã±|Ã¶|Ã¼|Ã¢|Ã£|Ã§|â€™|â€œ|â€|â€“|â€”|â‚¹|â‚¬|Â )/;

/**
 * Parses CSV or TSV text following RFC 4180 (handles quoted fields, escaped `""`,
 * embedded newlines, CRLF/LF/CR).
 * @param {string} raw
 * @param {string} [delimiter=',']
 * @returns {Array<{ line: number, fields: string[] }>}
 */
export function parseCsv(raw, delimiter = ',') {
  const text = raw.replace(/^\uFEFF/, '');
  /** @type {Array<{ line: number, fields: string[] }>} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line++;
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      row.push(field);
      field = '';
      if (!(row.length === 1 && row[0] === '')) {
        rows.push({ line: rowStartLine, fields: row });
      }
      row = [];
      if (ch === '\r' && text[i + 1] === '\n') i++;
      line++;
      rowStartLine = line;
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push({ line: rowStartLine, fields: row });
  }
  return rows;
}

/**
 * Audits CSV/TSV content for silent data-corruption and ambiguity hazards.
 * @param {string} raw
 * @param {{ filename?: string, delimiter?: string }} [options]
 */
export function lintCsv(raw, options = {}) {
  const filename = options.filename ?? '<data.csv>';
  const delimiter = options.delimiter ?? (/\.tsv$/i.test(filename) ? '\t' : ',');

  /** @type {Array<any>} */
  const diagnostics = [];
  /** @param {any} d */
  const emit = (d) => {
    diagnostics.push({
      ruleId: d.ruleId,
      category: 'csv',
      severity: d.severity,
      start: 0,
      end: 0,
      line: d.line ?? 1,
      column: d.column ?? 1,
      endLine: d.line ?? 1,
      endColumn: (d.raw ?? '').length + 1,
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

  // --- CSV007: BOM, mixed line endings, invisible Unicode, mojibake ---
  if (raw.charCodeAt(0) === 0xfeff) {
    emit({
      ruleId: 'CSV007',
      severity: 'warning',
      line: 1,
      raw: 'BOM (U+FEFF)',
      message: 'File begins with a UTF-8 BOM (U+FEFF), which corrupts the first column header in naive parsers.',
      suggestion: 'Save as UTF-8 without BOM.',
    });
  }
  const hasCrlf = /\r\n/.test(raw);
  const hasBareLf = /(^|[^\r])\n/.test(raw);
  if (hasCrlf && hasBareLf) {
    emit({
      ruleId: 'CSV007',
      severity: 'warning',
      line: 1,
      raw: 'CRLF + LF',
      message: 'Mixed CRLF and LF line endings detected.',
      suggestion: 'Normalize uniformly to LF (or CRLF for Windows legacy tooling).',
    });
  }
  if (/[\u00A0\u200B\u200C\u200D\u2060]/.test(raw)) {
    emit({
      ruleId: 'CSV007',
      severity: 'warning',
      line: 1,
      raw: 'invisible-unicode',
      message: 'Contains non-breaking spaces (U+00A0) or zero-width characters, which silently break joins and numeric parsing.',
      suggestion: 'Replace U+00A0 with ASCII spaces and strip zero-width characters.',
    });
  }
  const mojMatch = MOJIBAKE_RE.exec(raw);
  if (mojMatch) {
    const lineNo = raw.slice(0, mojMatch.index).split(/\r?\n/).length;
    emit({
      ruleId: 'CSV007',
      severity: 'warning',
      line: lineNo,
      raw: mojMatch[0],
      message: `Suspected UTF-8/Windows-1252 mojibake sequence "${mojMatch[0]}".`,
      explanation: 'Text was likely double-encoded or opened with the wrong character encoding (corrupting €, ₹, é, smart quotes, dashes).',
      suggestion: 'Re-export from source as UTF-8.',
    });
  }

  const rows = parseCsv(raw, delimiter);
  if (rows.length === 0) {
    const summary = summarizeDiagnostics(diagnostics);
    return { filename, format: 'csv', rowCount: 0, columnCount: 0, columns: [], ...summary, diagnostics };
  }

  const header = rows[0].fields;
  const colCount = header.length;
  const dataRows = rows.slice(1);

  // Ragged rows check (CSV007)
  let raggedCount = 0;
  for (const r of dataRows) {
    if (r.fields.length !== colCount) {
      raggedCount++;
      if (raggedCount <= 3) {
        emit({
          ruleId: 'CSV007',
          severity: 'error',
          line: r.line,
          raw: `expected ${colCount} columns, got ${r.fields.length}`,
          message: `Ragged CSV row at line ${r.line}: expected ${colCount} columns, found ${r.fields.length}.`,
          suggestion: 'Check for unescaped delimiters, missing commas, or unclosed quotes.',
        });
      }
    }
  }

  /** @type {Array<{ name: string, index: number, issues: string[] }>} */
  const columnReports = [];

  for (let c = 0; c < colCount; c++) {
    const colName = header[c]?.trim() || `col_${c + 1}`;
    const issues = [];

    /** @type {Array<{ line: number, val: string }>} */
    const dmySamples = [];
    /** @type {Array<{ line: number, val: string }>} */
    const mdySamples = [];
    /** @type {Array<{ line: number, val: string }>} */
    const ambigDateSamples = [];
    /** @type {Array<{ line: number, val: string }>} */
    const usNumSamples = [];
    /** @type {Array<{ line: number, val: string }>} */
    const euNumSamples = [];
    /** @type {Array<{ line: number, val: string }>} */
    const leadingZeroSamples = [];
    /** @type {Array<{ line: number, val: string }>} */
    const bigIntSamples = [];
    /** @type {Array<{ line: number, val: string, kind: string }>} */
    const coercionSamples = [];

    for (const r of dataRows) {
      const val = (r.fields[c] ?? '').trim();
      if (!val) continue;

      // Formula injection trap
      if (/^[=+\-@\t\r]/.test(val) && !/^[+-]\d+(?:[.,]\d+)?$/.test(val)) {
        coercionSamples.push({ line: r.line, val, kind: 'formula' });
      }

      // Date checks: DD/MM/YYYY or MM/DD/YYYY
      const dm = /^(\d{1,2})([/.\-])(\d{1,2})\2(\d{4})$/.exec(val);
      if (dm) {
        const a = Number(dm[1]);
        const b = Number(dm[3]);
        if (a > 12 && a <= 31 && b >= 1 && b <= 12) dmySamples.push({ line: r.line, val });
        else if (b > 12 && b <= 31 && a >= 1 && a <= 12) mdySamples.push({ line: r.line, val });
        else if (a >= 1 && a <= 12 && b >= 1 && b <= 12 && a !== b) ambigDateSamples.push({ line: r.line, val });
      }

      // Number separator check (skip pure dates already matched)
      if (!dm && /^\d[\d.,]*\d$/.test(val)) {
        const cls = classifyFormattedNumber(val);
        if (cls.kind === 'us' || cls.kind === 'indian') usNumSamples.push({ line: r.line, val });
        else if (cls.kind === 'eu') euNumSamples.push({ line: r.line, val });
      }

      // Leading-zero digit string (ZIP, PIN, phone, ID)
      if (/^0\d{2,}$/.test(val)) {
        leadingZeroSamples.push({ line: r.line, val });
      }

      // Pure integer exceeding IEEE-754 MAX_SAFE_INTEGER / Excel 15-digit precision
      if (/^\d{16,}$/.test(val)) {
        bigIntSamples.push({ line: r.line, val });
      }

      // Gene name / Excel month-day coercion trap (e.g., MARCH1, SEPT2, DEC10, 1-2)
      if (GENE_DATE_TRAP_RE.test(val)) {
        coercionSamples.push({ line: r.line, val, kind: 'gene-date' });
      } else if (SHORT_DATE_COERCE_RE.test(val)) {
        coercionSamples.push({ line: r.line, val, kind: 'short-date' });
      }
    }

    if (dmySamples.length > 0 && mdySamples.length > 0) {
      issues.push('CSV001');
      emit({
        ruleId: 'CSV001',
        severity: 'error',
        line: mdySamples[0].line,
        column: c + 1,
        raw: `${dmySamples[0].val} vs ${mdySamples[0].val}`,
        message: `Column "${colName}" mixes DD/MM (${dmySamples[0].val}) and MM/DD (${mdySamples[0].val}) dates.`,
        explanation: 'Ambiguous rows (where both values are <= 12) cannot be safely recovered without source metadata.',
        suggestion: 'Export the entire column in ISO 8601 format (YYYY-MM-DD).',
        meta: { column: colName },
      });
    } else if (dmySamples.length === 0 && mdySamples.length === 0 && ambigDateSamples.length > 0) {
      issues.push('CSV002');
      emit({
        ruleId: 'CSV002',
        severity: 'warning',
        line: ambigDateSamples[0].line,
        column: c + 1,
        raw: ambigDateSamples[0].val,
        message: `Column "${colName}" has ${ambigDateSamples.length} ambiguous date value(s) (e.g., "${ambigDateSamples[0].val}") with no rows proving DMY vs MDY.`,
        suggestion: 'Specify column format explicitly during import or export as YYYY-MM-DD.',
        meta: { column: colName },
      });
    }

    if (usNumSamples.length > 0 && euNumSamples.length > 0) {
      issues.push('CSV003');
      emit({
        ruleId: 'CSV003',
        severity: 'error',
        line: euNumSamples[0].line,
        column: c + 1,
        raw: `${usNumSamples[0].val} vs ${euNumSamples[0].val}`,
        message: `Column "${colName}" mixes dot-decimal (${usNumSamples[0].val}) and comma-decimal (${euNumSamples[0].val}) number formats.`,
        suggestion: 'Strip thousands separators and use plain ASCII dot decimals throughout.',
        meta: { column: colName },
      });
    }

    if (leadingZeroSamples.length > 0) {
      issues.push('CSV004');
      emit({
        ruleId: 'CSV004',
        severity: 'warning',
        line: leadingZeroSamples[0].line,
        column: c + 1,
        raw: leadingZeroSamples[0].val,
        message: `Column "${colName}" has ${leadingZeroSamples.length} leading-zero value(s) (e.g., "${leadingZeroSamples[0].val}") that Excel strips on double-click.`,
        suggestion: 'Use Data -> From Text/CSV with column type set to Text, or share as JSON/Parquet.',
        meta: { column: colName },
      });
    }

    if (bigIntSamples.length > 0) {
      issues.push('CSV005');
      emit({
        ruleId: 'CSV005',
        severity: 'error',
        line: bigIntSamples[0].line,
        column: c + 1,
        raw: bigIntSamples[0].val,
        message: `Column "${colName}" has ${bigIntSamples.length} integer(s) > 15 digits (e.g., "${bigIntSamples[0].val}") — Excel and JS float64 silently round trailing digits.`,
        explanation: 'IEEE-754 double precision only preserves 15–17 significant decimal digits (MAX_SAFE_INTEGER = 9,007,199,254,740,991).',
        suggestion: 'Treat this column strictly as a string/text identifier.',
        meta: { column: colName },
      });
    }

    if (coercionSamples.length > 0) {
      issues.push('CSV006');
      const sample = coercionSamples[0];
      const msg =
        sample.kind === 'formula'
          ? `Column "${colName}" has ${coercionSamples.length} formula-prefixed cell(s) (e.g., "${sample.val}") — formula injection risk in spreadsheets.`
          : sample.kind === 'gene-date'
          ? `Column "${colName}" contains "${sample.val}" (${coercionSamples.length} row(s)), which Excel silently mutates into a calendar date.`
          : `Column "${colName}" contains "${sample.val}" (${coercionSamples.length} row(s)), which spreadsheets auto-convert to a date.`;
      emit({
        ruleId: 'CSV006',
        severity: sample.kind === 'formula' ? 'error' : 'warning',
        line: sample.line,
        column: c + 1,
        raw: sample.val,
        message: msg,
        suggestion: sample.kind === 'formula'
          ? 'Escape untrusted cells starting with =, +, -, @ before exporting for spreadsheets.'
          : 'Import column strictly as Text (never double-click the CSV in Excel).',
        meta: { column: colName, trapKind: sample.kind },
      });
    }

    columnReports.push({ name: colName, index: c, issues });
  }

  const summary = summarizeDiagnostics(diagnostics);
  return {
    filename,
    format: 'csv',
    rowCount: dataRows.length,
    columnCount: colCount,
    columns: columnReports,
    ...summary,
    diagnostics,
  };
}
