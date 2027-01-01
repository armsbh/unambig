# unambig

**[Try the checker](https://armsb.sheshlabs.com/unambig/)** · [Why I built it](https://armsb.sheshlabs.com/work/unambig/) · [50 rules](docs/RULES.md) · [Benchmark](docs/BENCHMARKS.md) · [CLI examples](#run-it-locally)

A Friday evening call in Los Angeles is a Saturday morning call in Unnao. I can get the conversion right and still put the wrong day on everyone's calendar.

I built **unambig** to catch mistakes like that in a draft, invite or spreadsheet. It checks the details a spellchecker usually leaves alone. The same JavaScript rules run in your browser, on the command line and in CI, with no runtime dependencies.

<a href="https://armsb.sheshlabs.com/unambig/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/workbench-dark.webp">
    <img src="./docs/workbench-light.webp" width="100%" alt="unambig flags a weekday mismatch, corrects a crore conversion and offers two readings of a numeric date.">
  </picture>
</a>

## What should a tool decide for you?

| Draft | What the checker can tell you |
| --- | --- |
| [`Friday, July 16, 2027 at 11:00 PM PDT / 11:30 AM IST`](https://armsb.sheshlabs.com/unambig/#rollover) | The India time falls on **Saturday, 17 July**. The abbreviation IST also has multiple meanings. |
| `₹1.5 crore (1.5 million)` | The number in parentheses is off by a factor of ten. One and a half crore is **15 million**. |
| `03/04/2027` | **3 April** and **4 March** are both valid. Choose one to insert an ISO date. |
| `100 Mbps (100 MB/s)` | A byte is eight bits. The equivalent rate is **12.5 MB/s**. |

In the [text editor](https://armsb.sheshlabs.com/unambig/#text), select a finding to locate the words, preview changes or apply one suggestion at a time. **Undo** restores the previous draft after a fix or a clear. Check the underlying facts before you send. If a weekday and a date disagree, the proposed fix assumes the date is right.

- [Calendar](https://armsb.sheshlabs.com/unambig/#ics) checks an iCalendar file for ambiguous local times and compares the event title with its start time.
- [CSV and TSV](https://armsb.sheshlabs.com/unambig/#csv) flag mixed date orders, leading zeroes, long IDs and possible spreadsheet formulas.
- [Converter](https://armsb.sheshlabs.com/unambig/#convert) compares cities on a specific date and converts Indian and international number scales, data rates and measurements.

**Privacy.** The hosted app loads its assets from the portfolio and checks your text and files in the browser. It stores the theme preference locally. Drafts stay in memory, so copy changes before leaving. Exported reports can include parts of your input.

## Run it locally

Use Node.js 18.18 or newer. No install or API key is required.

```sh
git clone https://github.com/armsbh/unambig.git
cd unambig
npm run serve
```

Open [127.0.0.1:4319](http://127.0.0.1:4319/) for the local workbench. To work entirely in a terminal, try these commands from the repository root.

```sh
# The example deliberately contains mistakes. A failing check is expected.
node bin/unambig.mjs check examples/launch-invite.md --profile india-global
node bin/unambig.mjs fix examples/launch-invite.md
node bin/unambig.mjs ics examples/q2-board-update.ics
node bin/unambig.mjs csv examples/customer-export.csv
node bin/unambig.mjs resolve "2027-07-15 10:00 America/New_York" --to Asia/Kolkata,Europe/London,UTC
node bin/unambig.mjs convert "12.5 crore"
node bin/unambig.mjs explain CAL004
```

`fix` previews a diff by default. Only add `--write` after reviewing it. Set `--date-order dmy` or `mdy` only if you know the source convention.

### Use the library

```js
import { lintText, fixText } from './src/index.mjs';

const draft = 'Tuesday, July 15, 2027';
console.log(lintText(draft).diagnostics[0].ruleId); // CAL002
console.log(fixText(draft).fixed); // Thursday, July 15, 2027
```

### Configure a project

Start with [`.unambigrc.json`](.unambigrc.json). Choose `balanced` for general prose, `india-global` for cross-border work, `relaxed` for fewer checks or `strict` for more. Use `check --staged` for a Git hook or `check --stdin --format sarif` for CI. JSON and Markdown reports are also available. Suppress a known exception on the next line with `<!-- unambig-ignore-next-line: CAL004 -->`.

## How I test it

```sh
npm run check     # Tests and benchmark gate
npm run bench     # Rule checks and timing on your machine
npm run dogfood   # Check the documentation
```

The [68-case corpus](benchmarks/corpus.mjs) specifies 42 rules that should fire and 38 that should stay quiet across those examples. All 80 checks pass. These cases only score the listed rules. They cannot establish accuracy on unseen documents. See [how the benchmark works](benchmarks/eval.mjs).

The parser recognises English month and weekday names. Time zone results depend on the runtime's time zone database. For important meetings, use an explicit date and a city zone such as `Asia/Kolkata`. The [transition tests](test/timezone.test.mjs) include the hours when clocks skip or repeat.

[Architecture](docs/ARCHITECTURE.md) · [Design decisions](docs/adr/) · [Problem statement](docs/PROBLEM_STATEMENT.md) · [Roadmap](docs/ROADMAP.md) · [MIT license](LICENSE)

Built by [Ananya Raj Mohan Singh Bhadauriya](https://armsb.sheshlabs.com/) in Unnao, India.
