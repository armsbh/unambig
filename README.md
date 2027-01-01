# unambig

> **Catch silent date, weekday, DST, timezone-math, Indian/Western scale, currency, unit, and commitment ambiguities before you hit send.**

`unambig` is a **zero-dependency, offline, deterministic** static analyzer and canonicalizer that runs identically in Node.js (`>=18.18`), CI pipelines, and modern browsers.

It fills a gap spellcheckers, grammar checkers, code linters, and LLMs leave open: **catching factually wrong or silently ambiguous human commitments** across emails, Slack/Teams messages, Markdown docs, contracts, RFC 5545 `.ics` calendar invites, and RFC 4180 `.csv`/`.tsv` exports.

---

## Why This Exists

Every day, messages that pass spellcheck and grammar check still break schedules, budgets, and data pipelines:

- **`Tuesday, July 15, 2027`** — actually a **Thursday**.
- **`July 15, 2027 at 10:00 AM EST`** — New York observes **EDT (UTC-04:00)** in July, shifting the meeting by 1 hour.
- **`10:00 AM PDT / 11:30 PM IST`** — off by 60 minutes in summer (actually **10:30 PM IST**).
- **`Friday, July 16, 2027: 11:00 PM PDT / 11:30 AM IST`** — silently omits that it is **Saturday** in India.
- **`March 14, 2027 at 2:30 AM America/New_York`** — non-existent DST spring-forward hour.
- **`14/03/2027` and `03/28/2027` in the same memo** — mixed DD/MM and MM/DD locales.
- **`$5 crore (1.5 crore = 1.5 million)`** — currency/scale mismatch **and** a 10× math error (`1.5 crore = 15 million`).
- **`from 10% to 15%, a 5% increase`** — +5 percentage points, which is a +50% relative increase.
- **`100 Mbps (100 MB/s)`** — 8× bits-vs-bytes error (actually **12.5 MB/s**).
- **`.ics` invite** whose title says `Tuesday Sync - 10:00 AM EST` while `DTSTART` is Thursday 10:00 AM EDT.
- **`.csv` export** mixing DMY/MDY dates, losing leading zeros (`011001`), rounding >15-digit IDs, mutating gene names (`MARCH1`, `SEPT2`), containing formula prefixes (`=SUM(...)`), BOM, or `cafÃ©` mojibake.

Read the full prior-art audit and design thesis in [docs/PROBLEM_STATEMENT.md](docs/PROBLEM_STATEMENT.md).

---

## Quickstart (Zero Install Required)

Requires Node.js `>=18.18.0`. There are **zero npm dependencies**.

```bash
# Lint prose or Markdown (auto-dispatches .ics, .csv, .tsv)
node bin/unambig.mjs check examples/launch-invite.md --profile india-global

# Pipe text from stdin and emit SARIF 2.1.0, JSON, or Markdown
echo "Tuesday, July 15, 2027 at 10:00 AM EST." | node bin/unambig.mjs check --stdin --format json

# Preview deterministic safe fixes (never guesses ambiguous values!)
node bin/unambig.mjs fix examples/launch-invite.md

# Audit an RFC 5545 calendar invite with cross-audience times
node bin/unambig.mjs ics examples/q2-board-update.ics

# Audit a CSV/TSV export for silent spreadsheet corruption
node bin/unambig.mjs csv examples/customer-export.csv

# Resolve an instant across IANA zones (detects DST gaps & folds)
node bin/unambig.mjs resolve "2027-07-15 10:00 America/New_York" --to Asia/Kolkata,Europe/London,UTC

# Convert Indian/Western scale numbers or physical/data units
node bin/unambig.mjs convert "12.5 crore"
node bin/unambig.mjs convert "10 TB to TiB"

# Lint only git-staged files (pre-commit / CI friendly)
node bin/unambig.mjs check --staged

# Launch the local offline interactive web workbench
node bin/unambig.mjs serve --port 4319
```

Link globally if you want the bare `unambig` command:

```bash
npm link
```

---

## Core Design Principles

