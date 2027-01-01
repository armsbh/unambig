# Benchmark scope and results

The original v1.0.0 measurements were recorded on Windows 11, Node.js `v26.14.0`, running `node benchmarks/eval.mjs` against the hand-labeled corpus in [corpus.mjs](../benchmarks/corpus.mjs).

## Results (v1.0.0)

| Metric | Value |
|---|---|
| Labeled cases | 68 (positive ambiguities + adversarial false-positive traps) |
| True positives | 42 |
| False negatives | 0 |
| True negatives | 38 |
| False positives | 0 |
| Precision | 100.00% |
| Recall | 100.00% |
| F1 score | 100.00% |
| False positive rate | 0.00% |
| Latency (p50 / p95) | 0.13 ms / 2.72 ms |
| Throughput | ~2,015 docs/sec (~0.50 ms/doc) |

The 68 inputs specify **80 assertions**. Each expected or forbidden rule ID is checked once per input. An unrelated rule firing on that input does not affect the score. The suite does not measure suggested edits, calendar files or CSV imports. Run `npm run bench` for timings on your current runtime. The throughput loop repeats one draft 500 times, so it benefits from the time zone offset cache. It represents repeated checks while editing, and timings will differ for a batch of unrelated files.

## Limitations

These numbers measure our **controlled 68-case corpus**, not unconstrained web prose. Real-world edge cases we explicitly acknowledge and plan to expand:

1. **In-prose multi-sentence date anchors:** If a document states a date in a heading and lists times 12 lines below, `anchorDateForLine` currently looks back 5 lines (plus single-date document fallback).
2. **Non-English month and weekday names:** Currently handles English months/weekdays (`January`..`December`, `Sept`, `Mon`..`Sun`); localized names (Hindi/French/German/Spanish) are on the roadmap.
3. **Abbreviated historical timezone shifts:** `TZ_ABBREVS` maps common abbreviations to primary IANA zones; legislation changes (e.g., countries abolishing DST) are tracked automatically by the runtime's IANA `tzdata` via `Intl.DateTimeFormat`, while regional exceptions like Arizona (`MST`) and Queensland (`AEST`) rely on context hints.
4. **Parenthetical expressions containing unrelated clauses:** `NUM004` requires a closing `)` on parenthetical forms after we caught `$5 crore (1.5 crore = 1.5 million)` during real-output inspection of `examples/launch-invite.md`.
5. **No semantic FX rates:** `unambig` deliberately skips cross-currency pairs like `$1M (₹8.4 Cr)` rather than guessing volatile exchange rates offline.
6. **PDF/DOCX inputs:** Not parsed directly in v1.0.0; extract text or pipe into `unambig check --stdin`.

## Bugs Caught & Fixed During Self-Audit

| Stage | Issue Found | Fix |
|---|---|---|
| First test run | Unix path masker matched `/03/2027` inside `14/03/2027` | Required `./`, `../`, `~/`, or an alphabetic path segment in `mask.mjs` |
| First test run | Trailing sentence period `.` suppressed `1.250,50.`, `1,23,4567.`, and `03/04/2027.` | Tightened lookahead to `(?![A-Za-z0-9]|[.,]\d)` |
| First test run | `resolveUnitKey('US gal')` missed mixed case | Lowercased key lookup before `Object.hasOwn(UNITS, lower)` |
| First test run | `fixText` took 2 passes on `10:00 AM EST / 11:30 PM IST` in July (`8:30 PM` then `7:30 PM`) | Unified `TZ005` comparison against actual seasonal zone offset so `TZ001` + `TZ005` converge in one idempotent pass |
| CLI example inspection | `NUM004` mis-paired `$5 crore (1.5 crore = 1.5 million)` | Split `NUM004` into closed-paren `( ... )` and inline `= | ≈` patterns |
| CLI example inspection | `CAL009` left trailing space in `"Q2 "` | Trimmed trailing whitespace on raw match |
| CLI example inspection | Pretty reporter rendered CSV column indices as char-offset carets and `ICS003` caret started at col 1 | Added CSV `row X, col Y` formatting and exact `SUMMARY:` value column calculation |
