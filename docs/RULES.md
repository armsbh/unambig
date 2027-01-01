# Rule Reference

Generated directly from `src/core/rules.mjs`. Every rule lists its default severity, active profiles, auto-fixability, rationale, and canonical example.

| ID | Category | Severity | Auto-Fix | Profiles | Title |
|---|---|---|---|---|---|
| `CAL001` | calendar | error | no | relaxed, balanced, strict, india-global | Impossible calendar date |
| `CAL002` | calendar | error | yes | relaxed, balanced, strict, india-global | Weekday does not match date |
| `CAL003` | calendar | error | no | relaxed, balanced, strict, india-global | Mixed numeric date locales in document |
| `CAL004` | calendar | warning | with flag | balanced, strict, india-global | Locale-ambiguous numeric date |
| `CAL005` | calendar | warning | no | balanced, strict, india-global | Two-digit year ambiguity |
| `CAL006` | calendar | error | no | relaxed, balanced, strict, india-global | Inverted date range |
| `CAL007` | calendar | warning | no | balanced, strict, india-global | Midnight / 12 AM / 12 PM ambiguity |
| `CAL008` | calendar | info | no | strict | Unanchored relative date |
| `CAL009` | calendar | warning | no | balanced, strict, india-global | Ambiguous fiscal year or quarter |
| `CAL010` | calendar | info | no | strict | Date is in the past |
| `TZ001` | timezone | error | yes | relaxed, balanced, strict, india-global | DST abbreviation mismatch |
| `TZ002` | timezone | warning | no | balanced, strict, india-global | Colliding timezone abbreviation |
| `TZ003` | timezone | error | no | relaxed, balanced, strict, india-global | Non-existent DST spring-forward time |
| `TZ004` | timezone | warning | no | balanced, strict, india-global | Ambiguous DST fall-back time |
| `TZ005` | timezone | error | yes | relaxed, balanced, strict, india-global | Cross-timezone conversion error |
| `TZ006` | timezone | warning | no | balanced, strict, india-global | Cross-timezone weekday rollover omitted |
| `TZ007` | timezone | warning | no | balanced, strict, india-global | Inverted or overnight time range |
| `TZ008` | timezone | info | no | strict | Clock time missing timezone |
| `TZ009` | timezone | error | no | relaxed, balanced, strict, india-global | Invalid UTC offset |
| `NUM001` | numeric | error | no | relaxed, balanced, strict, india-global | Mixed decimal/thousands separators |
| `NUM002` | numeric | warning | no | strict | Ambiguous single separator |
| `NUM003` | numeric | error | no | relaxed, balanced, strict, india-global | Malformed digit grouping |
| `NUM004` | numeric | error | yes | relaxed, balanced, strict, india-global | Scale conversion math error |
| `NUM005` | numeric | info | no | strict, india-global | Regional scale unit without international equivalent |
| `NUM006` | numeric | warning | no | relaxed, balanced, strict, india-global | Percentage vs percentage-point confusion |
| `CUR001` | currency | warning | no | balanced, strict, india-global | Ambiguous currency symbol |
| `CUR002` | currency | error | no | relaxed, balanced, strict, india-global | Currency symbol and scale-system mismatch |
| `CUR003` | currency | warning | no | balanced, strict, india-global | Ambiguous Rs. / Re. currency abbreviation |
| `UNIT001` | units | warning | no | balanced, strict, india-global | SI vs IEC data-size ambiguity |
| `UNIT002` | units | warning | no | relaxed, balanced, strict, india-global | Bit/byte throughput confusion or bad casing |
| `UNIT003` | units | warning | no | balanced, strict, india-global | US Customary vs Imperial unit ambiguity |
| `UNIT004` | units | warning | no | balanced, strict | Food Calorie (kcal) vs small cal ambiguity |
| `UNIT005` | units | warning | no | balanced, strict, india-global | Bare degree value without temperature scale |
| `UNIT006` | units | error | yes | relaxed, balanced, strict, india-global | Unit conversion math error |
| `COM001` | commitments | warning | no | balanced, strict, india-global | Inclusive vs exclusive deadline boundary |
| `COM002` | commitments | warning | no | balanced, strict, india-global | Business vs calendar days unspecified |
| `COM003` | commitments | warning | no | balanced, strict, india-global | Ambiguous frequency term |
| `COM004` | commitments | info | no | strict | Vague temporal deadline |
| `ICS001` | ics | warning | no | relaxed, balanced, strict, india-global | Floating iCalendar timestamp |
| `ICS002` | ics | error | no | relaxed, balanced, strict, india-global | Invalid or undefined TZID |
| `ICS003` | ics | error | no | relaxed, balanced, strict, india-global | Event summary/description disagrees with DTSTART |
| `ICS004` | ics | error | no | relaxed, balanced, strict, india-global | Inverted or zero-duration event |
| `ICS005` | ics | warning | no | balanced, strict, india-global | Monthly RRULE skips shorter months |
| `CSV001` | csv | error | no | relaxed, balanced, strict, india-global | Mixed date locales within CSV column |
| `CSV002` | csv | warning | no | balanced, strict, india-global | Ambiguous date column in CSV |
| `CSV003` | csv | error | no | relaxed, balanced, strict, india-global | Mixed number separators within CSV column |
| `CSV004` | csv | warning | no | balanced, strict, india-global | Leading-zero identifier at risk of stripping |
| `CSV005` | csv | error | no | relaxed, balanced, strict, india-global | Integer exceeds IEEE-754 safe precision |
| `CSV006` | csv | warning | no | balanced, strict, india-global | Spreadsheet auto-coercion trap (gene/date/formula) |
| `CSV007` | csv | warning | no | relaxed, balanced, strict, india-global | CSV structural or encoding hygiene issue |

