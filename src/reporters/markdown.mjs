/**
 * Markdown reporter suitable for PR comments and audit reports.
 * @param {Array<any>} results
 */
export function formatMarkdown(results) {
  const lines = ['# unambig Report', ''];
  for (const r of results) {
    lines.push(`## \`${r.filename}\` — ${r.score}/100 (${r.grade})`);
    lines.push('');
    if (r.diagnostics.length === 0) {
      lines.push('No ambiguities detected.');
      lines.push('');
      continue;
    }
    lines.push('| Line | Severity | Rule | Finding | Suggestion |');
    lines.push('|---|---|---|---|---|');
    for (const d of r.diagnostics) {
      const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      lines.push(
        `| ${d.line}:${d.column} | ${d.severity} | \`${d.ruleId}\` | ${esc(d.message)} | ${esc(d.suggestion)} |`
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}
