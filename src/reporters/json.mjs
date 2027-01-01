/**
 * Stable JSON reporter.
 * @param {Array<any>} results
 */
export function formatJson(results) {
  const payload = results.length === 1 ? results[0] : { files: results };
  return JSON.stringify(payload, null, 2) + '\n';
}
