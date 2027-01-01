/**
 * Realistic everyday failure scenarios & clean control sample for the workbench.
 */

export const TEXT_PRESETS = [
  {
    id: 'review',
    label: 'Example · Team email',
    profile: 'india-global',
    text: `Hi team,

Let’s meet on Tuesday, July 15, 2027 to review the launch.

Our proposed budget is ₹1.5 crore (1.5 million).
The first instalment is due on 03/04/2027.

Ananya`,
  },
  {
    id: 'rollover',
    label: 'Los Angeles → Unnao',
    profile: 'india-global',
    text: 'Friday, July 16, 2027 at 11:00 PM PDT / 11:30 AM IST.',
  },
  {
    id: 'launch-invite',
    label: 'US–India launch invite',
    profile: 'india-global',
    refDate: '2027-01-01',
    text: `Q2 Launch Review — Please Join

Date: Tuesday, July 15, 2027
Time: 10:00 AM EST / 11:30 PM IST
Fallback slot: Friday, July 16, 2027 at 11:00 PM PDT / 11:30 AM IST

Submission closes on Friday midnight. Please share feedback within 5 days before 03/04/2027.
Target budget: $5 crore (1.5 crore = 1.5 million).
Hosting tier: 500 GB storage on a 100 Mbps (100 MB/s) link.
Check-in runs biweekly.`,
  },
  {
    id: 'ai-agenda',
    label: 'AI-drafted conference agenda',
    profile: 'balanced',
    refDate: '2027-01-01',
    text: `Annual Engineering Summit 2027

Opening Keynote: Monday, February 29, 2027
Workshop Track: May 10, 2027 to May 8, 2027
Welcome Dinner: Wednesday, March 4, 2027 at 7:00 PM CET
Maintenance Window: 14:00 - 09:00 UTC

Venue temperature kept at 22° (recommended distance from airport: 100 km (50 mi)).
Badge fee: $250. Conversion improved from 10% to 15%, a 5% increase.`,
  },
  {
    id: 'dst-traps',
    label: 'DST spring-forward & fall-back traps',
    profile: 'balanced',
    refDate: '2027-01-01',
    text: `Global Cutover Schedule

Phase 1 (US spring-forward gap):
March 14, 2027 at 2:30 AM America/New_York

Phase 2 (US fall-back fold):
November 7, 2027 at 1:30 AM America/New_York

Phase 3 (wrong summer abbreviation):
July 15, 2027 at 9:00 AM PST / 12:00 PM EST / 9:30 PM IST

Phase 4 (Europe summer):
August 10, 2027 at 14:00 CET`,
  },
  {
    id: 'mixed-finance',
    label: 'Mixed-locale finance memo',
    profile: 'india-global',
    refDate: '2027-01-01',
    text: `Vendor Settlement Summary (FY27)

Batch A cleared on 14/03/2027 — amount: 1,250.50
Batch B cleared on 03/28/2027 — amount: 1.250,50
Batch C cleared on 04/05/2027 — amount: 1,23,4567
Reserve pool: 10 lakh (100,000)
Retainer fee: Rs. 50,000 due within 10 days.
Fuel allowance: 20 gal; energy cap: 500 cal.`,
  },
  {
    id: 'storage-spec',
    label: 'Storage, throughput & unit spec',
    profile: 'balanced',
    refDate: '2027-01-01',
    text: `Cluster Specification

Node memory: 64 GB
Disk quota: 10 TB (10 TiB)
Uplink: 100 mb/s on a 100 Mbps (100 MB/s) port
Thermal limit: 37°C (90°F)
Shipping weight: 10 ton (limit 100 kg (200 lb))
Oven curing step: 180° for 20 minutes.`,
  },
  {
    id: 'code-safe',
    label: 'Technical Markdown (false-positive test)',
    profile: 'balanced',
    refDate: '2027-01-01',
    text: `Release Notes for v2.4.1

Check the endpoint at https://api.example.com/v1/2027-02-29/items from 192.168.1.10/24.
Contact ops@example.com or inspect \`src/01/02/config.ts\` (commit a1b2c3d4e5f6a7b8c9d0).

\`\`\`bash
# Intentionally ignored inside code block
echo "03/04/2027 at 10:00 AM EST $500 100 Mbps"
\`\`\`

Scheduled maintenance: Thursday, 2027-07-15 at 10:00 EDT (UTC-04:00) / 19:30 IST (UTC+05:30).
Latency budget ratio is 16/9 and test pass rate is 12/12.`,
  },
  {
    id: 'clean-control',
    label: 'Clean canonical memo (score 100)',
    profile: 'india-global',
    refDate: '2027-01-01',
    text: `Q2 Review (Jul-Sep 2026, India Apr-Mar FY)

Date: Thursday, 2027-07-15
Time: 10:00 EDT (UTC-04:00, America/New_York) / 19:30 IST (UTC+05:30, Asia/Kolkata)

Feedback is due through 2027-07-22 23:59 IST (UTC+05:30) (inclusive), within 5 business days.
Approved budget: INR 5 crore (50 million INR).
Throughput target: 12.5 MB/s (100 Mbps) with 500 GB (465.66 GiB) SSD storage.
Standup runs every two weeks (fortnightly) on Thursdays.
Conversion moved from 10% to 15% (+5 percentage points, +50% relative increase).`,
  },
];

export const SAMPLE_ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//unambig//demo//EN
BEGIN:VEVENT
UID:demo-1@unambig.local
SUMMARY:Tuesday Sync — 10:00 AM EST
DTSTART:20270715T140000Z
DTEND:20270715T150000Z
DESCRIPTION:Confirm launch readiness for Thursday cohort.
END:VEVENT
BEGIN:VEVENT
UID:demo-2@unambig.local
SUMMARY:Floating All-Hands
DTSTART:20270720T090000
DTEND:20270720T100000
END:VEVENT
BEGIN:VEVENT
UID:demo-3@unambig.local
SUMMARY:DST Gap Deployment
DTSTART;TZID=America/New_York:20270314T023000
DTEND;TZID=America/New_York:20270314T033000
END:VEVENT
BEGIN:VEVENT
UID:demo-4@unambig.local
SUMMARY:Monthly Billing Close
DTSTART:20270131T080000Z
DTEND:20270131T090000Z
RRULE:FREQ=MONTHLY
END:VEVENT
END:VCALENDAR`;

export const SAMPLE_CSV = `\uFEFForder_id,order_date,amount,pin_code,gene_symbol,note
1234567890123456789,14/03/2027,"1,250.50",011001,MARCH1,cafÃ© delivery
1234567890123456790,03/28/2027,"1.250,50",00123,SEPT2,=CMD|' /C calc'!A0
1234567890123456791,04/05/2027,"900.00",560001,BRCA1,1-2`;
