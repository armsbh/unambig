# Problem Statement & Market Gap Audit

## 1. The Daily Minor Friction

Every day, millions of emails, Slack/Teams messages, calendar invites (`.ics`), CSV exports, runbooks, contracts, syllabi, PR descriptions, and AI-drafted announcements pass spellcheck and grammar check yet silently carry **factual or interpretive ambiguities**:

| Daily Failure | Concrete Example | Consequence |
|---|---|---|
| Weekday-date mismatch | `Tuesday, March 4, 2027` (actually Thursday) | Missed deadlines, misprinted event posters, hallucinated schedules |
| Impossible calendar date | `February 29, 2027`, `April 31` | Invalid contracts, broken forms, failed reminders |
| Mixed numeric date locales | `14/03/2027` and `03/14/2027` in the same doc | Silent day/month swap corruption |
| Locale-ambiguous numeric date | `03/04/2027` | US reads March 4; India/UK/EU read April 3 |
| DST abbreviation mismatch | `July 15, 2027 at 10:00 AM EST` | Off by 1 hour — New York is on **EDT (UTC-04:00)** |
| DST spring-forward gap | `2027-03-14 02:30 America/New_York` | Clock time literally never occurs |
| DST fall-back fold | `2027-11-07 01:30 America/New_York` | Clock time occurs twice (EDT and EST) |
| Colliding TZ abbreviations | `IST`, `CST`, `BST`, `MST`, `AST` | India (+5:30) vs Ireland (+1) vs Israel (+2); US Central (-6) vs China (+8) |
| Broken cross-TZ math | `10:00 AM PDT / 11:30 PM IST` | Off by 60 minutes (actually 10:30 PM IST) |
| Missed weekday rollover | `Friday 11:00 PM PST / 12:30 PM IST` | Actually **Saturday** 12:30 PM IST |
| Midnight & 12 AM/PM confusion | `Friday midnight` | 00:00 start of Friday vs 24:00 end of Friday (24-hour gap) |
| Mixed decimal/thousands | `1,250.50` and `1.250,50` in the same doc | 1,000× accounting discrepancy |
| Indian vs Western scale math | `10 lakh (100,000)` or `1.5 crore = 1.5M` | Off by 10× (10 lakh = 1,000,000; 1.5 crore = 15 million) |
| Symbol-scale mismatch | `$5 crore` | Confuses currency symbol with Indian numbering unit |
| Percentage vs percentage points | `from 10% to 15% (a 5% increase)` | +5 pp is a +50% relative increase |
| Bits vs bytes & SI vs IEC | `100 Mbps (~100 MB/s)`, `10 TB = 10 TiB` | 8× throughput error; 9.05% storage gap |
| US vs Imperial units | `gal`, `oz`, `pt`, `ton`, `mpg` | 20.1% volume/mpg gap; 10% ton gap |
| Unit conversion math error | `100 km (50 mi)`, `37°C (90°F)` | Actually 62.14 mi and 98.6°F |
| Broken `.ics` invites | Summary says Thu 10 AM EST, `DTSTART` is Wed 11 AM EDT | Attendees join on the wrong day or hour |
| Spreadsheet-hostile `.csv` | Mixed DMY/MDY columns, leading zeros, >2^53-1 IDs | Silent truncation and swapped dates on open |

Spellcheckers do not parse calendars. Grammar checkers do not run IANA `tzdata`. Code linters ignore prose. AI rewriters introduce *new* ambiguities while sounding confident.

## 2. Prior Art Verification (Why Existing Tools Do Not Solve This)

A targeted audit of the open-source ecosystem (January 2027) confirms that existing tools cover **isolated silos** and leave the cross-domain human-commitment layer unsolved:

| Tool / Ecosystem | What It Covers | What It Misses |
|---|---|---|
| **Vale / Proselint** | Style guides & static regex word lists | No Gregorian calendar math, no IANA DST engine, no cross-TZ pairing verification, no scale/unit arithmetic, no `.ics`/`.csv` auditing |
| **Temporal / Jiff / Luxon / dateutil** | Programmatic datetime libraries for *code* | Not text/document/email linters; require developers to write custom scripts |
| **timeloc / go-time-lint** | Go AST checks for `time.Local` | Only lints Go source code, not prose, invites, specs, or CSVs |
| **dateparser / Babel** | Single-string parsing & formatting | Do not audit full documents for cross-line locale contradictions or explain ambiguities |
| **csvlint / opentsv** | RFC 4180 syntax or Excel import wrapper | Do not unify date/number/currency/scale semantics with prose & calendar invites |
| **Generic LLM prompts** | Rewrite text fluently | Non-deterministic, requires uploading private text/contracts to the cloud, slow, and frequently hallucinates DST offsets and Indian-scale conversions itself |

**Conclusion:** There is no single, offline, zero-dependency, deterministic tool that verifies calendar truth, IANA DST transitions, cross-timezone arithmetic, Indian/international numbering & currency clarity, unit conversion accuracy, commitment boundaries, `.ics` invites, and `.csv` exports through one unified engine.

## 3. Core Design Thesis

1. **Deterministic over probabilistic:** Every date, weekday, DST offset, conversion, and scale identity is mathematically provable using the real Gregorian calendar and the IANA Time Zone Database built into JS `Intl`.
2. **Never fabricate certainty:** Provable errors (`EST` in July, wrong weekday, wrong math, wrong TZ pairing) receive exact deterministic fixes. Genuine ambiguities (`03/04/2027`, bare `$`, bare `IST`) are surfaced with explicit options — never silently guessed.
3. **High precision before high recall:** Real documents contain URLs, semver strings, IP addresses, code blocks, fractions, ratios, and git SHAs. Masking non-prose spans is a first-class subsystem, not an afterthought.
4. **Zero dependencies, local-first, isomorphic:** Contracts, emails, salaries, and calendar invites are private. Running the exact same ES-module engine offline in CLI, CI, and browser eliminates cloud exposure and supply-chain risk.
5. **Cross-cultural by design:** First-class support for Indian numbering (`lakh`, `crore`, `1,23,456`, `INR`/`₹`), EU decimal commas, US/UK Imperial divergences, Indian/UK/US/Australian fiscal years, and non-integer UTC offsets (`UTC+05:30`, `UTC+05:45`, `UTC+09:30`).

## 4. Explicit Non-Goals (Scope Discipline)

- **No live FX conversion rates:** Exchange rates fluctuate and violate offline determinism. `unambig` verifies exact *mathematical identities* (e.g., `10 lakh = 1,000,000`), never guessed USD/INR rates.
- **No general grammar or spellchecking:** Pair `unambig` with Vale, LanguageTool, or Harper for prose style.
- **No cloud telemetry or LLM API calls:** Zero network requests during analysis.
- **No silent destructive rewrites:** Ambiguous tokens remain untouched until the user chooses an explicit convention (`--date-order`, `--number-format`, `--currency`) or accepts a fix interactively.
