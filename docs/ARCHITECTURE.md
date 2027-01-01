# Architecture

`unambig` is a **zero-dependency, isomorphic ES-module static analyzer** that runs identically on Node.js (`>=18.18`) and modern browsers.

## Data Flow

```mermaid
flowchart LR
  Input["Input (Text / Markdown / .ics / .csv)"] --> Mask["Span Masker (code, URLs, semver, IPs, paths, ignores)"]
  Mask --> Context["Context Inference (locale, dateOrder, numberFormat, currency, region, anchor date)"]
  Context --> Rules["Rule Engine (calendar, timezone, numeric, currency, units, commitments)"]
  Rules --> Dedup["Overlap Resolver & Deduplicator"]
  Dedup --> Score["Clarity Scorer (0-100) & Category Breakdown"]
  Score --> Outputs["Outputs (pretty, JSON, SARIF 2.1.0, diff, markdown, Web UI)"]
  Dedup --> Fixer["Safe Patch Fixer (deterministic-only, idempotent)"]
```

## Module Responsibilities

- **`src/core/span.mjs`** — Precomputed line-start offsets (`O(log n)` line/column lookup), excerpt formatting, safe slicing, and overlap predicates.
- **`src/core/mask.mjs`** — Replaces non-prose spans (fenced code blocks, inline code, URLs, emails, semver, IPv4, UUIDs, file paths, git SHAs) with equal-length spaces so character offsets remain exact without regex gymnastics. Also parses `unambig-ignore` directives.
- **`src/core/calendar.mjs`** — Pure Gregorian calendar arithmetic using UTC epoch day numbers (immune to host timezone): leap year test, days-in-month, date validity, weekday name, ISO formatting, day difference, and ordinal parsing.
- **`src/core/timezone.mjs`** — Wraps `Intl.DateTimeFormat` against the runtime's real IANA `tzdata`:
  - Computes exact UTC offset in minutes for any instant and IANA zone.
  - Solves wall-clock-to-UTC conversion using fixed-point iteration and probes +/- 2 hours to accurately detect **DST spring-forward gaps** and **fall-back folds** across both hemispheres and fractional offsets (`+05:30`, `+05:45`, `+09:30`).
  - Maintains curated abbreviation metadata distinguishing *unambiguous seasonal pairs* (`EST`/`EDT`, `PST`/`PDT`, `CET`/`CEST`, `AEST`/`AEDT`, etc.) from *colliding multi-region abbreviations* (`IST`, `CST`, `BST`, `MST`, `AST`, etc.).
- **`src/core/numbers.mjs`** — Distinguishes US/UK (`1,234.56`), EU (`1.234,56`), Indian (`1,23,456.78`), ambiguous (`1,234` / `1.234`), and malformed groupings, plus Indian scale units (`lakh`/`lac`/`L`, `crore`/`Cr`, `arab`) and Western scale units (`thousand`/`K`, `million`/`M`, `billion`/`B`, `trillion`/`T`).
- **`src/core/units.mjs`** — Exact SI/IEC byte factors, bit-vs-byte throughput conversion, US Customary vs Imperial vs Metric tables, temperature conversions, energy (`cal`/`kcal`), and tolerance-based parenthetical conversion verification.
- **`src/core/context.mjs`** — First-pass document scanner that infers *document-scoped* facts (proven `dmy`/`mdy` evidence, US/EU/IN number-format evidence, explicit currency declarations like `USD`/`INR`/`EUR`, region hints like `Bengaluru`/`Mumbai`/`New York`/`London`, explicit date anchors). Reduces false positives on internally consistent documents while exposing cross-line contradictions.
- **`src/core/fixer.mjs`** — Applies only **non-overlapping deterministic patches** (reverse-offset order so coordinates never shift), generates unified diffs, and guarantees idempotency (`fix(fix(x)) === fix(x)`).
- **`src/formats/ics.mjs`** — RFC 5545 parser supporting line unfolding, `VEVENT` extraction, `TZID`/`VTIMEZONE` checks, floating times, DST gap/fold checks, inverted ranges, `RRULE` monthly day-29/30/31 warnings, and prose-vs-`DTSTART` agreement checks.
- **`src/formats/csv.mjs`** — RFC 4180 parser (handles quoted fields, escaped quotes, CRLF/LF/CR, multiline cells) plus BOM/encoding/mojibake/invisible-char hygiene, column-level locale/separator mixing, leading-zero identifier loss, `> Number.MAX_SAFE_INTEGER` precision risk, and spreadsheet auto-coercion traps (`MARCH1`, `SEP2`, `1-2`, `=cmd`).
- **`src/cli.mjs` & `src/reporters/*`** — Ergonomic CLI supporting `check`, `fix`, `ics`, `csv`, `resolve`, `convert`, `rules`, `explain`, `init`, `serve`, and `--staged` git integration, plus `pretty`, `json`, `sarif`, `diff`, and `markdown` outputs.
- **`src/server.mjs` & `web/*`** — Zero-dependency HTTP server serving both JSON API endpoints and the static offline editorial workbench, importing `src/index.mjs` directly so browser and CLI produce bit-identical diagnostics.

## Profiles

- **`relaxed`** — Only provable errors and contradictions (zero noise for quick paste checks).
- **`balanced`** (default) — Provable errors, high-impact ambiguities, DST/timezone traps, scale/unit errors, and spreadsheet risks.
- **`strict`** — Also flags unanchored relative dates, missing timezones, bare currency symbols, vague deadlines (`EOD`, `ASAP`), and Indian/Western annotation hints.
- **`india-global`** — Tuned for India–US–UK–EU teams: prioritizes `IST` disambiguation, `lakh`/`crore` clarity notes, `₹`/`Rs.`/`$` cross-checks, Indian FY (`Apr–Mar`) notes, and cross-timezone rollover checks.

## Offset & Host-Timezone Determinism

All date math executes in integer UTC epoch days or explicit IANA zones via `Intl.DateTimeFormat`. Results do **not** vary based on the machine's OS timezone setting — running `unambig` on a laptop in Mumbai, a container in `us-east-1`, or a CI runner in Frankfurt produces identical output (unless the caller explicitly omits `--ref`, which defaults to the current local date or `--ref YYYY-MM-DD`).

## Security Model

- `server.mjs` binds strictly to `127.0.0.1`, sets strict CSP headers (`default-src 'self'`), enforces static path containment (prevents directory traversal), limits request payload size (2 MiB), and never executes user input or shell commands.
- `cli.mjs` `--staged` uses `execFileSync('git', [...])` without shell interpolation.
- `.csv` formula-injection detection is read-only and never evaluates formulas.