## CAL001 — Impossible calendar date

- **Category:** `calendar` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Date does not exist in the Gregorian calendar (e.g., Feb 29 in a non-leap year, April 31, month 13).

*Why it matters:* Deadlines, contracts, and forms referencing non-existent dates silently break parsers or push obligations onto unintended days.

- Avoid: `Submission closes on February 29, 2027.`
- Prefer: `Submission closes on 2027-02-28 (or 2028-02-29 in a leap year).`

## CAL002 — Weekday does not match date

- **Category:** `calendar` | **Severity:** `error` | **Auto-fix:** `true`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Stated weekday disagrees with the actual Gregorian weekday for that date.

*Why it matters:* Common in copied last-year announcements, event posters, and AI-drafted schedules; causes attendees to book the wrong day.

- Avoid: `Join us on Tuesday, March 4, 2027.`
- Prefer: `Join us on Thursday, March 4, 2027.`

## CAL003 — Mixed numeric date locales in document

- **Category:** `calendar` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Document contains both unambiguous DD/MM/YYYY and MM/DD/YYYY dates.

*Why it matters:* Proves two incompatible date conventions collided inside the same artifact — ambiguous dates in between cannot be trusted.

- Avoid: `Kickoff: 14/03/2027. Launch: 03/28/2027. Review: 04/05/2027.`
- Prefer: `Kickoff: 2027-03-14. Launch: 2027-03-28. Review: 2027-05-04.`

## CAL004 — Locale-ambiguous numeric date

- **Category:** `calendar` | **Severity:** `warning` | **Auto-fix:** `conditional`
- **Profiles:** `balanced`, `strict`, `india-global`

Numeric date where both day and month are <= 12 (e.g., 03/04/2027).

*Why it matters:* US readers parse 03/04/2027 as March 4; India, UK, and EU readers parse it as April 3 — a 30-day silent discrepancy.

- Avoid: `Invoice due 03/04/2027.`
- Prefer: `Invoice due 2027-04-03 (3 April 2027).`

## CAL005 — Two-digit year ambiguity

- **Category:** `calendar` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Numeric date uses a 2-digit year (e.g., 03/04/05 or 05/06/27).

*Why it matters:* Creates up to six valid interpretations (DMY, MDY, YMD) and century ambiguity in archival records.

- Avoid: `Contract signed 03/04/05.`
- Prefer: `Contract signed 2005-04-03.`

## CAL006 — Inverted date range

- **Category:** `calendar` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

End date precedes start date in a range expression.

*Why it matters:* Almost always a typo in year, month, or swapped dates that invalidates schedules and SLAs.

