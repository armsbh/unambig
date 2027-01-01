/**
 * Command-line interface for `unambig`.
 *
 * Subcommands:
 *   check [files...]       Lint text/Markdown (auto-dispatches .ics / .csv / .tsv)
 *   fix [files...]         Apply provably deterministic fixes (--write or unified diff)
 *   ics <file>             Audit an RFC 5545 iCalendar file + audience timeline
 *   csv <file>             Audit a CSV/TSV file for silent spreadsheet corruption
 *   resolve <expr>         Resolve a date/time/zone across audience IANA zones
 *   convert <expr>         Convert Indian/Western numbers or physical/data units
 *   rules                  List all rules (--format table|json|markdown)
 *   explain <RULE_ID>      Show detailed rationale and examples for a rule
 *   init                   Write a starter .unambigrc.json in current directory
 *   serve                  Launch the local offline interactive web workbench
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lintText, fixText } from './core/engine.mjs';
import { lintIcs } from './formats/ics.mjs';
import { lintCsv } from './formats/csv.mjs';
import { RULE_CATALOG, RULE_MAP, renderRulesMarkdown } from './core/rules.mjs';
import { convertAcrossZones, isValidIanaZone, parseClockTime, resolveLocalTime, resolveTzToken } from './core/timezone.mjs';
import { convertUnit, formatMeasure } from './core/units.mjs';
import { convertNumberExpr } from './core/numbers.mjs';
import { isValidDate } from './core/calendar.mjs';
import { loadConfig, isIgnoredPath, DEFAULT_CONFIG } from './config.mjs';
import { formatPretty } from './reporters/pretty.mjs';
import { formatJson } from './reporters/json.mjs';
import { formatSarif } from './reporters/sarif.mjs';
import { formatMarkdown } from './reporters/markdown.mjs';
import { startServer } from './server.mjs';

const VERSION = '1.0.0';

const HELP = `unambig v${VERSION} — Catch silent date, DST, timezone-math, number, currency, unit & commitment ambiguities.

Usage:
  unambig check [files...] [options]    Lint files or stdin (auto-detects .ics, .csv, .tsv)
  unambig fix [files...] [options]      Show diff or apply (--write) deterministic fixes only
  unambig ics <file.ics> [options]      Audit an iCalendar invite with audience conversions
  unambig csv <file.csv> [options]      Audit CSV/TSV for silent corruption & ambiguity
  unambig resolve "<date time zone>"    Convert an instant across multiple IANA zones
  unambig convert "<value unit|scale>"  Convert lakh/crore/million or units (e.g. "10 TB to TiB")
  unambig rules [--format table|json|markdown]
  unambig explain <RULE_ID>             Explain a rule with rationale and examples
  unambig init                          Create a starter .unambigrc.json
  unambig serve [--port 4319]           Start the local offline web workbench

Options:
  --format <fmt>        pretty | json | sarif | markdown | diff   (default: pretty)
  --profile <name>      relaxed | balanced | strict | india-global (default: balanced)
  --ref <YYYY-MM-DD>    Reference anchor date for relative / past checks
  --date-order <order>  auto | dmy | mdy | ymd
  --currency <ISO>      Default ISO 4217 currency code (e.g. USD, INR, EUR)
  --audiences <zones>   Comma-separated IANA zones (e.g. America/New_York,Asia/Kolkata,UTC)
  --to <zones>          Target zones for "resolve"
  --check-past          Enable CAL010 past-date notices relative to --ref
  --only <IDs>          Comma-separated rule IDs to enable
  --ignore <IDs>        Comma-separated rule IDs to ignore
  --fail-on <sev>       error | warning | info | never (default: error)
  --staged              Scan only git-staged files (.md, .txt, .ics, .csv, .tsv)
  --stdin               Read input from stdin
  --write               Write fixed output in place (for "fix")
  --verbose             Include extended rationale under each finding
  --no-color            Disable ANSI colors
  -h, --help            Show help
  -v, --version         Show version
`;

/**
 * Lightweight deterministic argument parser (zero dependencies).
 * @param {string[]} argv
 */
