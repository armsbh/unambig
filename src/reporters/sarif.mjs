/**
 * SARIF 2.1.0 reporter for GitHub Code Scanning, VS Code SARIF Viewer, and CI gates.
 */

import { RULE_CATALOG } from '../core/rules.mjs';

/**
 * @param {Array<any>} results
 * @param {string} [version='1.0.0']
 */
export function formatSarif(results, version = '1.0.0') {
  const rules = RULE_CATALOG.map((r) => ({
    id: r.id,
    name: r.title,
    shortDescription: { text: r.title },
    fullDescription: { text: r.summary },
    help: { text: `${r.rationale}\n\nAvoid: ${r.badExample}\nPrefer: ${r.goodExample}` },
    defaultConfiguration: {
      level: r.severity === 'error' ? 'error' : r.severity === 'warning' ? 'warning' : 'note',
    },
    properties: {
      tags: ['unambig', r.category],
      category: r.category,
    },
  }));

  const sarifResults = [];
  for (const res of results) {
    for (const d of res.diagnostics) {
      sarifResults.push({
        ruleId: d.ruleId,
        level: d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warning' : 'note',
        message: {
          text: d.suggestion ? `${d.message} Suggestion: ${d.suggestion}` : d.message,
        },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: String(res.filename).replace(/\\/g, '/') },
              region: {
                startLine: Math.max(1, d.line),
                startColumn: Math.max(1, d.column),
                endLine: Math.max(1, d.endLine ?? d.line),
                endColumn: Math.max(1, d.endColumn ?? d.column + 1),
              },
            },
          },
        ],
      });
    }
  }

  return (
    JSON.stringify(
      {
        $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
        version: '2.1.0',
        runs: [
          {
            tool: {
              driver: {
                name: 'unambig',
                version,
                informationUri: 'https://github.com/unambig/unambig',
                rules,
              },
            },
            results: sarifResults,
          },
        ],
      },
      null,
      2
    ) + '\n'
  );
}