- Avoid: `Workshop runs from May 10, 2027 to May 8, 2027.`
- Prefer: `Workshop runs from May 8, 2027 to May 10, 2027.`

## CAL007 — Midnight / 12 AM / 12 PM ambiguity

- **Category:** `calendar` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Deadline uses "midnight", "12 AM", or "12 PM" without clarifying start vs end of day.

*Why it matters:* "Friday midnight" causes 24-hour missed deadlines between 00:00 Friday morning and 23:59 Friday night.

- Avoid: `Submit assignment by Friday midnight.`
- Prefer: `Submit assignment by Friday, 2027-03-05 at 23:59 IST (UTC+05:30).`

## CAL008 — Unanchored relative date

- **Category:** `calendar` | **Severity:** `info` | **Auto-fix:** `false`
- **Profiles:** `strict`

Uses "this Friday", "next Wednesday", "tomorrow", or "yesterday" without an absolute date.

*Why it matters:* Once forwarded, archived, or read a day later, relative references silently shift or disagree on "this" vs "next".

- Avoid: `Let us ship next Friday.`
- Prefer: `Let us ship on Friday, 2027-01-08.`

## CAL009 — Ambiguous fiscal year or quarter

- **Category:** `calendar` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Fiscal year (FY27) or quarter (Q2) does not state its calendar convention.

*Why it matters:* FY27 starts Apr 2026 in India/UK/Japan, Oct 2026 in US Federal, Jul 2026 in Australia, and Jan 2027 in calendar reporting.

- Avoid: `Target launch: Q2 FY27.`
- Prefer: `Target launch: Q2 FY27 (Jul–Sep 2026, India Apr–Mar fiscal year).`

## CAL010 — Date is in the past

- **Category:** `calendar` | **Severity:** `info` | **Auto-fix:** `false`
- **Profiles:** `strict`

Explicit date is earlier than the configured reference date (--ref).

*Why it matters:* Opt-in check (--check-past) to catch stale copied dates in upcoming announcements and RFPs.

- Avoid: `Upcoming deadline: 2026-01-15 (when --ref is 2027-01-01).`
- Prefer: `Upcoming deadline: 2027-01-15.`

## TZ001 — DST abbreviation mismatch

- **Category:** `timezone` | **Severity:** `error` | **Auto-fix:** `true`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Seasonal timezone abbreviation disagrees with IANA DST status on the anchor date (e.g., EST in July).

*Why it matters:* Most common cross-timezone scheduling bug: writes EST (UTC-5) in summer when New York observes EDT (UTC-4), creating a 1-hour error.

- Avoid: `July 15, 2027 at 10:00 AM EST.`
- Prefer: `July 15, 2027 at 10:00 AM EDT (UTC-04:00, America/New_York).`

## TZ002 — Colliding timezone abbreviation

- **Category:** `timezone` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Abbreviation maps to multiple regions with different UTC offsets (IST, CST, BST, MST, AST, etc.).

*Why it matters:* IST can mean India (+05:30), Ireland (+01:00), or Israel (+02:00); CST can mean US Central (-06:00), China (+08:00), or Cuba (-05:00).

- Avoid: `Call starts at 3:00 PM IST.`
- Prefer: `Call starts at 3:00 PM IST (UTC+05:30, Asia/Kolkata).`

## TZ003 — Non-existent DST spring-forward time

- **Category:** `timezone` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Wall-clock time falls inside a spring-forward gap where clocks jump forward.

*Why it matters:* That local hour literally never happens in the target zone — cron jobs skip it and calendars shift attendees inconsistently.

- Avoid: `March 14, 2027 at 2:30 AM America/New_York.`
- Prefer: `March 14, 2027 at 3:30 AM EDT (UTC-04:00, America/New_York).`

## TZ004 — Ambiguous DST fall-back time

- **Category:** `timezone` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Wall-clock time occurs twice during a fall-back DST transition.

*Why it matters:* Without an explicit UTC offset, 1:30 AM happens once in daylight time and once an hour later in standard time.

- Avoid: `November 7, 2027 at 1:30 AM America/New_York.`
- Prefer: `November 7, 2027 at 1:30 AM EST (UTC-05:00) [second occurrence].`

## TZ005 — Cross-timezone conversion error

