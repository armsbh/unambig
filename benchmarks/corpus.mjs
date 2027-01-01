/**
 * Hand-labeled evaluation corpus covering real-world ambiguities (positives)
 * AND adversarial false-positive traps (negatives).
 */

export const CORPUS = [
  // --- Calendar positives ---
  { id: 'cal-impossible-iso', text: 'Deadline: 2027-02-29.', expect: ['CAL001'], profile: 'balanced' },
  { id: 'cal-impossible-apr31', text: 'Event on April 31, 2027.', expect: ['CAL001'], profile: 'balanced' },
  { id: 'cal-impossible-num', text: 'Close on 32/01/2027.', expect: ['CAL001'], profile: 'balanced' },
  { id: 'cal-weekday-wrong', text: 'Join us on Tuesday, March 4, 2027.', expect: ['CAL002'], profile: 'balanced' },
  { id: 'cal-weekday-wrong-iso', text: 'Mon, 2027-07-15 standup.', expect: ['CAL002'], profile: 'balanced' },
  { id: 'cal-mixed-locale', text: 'Start 14/03/2027 and finish 03/28/2027.', expect: ['CAL003'], profile: 'balanced' },
  { id: 'cal-ambig-dmy-mdy', text: 'Payment due 03/04/2027.', expect: ['CAL004'], profile: 'balanced' },
  { id: 'cal-2digit-year', text: 'Filed on 03/04/05.', expect: ['CAL005'], profile: 'balanced' },
  { id: 'cal-inverted-range', text: 'Summit runs May 10, 2027 to May 8, 2027.', expect: ['CAL006'], profile: 'balanced' },
  { id: 'cal-midnight', text: 'Upload by Friday midnight.', expect: ['CAL007'], profile: 'balanced' },
  { id: 'cal-fy-ambig', text: 'Forecast for Q2 FY27.', expect: ['CAL009'], profile: 'balanced' },
  { id: 'cal-relative-strict', text: 'Let us meet next Friday.', expect: ['CAL008'], profile: 'strict' },

  // --- Calendar negatives (must NOT fire expected forbidden rule) ---
  { id: 'neg-leap-valid', text: 'Leap day is 2028-02-29 (Tuesday).', forbid: ['CAL001', 'CAL002'], profile: 'balanced' },
  { id: 'neg-weekday-valid', text: 'Thursday, March 4, 2027 works.', forbid: ['CAL002'], profile: 'balanced' },
  { id: 'neg-weekday-no-year', text: 'On Tuesday, March 4 we shipped v2.', forbid: ['CAL002'], profile: 'balanced' },
  { id: 'neg-same-day-month', text: 'Launch on 05/05/2027.', forbid: ['CAL004'], profile: 'balanced' },
  { id: 'neg-may-verb', text: 'Step 1 May be repeated if needed.', forbid: ['CAL001'], profile: 'balanced' },
  { id: 'neg-ratio-score', text: 'Aspect ratio is 16/9 and score is 10/10.', forbid: ['CAL004', 'CAL005'], profile: 'strict' },
  { id: 'neg-fy-explained', text: 'Q2 FY27 (Jul–Sep 2026, India FY).', forbid: ['CAL009'], profile: 'balanced' },

  // --- Timezone positives ---
  { id: 'tz-est-summer', text: 'July 15, 2027 at 10:00 AM EST.', expect: ['TZ001'], profile: 'balanced' },
  { id: 'tz-edt-winter', text: 'January 15, 2027 at 10:00 AM EDT.', expect: ['TZ001'], profile: 'balanced' },
  { id: 'tz-cet-summer', text: 'August 10, 2027 at 14:00 CET.', expect: ['TZ001'], profile: 'balanced' },
  { id: 'tz-ist-ambig', text: 'Call at 3:00 PM IST.', expect: ['TZ002'], profile: 'balanced' },
  { id: 'tz-cst-ambig', text: 'Standup at 9:00 AM CST.', expect: ['TZ002'], profile: 'balanced' },
  { id: 'tz-dst-gap', text: 'March 14, 2027 at 2:30 AM America/New_York.', expect: ['TZ003'], profile: 'balanced' },
  { id: 'tz-dst-fold', text: 'November 7, 2027 at 1:30 AM America/New_York.', expect: ['TZ004'], profile: 'balanced' },
  { id: 'tz-cross-math-err', text: 'July 15, 2027: 10:00 AM PDT / 11:30 PM IST.', expect: ['TZ005'], profile: 'balanced' },
  { id: 'tz-rollover', text: 'Friday, July 16, 2027: 11:00 PM PDT / 11:30 AM IST.', expect: ['TZ006'], profile: 'balanced' },
  { id: 'tz-inverted', text: 'Maintenance 14:00 - 09:00 UTC.', expect: ['TZ007'], profile: 'balanced' },
  { id: 'tz-bad-offset', text: 'Recorded at UTC+15:70.', expect: ['TZ009'], profile: 'balanced' },

  // --- Timezone negatives ---
  { id: 'neg-tz-summer-correct', text: 'July 15, 2027 at 10:00 AM EDT (UTC-04:00).', forbid: ['TZ001', 'TZ002'], profile: 'balanced' },
  { id: 'neg-tz-arizona', text: 'July 15, 2027 in Phoenix, Arizona at 10:00 AM MST.', forbid: ['TZ001'], profile: 'balanced' },
  { id: 'neg-tz-ist-clarified', text: 'Call at 3:00 PM IST (UTC+05:30, Asia/Kolkata).', forbid: ['TZ002'], profile: 'balanced' },
  { id: 'neg-tz-cross-valid', text: 'January 15, 2027: 10:00 AM PST / 11:30 PM IST (UTC+05:30).', forbid: ['TZ005'], profile: 'balanced' },
  { id: 'neg-tz-english-act', text: 'Please act quickly within 24 hours.', forbid: ['TZ002'], profile: 'strict' },
  { id: 'neg-tz-rollover-noted', text: 'Friday, July 16, 2027: 11:00 PM PDT / Saturday, 11:30 AM IST (UTC+05:30).', forbid: ['TZ006'], profile: 'balanced' },

  // --- Numeric & Currency positives ---
  { id: 'num-mixed-sep', text: 'A: 1,250.50 and B: 1.250,50.', expect: ['NUM001'], profile: 'balanced' },
  { id: 'num-malformed', text: 'Total: 1,23,4567.', expect: ['NUM003'], profile: 'balanced' },
  { id: 'num-lakh-err', text: 'Pool: 10 lakh (100,000).', expect: ['NUM004'], profile: 'balanced' },
  { id: 'num-crore-err', text: 'Raise: 1.5 crore = 1.5 million.', expect: ['NUM004'], profile: 'balanced' },
  { id: 'num-pp-err', text: 'Rate rose from 10% to 15%, a 5% increase.', expect: ['NUM006'], profile: 'balanced' },
  { id: 'cur-bare-dollar', text: 'Plan costs $49 per seat.', expect: ['CUR001'], profile: 'balanced' },
  { id: 'cur-scale-mismatch', text: 'Deal size: $5 crore.', expect: ['CUR002'], profile: 'balanced' },
  { id: 'cur-rs-ambig', text: 'Fee: Rs. 500.', expect: ['CUR003'], profile: 'balanced' },

  // --- Numeric & Currency negatives ---
  { id: 'neg-num-lakh-ok', text: 'Pool: 10 lakh (1,000,000).', forbid: ['NUM004'], profile: 'balanced' },
  { id: 'neg-num-fx-skip', text: 'Deal: $1M (₹8.4 crore) USD.', forbid: ['NUM004'], profile: 'balanced' },
  { id: 'neg-num-indian-ok', text: 'Revenue: ₹12,34,567 INR.', forbid: ['NUM003', 'CUR001'], profile: 'balanced' },
  { id: 'neg-cur-usd-declared', text: 'Prices in USD. Total: $49.', forbid: ['CUR001'], profile: 'balanced' },
  { id: 'neg-cur-inr-declared', text: 'All amounts INR. Fee: Rs. 500.', forbid: ['CUR003'], profile: 'balanced' },

  // --- Units positives ---
  { id: 'unit-si-iec', text: 'Drive holds 10 TB.', expect: ['UNIT001'], profile: 'balanced' },
  { id: 'unit-bits-bytes', text: 'Link is 100 Mbps (100 MB/s).', expect: ['UNIT002'], profile: 'balanced' },
  { id: 'unit-lower-mb', text: 'Upload cap: 50 mb/s.', expect: ['UNIT002'], profile: 'balanced' },
  { id: 'unit-gal', text: 'Tank holds 20 gal.', expect: ['UNIT003'], profile: 'balanced' },
  { id: 'unit-cal', text: 'Burned 500 cal.', expect: ['UNIT004'], profile: 'balanced' },
  { id: 'unit-bare-deg', text: 'Set oven to 180°.', expect: ['UNIT005'], profile: 'balanced' },
  { id: 'unit-conv-km-mi', text: 'Range is 100 km (50 mi).', expect: ['UNIT006'], profile: 'balanced' },
  { id: 'unit-conv-temp', text: 'Fever threshold: 37°C (90°F).', expect: ['UNIT006'], profile: 'balanced' },

  // --- Units negatives ---
  { id: 'neg-unit-si-clarified', text: 'Drive holds 10 TB (9.09 TiB).', forbid: ['UNIT001', 'UNIT006'], profile: 'balanced' },
  { id: 'neg-unit-angle', text: 'Rotate by an angle of 45° clockwise.', forbid: ['UNIT005'], profile: 'balanced' },
  { id: 'neg-unit-us-gal', text: 'Tank holds 20 US gal (75.71 L).', forbid: ['UNIT003', 'UNIT006'], profile: 'balanced' },
  { id: 'neg-unit-metric-tonne', text: 'Cargo weighs 10 metric tonnes.', forbid: ['UNIT003'], profile: 'balanced' },

  // --- Commitments positives & negatives ---
  { id: 'com-boundary', text: 'Valid until May 5.', expect: ['COM001'], profile: 'balanced' },
  { id: 'com-days', text: 'Refund processed within 5 days.', expect: ['COM002'], profile: 'balanced' },
  { id: 'com-biweekly', text: 'Payroll runs biweekly.', expect: ['COM003'], profile: 'balanced' },
  { id: 'neg-com-clear', text: 'Refund processed within 5 business days through 2027-05-05 (inclusive).', forbid: ['COM001', 'COM002'], profile: 'balanced' },

  // --- Masking negatives (code/URLs/semver/IPs/SHAs) ---
  { id: 'neg-mask-url', text: 'See https://example.com/2027-02-29/100GB for details.', forbid: ['CAL001', 'UNIT001'], profile: 'strict' },
  { id: 'neg-mask-semver', text: 'Upgraded from v2.4.1 to 3.1.0 at 192.168.1.10.', forbid: ['NUM002', 'NUM003', 'CAL004'], profile: 'strict' },
  { id: 'neg-mask-codeblock', text: 'Example:\n```sh\n03/04/2027 10:00 AM EST $500\n```', forbid: ['CAL004', 'TZ001', 'CUR001'], profile: 'strict' },
];
