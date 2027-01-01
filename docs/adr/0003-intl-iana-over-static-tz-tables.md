# ADR 0003: Runtime IANA `tzdata` via `Intl.DateTimeFormat` Over Static Offset Tables

## Status
Accepted (2027-01-01)

## Context
DST transition rules change frequently by legislation (Chile, Brazil, Egypt, Morocco, Paraguay, Mexico, EU, US debates). Hardcoding "second Sunday in March" silently rots and explodes on Southern Hemisphere zones and fractional offsets (`+05:30`, `+05:45`, `+09:30`).

## Decision
Compute every timezone offset, DST active/standard status, gap (non-existent wall clock), and fold (ambiguous wall clock) dynamically using `Intl.DateTimeFormat` backed by the runtime's bundled IANA Time Zone Database (418 zones in Node 26). Maintain only a small static lookup mapping human abbreviations (`EST`/`EDT`, `IST`, `BST`, etc.) to their candidate IANA zones and ambiguity metadata.

## Consequences
- **Positive:** Accurate historical and future DST transitions across 418+ IANA zones with zero shipped `tzdata` bloat; works identically in browsers and Node.
- **Negative:** Abbreviation-to-zone mapping remains inherently many-to-one (which is why colliding abbreviations are flagged rather than guessed).