- **Category:** `timezone` | **Severity:** `error` | **Auto-fix:** `true`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Paired times in different timezones do not correspond to the same UTC instant.

*Why it matters:* Frequently caused by forgetting DST changes or half-hour offsets like India (UTC+05:30) and Nepal (UTC+05:45).

- Avoid: `July 15, 2027: 10:00 AM PDT / 11:30 PM IST.`
- Prefer: `July 15, 2027: 10:00 AM PDT / 10:30 PM IST (UTC+05:30).`

## TZ006 — Cross-timezone weekday rollover omitted

- **Category:** `timezone` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Converted time falls on the next or previous calendar day, but the weekday/date shift is not mentioned.

*Why it matters:* Late-evening US meetings land on the following morning in India, Singapore, and Australia — missing "+1 day" causes missed calls.

- Avoid: `Friday, July 16, 2027: 11:00 PM PDT / 11:30 AM IST.`
- Prefer: `Friday, July 16, 2027: 11:00 PM PDT / Saturday, July 17 at 11:30 AM IST.`

## TZ007 — Inverted or overnight time range

- **Category:** `timezone` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

End time is earlier than start time without clarifying next-day rollover.

*Why it matters:* Either a typo (AM/PM swap) or an overnight window missing "+1 day" / explicit end date.

- Avoid: `Maintenance window: 2:00 PM – 1:00 PM.`
- Prefer: `Maintenance window: 2:00 PM – 4:00 PM UTC (or 22:00 Day 1 – 02:00 Day 2 UTC).`

## TZ008 — Clock time missing timezone

- **Category:** `timezone` | **Severity:** `info` | **Auto-fix:** `false`
- **Profiles:** `strict`

Specifies a clock time without a timezone, UTC offset, or IANA zone.

*Why it matters:* In distributed or multi-region teams, unzoned times silently assume the writer’s local clock.

- Avoid: `Deploy starts at 3:00 PM.`
- Prefer: `Deploy starts at 15:00 UTC (20:30 IST / 10:00 EST).`

## TZ009 — Invalid UTC offset

- **Category:** `timezone` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

UTC/GMT offset is outside valid bounds (-12:00 to +14:00) or has minutes >= 60.

*Why it matters:* Unparseable or impossible offset breaks automated calendar and log ingestion.

- Avoid: `Timestamp logged in UTC+15:70.`
- Prefer: `Timestamp logged in UTC+05:30.`

## NUM001 — Mixed decimal/thousands separators

- **Category:** `numeric` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Document mixes US/UK (1,250.50) and European (1.250,50) number formatting.

*Why it matters:* A 1,000× interpretation error happens immediately when comma and decimal point swap roles mid-document.

- Avoid: `Subtotal: 1,250.50. Tax: 1.250,50.`
- Prefer: `Subtotal: 1,250.50. Tax: 1,250.50.`

## NUM002 — Ambiguous single separator

- **Category:** `numeric` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `strict`

Single comma or dot before exactly 3 digits (e.g., 1,234 or 1.234) without document-level style evidence.

*Why it matters:* In international finance and engineering, 1.234 means 1234 in Germany/Brazil and 1.234 in US/India/UK.

- Avoid: `Latency budget: 1,250 ms (cross-region spec).`
- Prefer: `Latency budget: 1250 ms (or declare US thousands/decimal style at top).`

## NUM003 — Malformed digit grouping

- **Category:** `numeric` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Digit groups match neither international (3-3-3) nor Indian (2-2-3) conventions.

*Why it matters:* Usually indicates a missing or extra digit (10× typo) in financial figures.

- Avoid: `Approved budget: 1,23,4567.`
- Prefer: `Approved budget: 12,34,567 (or 1,234,567).`

## NUM004 — Scale conversion math error

- **Category:** `numeric` | **Severity:** `error` | **Auto-fix:** `true`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Parenthetical or equated scale conversion is mathematically wrong (e.g., lakh/crore vs million/raw digits).

*Why it matters:* Translating between Indian (lakh/crore) and international (million/billion) scales frequently produces off-by-10× errors.

- Avoid: `Funding round: 1.5 crore (1.5 million).`
- Prefer: `Funding round: 1.5 crore (15 million).`

## NUM005 — Regional scale unit without international equivalent

