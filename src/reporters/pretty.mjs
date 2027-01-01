/**
 * ANSI terminal pretty reporter with source excerpts, carets, and clarity meter.
 */

import { LineIndex } from '../core/span.mjs';

function makeColors(enabled) {
  const wrap = (code) => (s) => (enabled ? `\x1b[${code}m${s}\x1b[0m` : s);
  return {
    bold: wrap('1'),
    dim: wrap('2'),
    red: wrap('31'),
    green: wrap('32'),
    yellow: wrap('33'),
    blue: wrap('34'),
    cyan: wrap('36'),
    magenta: wrap('35'),
    gray: wrap('90'),
  };
}

/**
 * Renders one or more lint results in a readable terminal layout.
 * @param {Array<{ result: any, sourceText?: string }>} entries
 * @param {{ color?: boolean, verbose?: boolean }} [options]
 */
export function formatPretty(entries, options = {}) {
  const useColor = options.color ?? Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
  const c = makeColors(useColor);
  const out = [];

  for (const { result, sourceText } of entries) {
    const lineIndex = typeof sourceText === 'string' ? new LineIndex(sourceText) : null;
    const scoreColor =
      result.score >= 90 ? c.green : result.score >= 70 ? c.yellow : c.red;

    out.push(
      `${c.bold(result.filename)}  ` +
      `${scoreColor(c.bold(`${result.score}/100 (${result.grade})`))}` +
      (result.profile ? `  ${c.dim(`profile=${result.profile}`)}` : '')
    );

    if (result.diagnostics.length === 0) {
      out.push(`  ${c.green('✓')} No ambiguities detected.\n`);
      continue;
    }

    for (const d of result.diagnostics) {
      const badge =
        d.severity === 'error' ? c.red('ERROR') :
        d.severity === 'warning' ? c.yellow('WARN ') :
        c.cyan('INFO ');
      const fixTag = d.autoFixable ? ` ${c.green('[fixable]')}` : '';
      const loc = result.format === 'csv'
        ? c.gray(`row ${d.line}, col ${d.column}`)
        : c.gray(`${d.line}:${d.column}`);
      out.push(`  ${badge} ${c.bold(d.ruleId)}  ${loc}  ${d.message}${fixTag}`);

      if (lineIndex && d.line >= 1 && d.line <= lineIndex.lineCount && d.raw && result.format !== 'csv') {
        const lineStr = lineIndex.lineText(d.line);
        if (lineStr.length <= 160) {
          const colStart = Math.max(0, d.column - 1);
          const spanLen = Math.max(1, Math.min(d.raw.length, lineStr.length - colStart));
          const gutter = String(d.line).padStart(4, ' ');
          out.push(`    ${c.gray(`${gutter} |`)} ${lineStr}`);
          const carets = ' '.repeat(colStart) + '^'.repeat(spanLen);
          const coloredCarets =
            d.severity === 'error' ? c.red(carets) :
            d.severity === 'warning' ? c.yellow(carets) :
            c.cyan(carets);
          out.push(`    ${c.gray('     |')} ${coloredCarets}`);
        }
      }

      if (d.suggestion) {
        out.push(`         ${c.dim('→ ' + d.suggestion)}`);
      }
      if (options.verbose && d.explanation) {
        out.push(`         ${c.gray(d.explanation)}`);
      }
    }

    const { error, warning, info, autoFixable } = result.counts;
    const summaryParts = [];
    if (error) summaryParts.push(c.red(`${error} error${error === 1 ? '' : 's'}`));
    if (warning) summaryParts.push(c.yellow(`${warning} warning${warning === 1 ? '' : 's'}`));
    if (info) summaryParts.push(c.cyan(`${info} info`));
    if (autoFixable) summaryParts.push(c.green(`${autoFixable} auto-fixable`));
    out.push(`  ${summaryParts.join(' · ')}\n`);
  }

  return out.join('\n').trimEnd() + '\n';
}