1. **Deterministic math over probabilistic guessing:** Uses exact Gregorian calendar arithmetic and your runtime's IANA `tzdata` via `Intl.DateTimeFormat` (418 zones in Node 26 — handles Northern/Southern hemispheres, `Asia/Kolkata +05:30`, `Asia/Kathmandu +05:45`, DST gaps, and DST folds with zero static transition tables).
2. **Never fabricate certainty:** `unambig fix` only mutates *provably deterministic* errors (wrong weekday, wrong DST abbreviation, broken cross-TZ math, broken scale/unit math — or numeric date normalization when `--date-order dmy|mdy` is explicitly passed). Ambiguous tokens (`03/04/2027`, bare `IST`, bare `$`) are flagged with options and never silently overwritten.
3. **High precision before recall:** Masks fenced code blocks, inline code, HTML comments, URLs, emails, semver, IPv4, UUIDs, file paths, and commit SHAs while preserving exact 1:1 character offsets.
4. **Isomorphic & local-first:** The exact same ES-module engine powers the CLI, CI reporters, and the offline web workbench. Zero network calls, zero telemetry, zero `node_modules`.

---

## Rule Categories

| Prefix | Category | What It Checks |
|---|---|---|
| `CAL` | Calendar | Impossible dates, weekday mismatch, mixed DMY/MDY, ambiguous dates, 2-digit years, inverted ranges, midnight/12 AM/PM, relative dates, FY/quarter, past dates |
| `TZ` | Timezone | DST abbrev mismatch, colliding abbrevs (`IST`/`CST`/`BST`/`MST`/`AST`), DST spring-forward gaps & fall-back folds, cross-TZ math errors, omitted weekday rollover, inverted time ranges, invalid UTC offsets |
| `NUM` | Numeric | Mixed US/EU separators, ambiguous single separator, malformed grouping, Indian/Western scale math errors, unannotated `lakh`/`crore`, percentage vs percentage points |
| `CUR` | Currency | Ambiguous `$`/`¥`/`£`, currency/scale mismatch (`$5 crore`), ambiguous `Rs.` |
| `UNIT` | Units | SI vs IEC (`GB`/`GiB`), bits vs bytes (`Mbps`/`MB/s`) & lowercase `mb`, US vs Imperial (`gal`/`ton`/`mpg`), `cal` vs `kcal`, bare `°`, parenthetical conversion errors |
| `COM` | Commitments | Inclusive/exclusive boundaries, business vs calendar days, `biweekly`/`bimonthly`/`biannual`, vague `EOD`/`ASAP` |
| `ICS` | iCalendar | Floating timestamps, invalid `TZID`, `SUMMARY`/`DESCRIPTION` vs `DTSTART` contradictions, inverted/zero duration, monthly `RRULE` day-29/30/31 skips |
| `CSV` | CSV/TSV | Mixed column date locales, ambiguous date columns, mixed number separators, leading-zero loss, >15-digit IEEE-754 rounding, gene-date/formula traps, BOM/mojibake/ragged rows |

Run `node bin/unambig.mjs rules` or read [docs/RULES.md](docs/RULES.md) for the complete generated specification of every rule, rationale, and example.

---

## Profiles & Configuration

Create `.unambigrc.json` with `node bin/unambig.mjs init`:

- `relaxed` — Only provable errors and contradictions.
- `balanced` *(default)* — Errors plus high-impact ambiguities, DST/timezone traps, and spreadsheet risks.
- `india-global` — Tuned for India–US–UK–EU teams (`IST`, `lakh`/`crore`, `Rs.`, fiscal year, weekday rollover).
- `strict` — Adds relative dates, unzoned clock times, bare single separators, and `EOD`/`ASAP`.

Inline suppressions work inside Markdown/HTML/code comments:
`<!-- unambig-ignore-next-line: CAL004 -->`, `<!-- unambig-disable -->`, `<!-- unambig-enable -->`, `<!-- unambig-ignore-file -->`.

---

## Verification & Benchmarks

```bash
npm test              # 34 unit, integration, CLI, HTTP, property & fuzz tests
npm run bench         # Precision / Recall / F1 / FPR / Latency / Throughput
npm run dogfood       # Lints this repo's own documentation
npm run docs:rules    # Regenerates docs/RULES.md from src/core/rules.mjs
```

Measured on the 68-case labeled corpus (`benchmarks/corpus.mjs`): **100.00% precision, 100.00% recall, 100.00% F1, 0.00% false positives, 0.13 ms p50 latency, ~2,015 docs/sec**. See [docs/BENCHMARKS.md](docs/BENCHMARKS.md) for full caveats and bugs caught during self-audit.

---

## Documentation

- [Problem Statement & Prior Art Audit](docs/PROBLEM_STATEMENT.md)
- [Architecture & Security Model](docs/ARCHITECTURE.md)
- [Complete Rule Reference](docs/RULES.md)
- [Benchmarks & Self-Audit Log](docs/BENCHMARKS.md)
- [Roadmap](docs/ROADMAP.md)
- [ADRs](docs/adr/)

## License

MIT