- **Category:** `numeric` | **Severity:** `info` | **Auto-fix:** `false`
- **Profiles:** `strict`, `india-global`

Uses lakh, crore, or arab without an international equivalent for global readers.

*Why it matters:* Readers outside South Asia routinely confuse lakh (100K) and crore (10M).

- Avoid: `Projected ARR: ₹5 crore.`
- Prefer: `Projected ARR: ₹5 crore (₹50 million / 50,000,000 INR).`

## NUM006 — Percentage vs percentage-point confusion

- **Category:** `numeric` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Calls a difference between two percentages a "% increase/decrease" instead of percentage points (pp).

*Why it matters:* Moving from 10% to 15% is +5 percentage points, which is a +50% relative increase — not a 5% increase.

- Avoid: `Conversion rose from 10% to 15%, a 5% increase.`
- Prefer: `Conversion rose from 10% to 15% (+5 percentage points; +50% relative increase).`

## CUR001 — Ambiguous currency symbol

- **Category:** `currency` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Uses bare $, ¥, £, or kr without declaring an ISO 4217 code in the document.

*Why it matters:* "$" is used by USD, CAD, AUD, SGD, HKD, NZD, MXN, and TWD; "¥" is both JPY and CNY.

- Avoid: `Annual fee: $500.`
- Prefer: `Annual fee: USD 500 (US$500).`

## CUR002 — Currency symbol and scale-system mismatch

- **Category:** `currency` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Pairs a non-South-Asian currency symbol ($, €, £, ¥) with Indian scale words (lakh/crore).

*Why it matters:* Almost always a typo for ₹/INR or an unintended mixing of currency symbol and Indian reporting units.

- Avoid: `Deal size: $5 crore.`
- Prefer: `Deal size: ₹5 crore (or USD 50 million if actually US dollars).`

## CUR003 — Ambiguous Rs. / Re. currency abbreviation

- **Category:** `currency` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Uses "Rs." or "Re." without declaring INR, PKR, NPR, LKR, or ₹.

*Why it matters:* Rupee is shared across India, Pakistan, Nepal, Sri Lanka, Mauritius, and Seychelles with very different values.

- Avoid: `Shipping charge: Rs. 500.`
- Prefer: `Shipping charge: INR 500 (₹500).`

## UNIT001 — SI vs IEC data-size ambiguity

- **Category:** `units` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Uses KB/MB/GB/TB where decimal (1000^n) vs binary (1024^n) diverges noticeably.

*Why it matters:* 1 TB = 931.32 GiB (6.87% gap); 10 TB = 9.09 TiB (9.05% gap). Storage billing and OS readouts routinely disagree.

- Avoid: `Memory limit: 16 GB.`
- Prefer: `Memory limit: 16 GiB (17.18 GB).`

## UNIT002 — Bit/byte throughput confusion or bad casing

- **Category:** `units` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Ambiguous lowercase data unit (mb/gb/mbps) or mixing bits (Mbps) with bytes (MB/s) — an 8× trap.

*Why it matters:* 100 Mbps is 12.5 MB/s, not 100 MB/s. Lowercase "mb" blurs megabits, megabytes, and millibars.

- Avoid: `Peak throughput is 100 mb/s on a 100 mb link.`
- Prefer: `Peak throughput is 12.5 MB/s (100 Mbps).`

## UNIT003 — US Customary vs Imperial unit ambiguity

- **Category:** `units` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Uses gal, pt, fl oz, oz, ton, or mpg without specifying US, Imperial, or metric.

*Why it matters:* US gallon (3.785 L) and Imperial gallon (4.546 L) differ by 20.1%; short ton (907 kg) and metric tonne (1000 kg) differ by 10.2%.

- Avoid: `Tank capacity: 20 gal.`
- Prefer: `Tank capacity: 20 US gal (75.71 L).`

## UNIT004 — Food Calorie (kcal) vs small cal ambiguity