function parseArgs(argv) {
  /** @type {Record<string, any>} */
  const flags = {};
  /** @type {string[]} */
  const positionals = [];
  const valueFlags = new Set([
    '--format', '--profile', '--ref', '--date-order', '--number-format',
    '--currency', '--audiences', '--to', '--only', '--ignore', '--fail-on',
    '--port', '--host', '--filename', '--delimiter',
  ]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--') && arg.includes('=')) {
      const eq = arg.indexOf('=');
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    if (valueFlags.has(arg)) {
      const next = argv[i + 1];
      if (next === undefined) throw new Error(`Option ${arg} requires a value.`);
      flags[arg.slice(2)] = next;
      i++;
      continue;
    }
    if (arg.startsWith('--')) {
      flags[arg.slice(2)] = true;
      continue;
    }
    if (arg === '-h') flags.help = true;
    else if (arg === '-v') flags.version = true;
    else positionals.push(arg);
  }
  return { flags, positionals };
}

/** @param {string[]} rawList */
function splitList(rawList) {
  return rawList
    .flatMap((s) => s.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Recursively gathers files under a directory skipping ignored patterns.
 * @param {string} target
 * @param {string} rootDir
 * @param {string[]} ignorePatterns
 */
function collectFiles(target, rootDir, ignorePatterns) {
  const abs = path.resolve(target);
  if (!fs.existsSync(abs)) {
    throw new Error(`Path not found: ${target}`);
  }
  const stat = fs.statSync(abs);
  if (stat.isFile()) return [abs];

  const allowedExt = /\.(?:md|mdx|markdown|txt|rst|ics|csv|tsv)$/i;
  /** @type {string[]} */
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootDir, full);
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      if (isIgnoredPath(rel, ignorePatterns)) continue;
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && allowedExt.test(entry.name)) found.push(full);
    }
  };
  walk(abs);
  return found.sort();
}

function getStagedFiles() {
  try {
    const out = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
      encoding: 'utf8',
    });
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && /\.(?:md|mdx|markdown|txt|rst|ics|csv|tsv)$/i.test(s) && fs.existsSync(s));
  } catch (err) {
    throw new Error(`Failed to read git staged files: ${/** @type {Error} */ (err).message}`);
  }
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Evaluates exit code against `--fail-on`.
 * @param {Array<any>} results
 * @param {string} failOn
 */
function shouldFail(results, failOn) {
  if (failOn === 'never') return false;
  for (const r of results) {
    if (failOn === 'error' && r.counts.error > 0) return true;
    if (failOn === 'warning' && (r.counts.error > 0 || r.counts.warning > 0)) return true;
    if (failOn === 'info' && r.counts.total > 0) return true;
  }
  return false;
}

/**
 * Main CLI runner.
 * @param {string[]} argv
 */