- **Category:** `units` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`

Uses bare "cal" or "calories" where a 1000× distinction exists vs kcal.

*Why it matters:* Nutrition labels use kcal ("Calories", capitalized), while chemistry uses small calories (1 kcal = 1000 cal).

- Avoid: `Burned 500 cal during the run.`
- Prefer: `Burned 500 kcal (2,092 kJ) during the run.`

## UNIT005 — Bare degree value without temperature scale

- **Category:** `units` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Numeric degree symbol (°) lacks C, F, or K when temperature-range values appear.

*Why it matters:* A bare "37°" or "180°" creates ambiguity between Celsius and Fahrenheit across regions.

- Avoid: `Store samples at 4° or bake at 180°.`
- Prefer: `Store samples at 4°C (39.2°F) or bake at 180°C (356°F).`

## UNIT006 — Unit conversion math error

- **Category:** `units` | **Severity:** `error` | **Auto-fix:** `true`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Parenthetical unit conversion disagrees with the exact physical conversion factor.

*Why it matters:* Catches rounded-beyond-reason or hallucinated conversions in specs, manuals, and international copy.

- Avoid: `Range: 100 km (50 mi). Fever threshold: 37°C (90°F).`
- Prefer: `Range: 100 km (62.14 mi). Body temp: 37°C (98.6°F).`

## COM001 — Inclusive vs exclusive deadline boundary

- **Category:** `commitments` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Uses "before", "until", or "by" with a bare date without stating inclusivity or cutoff time.

*Why it matters:* "Before May 5" can mean May 4 at 23:59 or May 5 at 00:00 — specify inclusive/exclusive cutoff and time.

- Avoid: `Coupon valid until May 5.`
- Prefer: `Coupon valid through 2027-05-05 23:59 UTC (inclusive).`

## COM002 — Business vs calendar days unspecified

- **Category:** `commitments` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Uses "within N days" or "N–M days" without clarifying business days vs calendar days.

*Why it matters:* 5 business days is 7+ calendar days (longer across holidays), a common SLA and shipping dispute.

- Avoid: `Refund processed within 5 days.`
- Prefer: `Refund processed within 5 business days (excluding public holidays).`

## COM003 — Ambiguous frequency term

- **Category:** `commitments` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Uses "biweekly", "bimonthly", or "biannual".

*Why it matters:* Literally means both "twice per period" and "once every two periods" in standard English dictionaries.

- Avoid: `Payroll runs biweekly.`
- Prefer: `Payroll runs every two weeks (fortnightly) on Fridays.`

## COM004 — Vague temporal deadline

- **Category:** `commitments` | **Severity:** `info` | **Auto-fix:** `false`
- **Profiles:** `strict`

Uses EOD, COB, ASAP, or "soon" without a timestamp or timezone.

*Why it matters:* Whose end-of-day? In US–India–EU teams, "EOD" spans an 18-hour window.

- Avoid: `Please review by EOD.`
- Prefer: `Please review by 2027-01-04 18:00 IST (UTC+05:30).`

## ICS001 — Floating iCalendar timestamp

- **Category:** `ics` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

DTSTART/DTEND omits both UTC "Z" and TZID, causing the event to shift across attendee devices.

*Why it matters:* RFC 5545 floating times render at the viewer’s local clock, splitting global attendees across different hours.

- Avoid: `DTSTART:20270715T100000`
- Prefer: `DTSTART;TZID=America/New_York:20270715T100000 (or DTSTART:20270715T140000Z).`

## ICS002 — Invalid or undefined TZID

- **Category:** `ics` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

TZID is not a recognized IANA timezone and has no matching VTIMEZONE definition.

*Why it matters:* Calendar clients fall back to UTC or local time unpredictably when encountering unknown TZIDs.

- Avoid: `DTSTART;TZID=Eastern/Magic:20270715T100000`
- Prefer: `DTSTART;TZID=America/New_York:20270715T100000`

## ICS003 — Event summary/description disagrees with DTSTART

- **Category:** `ics` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Prose inside SUMMARY or DESCRIPTION states a weekday, date, or time that contradicts the actual DTSTART.

*Why it matters:* Classic reschedule bug: someone drags a calendar event to Thursday but forgets the title still says "Tuesday 10 AM EST".

- Avoid: `SUMMARY:Sync - Tue 10 AM EST / DTSTART:20270715T140000Z (Thursday 10 AM EDT).`
- Prefer: `SUMMARY:Sync - Thu 10 AM EDT`

## ICS004 — Inverted or zero-duration event

- **Category:** `ics` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

DTEND is earlier than or equal to DTSTART.

*Why it matters:* Causes calendar rejection or hidden zero-height slots.

- Avoid: `DTSTART:20270715T150000Z / DTEND:20270715T140000Z`
- Prefer: `DTSTART:20270715T150000Z / DTEND:20270715T160000Z`

## ICS005 — Monthly RRULE skips shorter months

- **Category:** `ics` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Recurring monthly event falls on day 29, 30, or 31, which silently skips February or 30-day months.

*Why it matters:* RFC 5545 omits invalid day occurrences instead of clamping to the last day of the month.

- Avoid: `DTSTART:20270131T100000Z / RRULE:FREQ=MONTHLY`
- Prefer: `RRULE:FREQ=MONTHLY;BYMONTHDAY=-1 (last day of every month).`

## CSV001 — Mixed date locales within CSV column

- **Category:** `csv` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Same CSV column mixes unambiguous DD/MM/YYYY and MM/DD/YYYY rows.

*Why it matters:* Any ambiguous rows (both values <= 12) in that column are silently swapped during ingestion.

- Avoid: `14/03/2027 and 03/28/2027 in the same column.`
- Prefer: `Use ISO 8601 (YYYY-MM-DD) for all rows.`

## CSV002 — Ambiguous date column in CSV

- **Category:** `csv` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

All numeric dates in column have both values <= 12, making DMY vs MDY undecidable.

*Why it matters:* Opening or importing without an explicit schema risks silently flipping days and months across the entire table.

- Avoid: `03/04/2027, 05/06/2027, 07/08/2027`
- Prefer: `2027-04-03, 2027-06-05, 2027-08-07`

## CSV003 — Mixed number separators within CSV column

- **Category:** `csv` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Same numeric column mixes US (1,234.56) and EU (1.234,56) formatting.

*Why it matters:* Breaks spreadsheet sums and silently scales values by 1,000×.

- Avoid: `amount column has both "1,250.50" and "1.250,50".`
- Prefer: `amount column uses ungrouped plain decimals: 1250.50.`

## CSV004 — Leading-zero identifier at risk of stripping

- **Category:** `csv` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Column contains digit strings with leading zeros (ZIP/PIN codes, IDs, phone numbers).

*Why it matters:* Double-clicking in Excel strips leading zeros ("00123" -> "123", "011001" -> "11001").

- Avoid: `zip: 00123, 07030`
- Prefer: `Import explicitly as Text (or deliver Parquet/JSON/XLSX with text cell types).`

## CSV005 — Integer exceeds IEEE-754 safe precision

- **Category:** `csv` | **Severity:** `error` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Column contains integers with > 15 significant digits (exceeds Excel 15-digit limit / JS MAX_SAFE_INTEGER).

*Why it matters:* Long order IDs, Snowflake IDs, card numbers, and account numbers get silently rounded to trailing zeros.

- Avoid: `order_id: 1234567890123456789`
- Prefer: `Store as explicit text/string schema; never double-click in Excel.`

## CSV006 — Spreadsheet auto-coercion trap (gene/date/formula)

- **Category:** `csv` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `balanced`, `strict`, `india-global`

Values look like gene symbols (MARCH1, SEPT2, DEC10), short fractions (1-2), or formula injection (=, +, -, @).

*Why it matters:* Excel converts MARCH1/SEPT2/1-2 into dates irreversibly and executes leading =/+/-/@ cells as formulas.

- Avoid: `symbol: MARCH1 or note: =CMD|...`
- Prefer: `Force Text import and sanitize formula-prefixed untrusted strings.`

## CSV007 — CSV structural or encoding hygiene issue

- **Category:** `csv` | **Severity:** `warning` | **Auto-fix:** `false`
- **Profiles:** `relaxed`, `balanced`, `strict`, `india-global`

Ragged column counts, UTF-8/UTF-16 BOM, mixed line endings, non-breaking spaces, or suspected mojibake.

*Why it matters:* Breaks downstream ETL pipelines and corrupts accented names/currency symbols like ₹, €, and é.

- Avoid: `Row 4 has 3 columns instead of 4; file contains "cafÃ©" mojibake.`
- Prefer: `Consistent column count, UTF-8 without BOM, LF or CRLF uniformly.`