export async function runCli(argv) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`Error: ${/** @type {Error} */ (err).message}\n`);
    return 2;
  }

  const { flags, positionals } = parsed;
  if (flags.help || (positionals.length === 0 && !flags.version && !flags.stdin && !flags.staged)) {
    process.stdout.write(HELP);
    return 0;
  }
  if (flags.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  const knownCommands = new Set([
    'check', 'fix', 'ics', 'csv', 'resolve', 'convert', 'rules', 'explain', 'init', 'serve',
  ]);
  const cmd = knownCommands.has(positionals[0]) ? positionals[0] : 'check';
  const args = knownCommands.has(positionals[0]) ? positionals.slice(1) : positionals;

  const { config, rootDir } = loadConfig();
  const profile = flags.profile ?? config.profile ?? 'balanced';
  const format = String(flags.format ?? 'pretty').toLowerCase();
  const audiences = flags.audiences
    ? splitList([String(flags.audiences)])
    : config.audiences;
  const ignoreRules = [
    ...(config.ignoreRules ?? []),
    ...(flags.ignore ? splitList([String(flags.ignore)]) : []),
  ];
  const onlyRules = flags.only ? splitList([String(flags.only)]) : null;
  const lintOpts = {
    profile,
    refDate: flags.ref,
    dateOrder: flags['date-order'] ?? config.dateOrder ?? 'auto',
    numberFormat: flags['number-format'] ?? config.numberFormat ?? 'auto',
    defaultCurrency: flags.currency ?? config.defaultCurrency ?? 'auto',
    audiences,
    checkPast: Boolean(flags['check-past'] ?? config.checkPast),
    ignoreRules,
    onlyRules,
  };
  const failOn = String(flags['fail-on'] ?? 'error').toLowerCase();
  const useColor = flags['no-color'] ? false : undefined;

  try {
    if (cmd === 'rules') {
      if (format === 'json') {
        process.stdout.write(JSON.stringify(RULE_CATALOG, null, 2) + '\n');
      } else if (format === 'markdown') {
        process.stdout.write(renderRulesMarkdown());
      } else {
        for (const r of RULE_CATALOG) {
          process.stdout.write(
            `${r.id.padEnd(7)} ${r.severity.padEnd(8)} ${r.category.padEnd(12)} ${r.title}\n`
          );
        }
        process.stdout.write(`\nTotal: ${RULE_CATALOG.length} rules. Run "unambig explain <RULE_ID>" for details.\n`);
      }
      return 0;
    }

    if (cmd === 'explain') {
      const id = (args[0] ?? '').toUpperCase();
      const rule = RULE_MAP.get(id);
      if (!rule) {
        process.stderr.write(`Unknown rule ID "${id}". Run "unambig rules" to list available rules.\n`);
        return 2;
      }
      process.stdout.write(
        `${rule.id} — ${rule.title}\n` +
        `Category: ${rule.category} | Severity: ${rule.severity} | Auto-fix: ${rule.autoFixable}\n` +
        `Profiles: ${rule.profiles.join(', ')}\n\n` +
        `${rule.summary}\n\n` +
        `Why it matters:\n  ${rule.rationale}\n\n` +
        `Avoid:\n  ${rule.badExample}\n\n` +
        `Prefer:\n  ${rule.goodExample}\n`
      );
      return 0;
    }

    if (cmd === 'init') {
      const target = path.join(process.cwd(), '.unambigrc.json');
      if (fs.existsSync(target) && !flags.write) {
        process.stderr.write(`.unambigrc.json already exists. Pass --write to overwrite.\n`);
        return 2;
      }
      fs.writeFileSync(target, JSON.stringify(DEFAULT_CONFIG, null, 2) + '\n', 'utf8');
      process.stdout.write(`Wrote ${target}\n`);
      return 0;
    }

    if (cmd === 'resolve') {
      const expr = args.join(' ').trim();
      if (!expr) {
        process.stderr.write('Usage: unambig resolve "2027-07-15 10:00 America/New_York" [--to Asia/Kolkata,Europe/London,UTC]\n');
        return 2;
      }
      const m = /^(\d{4})-(\d{2})-(\d{2})[T\s]+(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)\s+(\S+)$/i.exec(expr);
      if (!m) {
        process.stderr.write('Expected format: "YYYY-MM-DD HH:MM <IANA-zone|TZ-abbrev>"\n');
        return 2;
      }
      const year = Number(m[1]);
      const month = Number(m[2]);
      const day = Number(m[3]);
      const clock = parseClockTime(m[4]);
      if (!isValidDate(year, month, day) || !clock) {
        process.stderr.write('Invalid date or clock time.\n');
        return 2;
      }
      const targets = flags.to ? splitList([String(flags.to)]) : audiences;
      const tzToken = m[5];
      let utcMs;
      if (isValidIanaZone(tzToken)) {
        const res = resolveLocalTime(year, month, day, clock.hour, clock.minute, tzToken);
        if (res.status === 'gap') {
          process.stderr.write(`ERROR: Non-existent DST spring-forward local time in ${tzToken} (skips +${res.gapMinutes} min).\n`);
          return 1;
        }
        if (res.status === 'fold') {
          process.stdout.write(`WARNING: Ambiguous DST fall-back time in ${tzToken} — showing both occurrences:\n`);
          for (const [idx, occ] of res.matches.entries()) {
            process.stdout.write(`\nOccurrence #${idx + 1} (${new Date(occ.utcMs).toISOString()}):\n`);
            for (const row of convertAcrossZones(occ.utcMs, targets)) {
              process.stdout.write(`  ${row.zone.padEnd(22)} ${row.weekday.slice(0, 3)} ${row.date} ${row.time} ${row.label} (${row.offset})\n`);
            }
          }
          return 1;
        }
        utcMs = res.utcMs;
      } else {
        const resolved = resolveTzToken(tzToken, { year, month, day });
        if (!resolved) {
          process.stderr.write(`Unknown timezone "${tzToken}". Use an IANA zone like America/New_York or Asia/Kolkata.\n`);
          return 2;
        }
        utcMs = Date.UTC(year, month - 1, day, clock.hour, clock.minute) - resolved.offsetMinutes * 60_000;
      }
      const converted = convertAcrossZones(utcMs, targets);
      if (format === 'json') {
        process.stdout.write(JSON.stringify({ utcIso: new Date(utcMs).toISOString(), zones: converted }, null, 2) + '\n');
      } else {
        process.stdout.write(`UTC: ${new Date(utcMs).toISOString()}\n`);
        for (const row of converted) {
          process.stdout.write(`  ${row.zone.padEnd(22)} ${row.weekday.slice(0, 3)} ${row.date} ${row.time} ${row.label} (${row.offset})\n`);
        }
      }
      return 0;
    }

    if (cmd === 'convert') {
      const expr = args.join(' ').trim();
      if (!expr) {
        process.stderr.write('Usage: unambig convert "12.5 lakh" | unambig convert "10 TB to TiB" | unambig convert "100 Mbps to MB/s"\n');
        return 2;
      }
      const unitMatch = /^([+-]?[\d.,]+)\s*([A-Za-z°/]+(?:\s+[A-Za-z]+)?)\s+(?:to|in|->)\s+([A-Za-z°/]+(?:\s+[A-Za-z]+)?)$/i.exec(expr);
      if (unitMatch) {
        const num = Number(unitMatch[1].replace(/,/g, ''));
        const res = convertUnit(num, unitMatch[2], unitMatch[3]);
        if (!res) {
          process.stderr.write(`Cannot convert "${expr}" (unknown or incompatible units).\n`);
          return 2;
        }
        if (format === 'json') {
          process.stdout.write(JSON.stringify(res, null, 2) + '\n');
        } else {
          process.stdout.write(`${num} ${res.from} = ${formatMeasure(res.value)} ${res.to} (${res.dimension})\n`);
        }
        return 0;
      }
      const numRes = convertNumberExpr(expr);
      if (!numRes) {
        process.stderr.write(`Could not parse conversion expression "${expr}".\n`);
        return 2;
      }
      if (format === 'json') {
        process.stdout.write(JSON.stringify(numRes, null, 2) + '\n');
      } else {
        process.stdout.write(
          `Exact (Intl):   ${numRes.exactIntl}\n` +
          `Exact (India):  ${numRes.exactIndian}\n` +
          `Intl scale:     ${numRes.intlShort}\n` +
          `Indian scale:   ${numRes.indianShort}\n`
        );
      }
      return 0;
    }

    if (cmd === 'serve') {
      const port = flags.port ? Number(flags.port) : 4319;
      const host = flags.host ? String(flags.host) : '127.0.0.1';
      await startServer({ port, host });
      process.stdout.write(`unambig workbench listening at http://${host}:${port}\nPress Ctrl+C to stop.\n`);
      return new Promise(() => {}); // Keep server running until killed
    }

    // Gather inputs for check / fix / ics / csv
    /** @type {Array<{ filename: string, absPath: string | null, content: string }>} */
    const inputs = [];
    if (flags.stdin || (args.length === 0 && !flags.staged && !process.stdin.isTTY)) {
      inputs.push({
        filename: String(flags.filename ?? '<stdin>'),
        absPath: null,
        content: await readStdin(),
      });
    } else if (flags.staged) {
      for (const rel of getStagedFiles()) {
        const abs = path.resolve(rel);
        inputs.push({ filename: rel, absPath: abs, content: fs.readFileSync(abs, 'utf8') });
      }
      if (inputs.length === 0) {
        process.stdout.write('No staged prose, .ics, or .csv/.tsv files to check.\n');
        return 0;
      }
    } else {
      for (const target of args) {
        for (const abs of collectFiles(target, rootDir, config.ignorePaths ?? [])) {
          const rel = path.relative(process.cwd(), abs) || path.basename(abs);
          inputs.push({ filename: rel, absPath: abs, content: fs.readFileSync(abs, 'utf8') });
        }
      }
    }

    if (inputs.length === 0) {
      process.stderr.write('No files matched. Pass file paths, --staged, or --stdin.\n');
      return 2;
    }

    if (cmd === 'fix') {
      const fixResults = inputs.map((inp) => fixText(inp.content, { ...lintOpts, filename: inp.filename }));
      if (flags.write) {
        for (let i = 0; i < fixResults.length; i++) {
          const fr = fixResults[i];
          const inp = inputs[i];
          if (fr.changed && inp.absPath) {
            fs.writeFileSync(inp.absPath, fr.fixed, 'utf8');
            process.stdout.write(`Fixed ${fr.filename}: applied ${fr.appliedCount} deterministic fix(es), skipped ${fr.skippedCount} ambiguous item(s).\n`);
          } else {
            process.stdout.write(`Unchanged ${fr.filename} (${fr.skippedCount} non-auto-fixable item(s)).\n`);
          }
        }
      } else if (format === 'json') {
        process.stdout.write(formatJson(fixResults));
      } else {
        let anyDiff = false;
        for (const fr of fixResults) {
          if (fr.diff) {
            anyDiff = true;
            process.stdout.write(fr.diff);
          }
        }
        if (!anyDiff) {
          process.stdout.write('No deterministic fixes available.\n');
        }
      }
      return 0;
    }

    const entries = inputs.map((inp) => {
      const isIcs = cmd === 'ics' || /\.ics$/i.test(inp.filename);
      const isCsv = cmd === 'csv' || /\.(?:csv|tsv)$/i.test(inp.filename);
      const result = isIcs
        ? lintIcs(inp.content, { filename: inp.filename, audiences })
        : isCsv
        ? lintCsv(inp.content, { filename: inp.filename, delimiter: flags.delimiter })
        : lintText(inp.content, { ...lintOpts, filename: inp.filename });
      return { result, sourceText: inp.content };
    });
    const results = entries.map((e) => e.result);

    if (format === 'json') {
      process.stdout.write(formatJson(results));
    } else if (format === 'sarif') {
      process.stdout.write(formatSarif(results, VERSION));
    } else if (format === 'markdown') {
      process.stdout.write(formatMarkdown(results));
    } else if (format === 'diff') {
      for (const inp of inputs) {
        const fr = fixText(inp.content, { ...lintOpts, filename: inp.filename });
        if (fr.diff) process.stdout.write(fr.diff);
      }
    } else {
      process.stdout.write(formatPretty(entries, { color: useColor, verbose: Boolean(flags.verbose) }));
      if (cmd === 'ics' && results[0]?.events?.length) {
        process.stdout.write('\nAudience Times:\n');
        for (const ev of results[0].events) {
          process.stdout.write(`  • ${ev.title} (${ev.dtstart}${ev.tzid ? ` [${ev.tzid}]` : ''})\n`);
          for (const t of ev.times) {
            process.stdout.write(`      ${t.zone.padEnd(22)} ${t.weekday.slice(0, 3)} ${t.date} ${t.time} ${t.label} (${t.offset})\n`);
          }
        }
      }
    }

    return shouldFail(results, failOn) ? 1 : 0;
  } catch (err) {
    process.stderr.write(`Error: ${/** @type {Error} */ (err).message}\n`);
    return 2;
  }
}
