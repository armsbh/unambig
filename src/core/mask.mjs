/**
 * Length-preserving masker that replaces non-prose spans (code blocks, inline
 * code, URLs, emails, semver, IPv4, UUIDs, git SHAs, file paths, HTML comments)
 * with ASCII spaces while preserving newlines.
 *
 * Character offsets in `masked` are 1:1 identical to offsets in `original`.
 */

/**
 * Replace characters in range [start, end) preserving \n and \r.
 * @param {string[]} chars
 * @param {number} start
 * @param {number} end
 */
function blankRange(chars, start, end) {
  for (let i = start; i < end && i < chars.length; i++) {
    const ch = chars[i];
    if (ch !== '\n' && ch !== '\r') {
      chars[i] = ' ';
    }
  }
}

/**
 * Parses inline suppression directives:
 * - `unambig-ignore` / `unambig-ignore: RULE1, RULE2` (same line or next line)
 * - `unambig-ignore-next-line` / `unambig-ignore-next-line: RULE1, RULE2`
 * - `unambig-disable` / `unambig-enable` (block)
 *
 * Works inside HTML/Markdown comments `<!-- ... -->`, `// ...`, or `# ...`.
 *
 * @param {string} text
 * @returns {{
 *   isSuppressed: (line: number, ruleId: string) => boolean,
 *   directives: Array<{ line: number, kind: string, rules: string[] | null }>
 * }}
 */
export function parseSuppressions(text) {
  const lines = text.split(/\r?\n/);
  /** @type {Map<number, Set<string> | 'ALL'>} */
  const lineRules = new Map();
  /** @type {Array<{ line: number, kind: string, rules: string[] | null }>} */
  const directives = [];
  /** @type {Set<string> | 'ALL' | null} */
  let blockDisabled = null;

  /** @param {number} lineNo @param {string[] | null} rules */
  const addLineRule = (lineNo, rules) => {
    const existing = lineRules.get(lineNo);
    if (existing === 'ALL') return;
    if (!rules || rules.length === 0) {
      lineRules.set(lineNo, 'ALL');
      return;
    }
    const set = existing instanceof Set ? existing : new Set();
    for (const r of rules) set.add(r.toUpperCase());
    lineRules.set(lineNo, set);
  };

  /** @param {string | undefined} raw */
  const parseRuleList = (raw) => {
    if (!raw) return null;
    const cleaned = raw.replace(/-->|\*\/$/g, '').trim();
    if (!cleaned) return null;
    const list = cleaned
      .split(/[,\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[A-Z]{2,6}\d{3}$/.test(s));
    return list.length > 0 ? list : null;
  };

  const re = /unambig-(ignore-next-line|ignore-file|ignore|disable|enable)(?:[\s:]+([A-Z0-9,\s]+))?/gi;
  let fileIgnored = false;
  /** @type {Set<string>} */
  const fileIgnoredRules = new Set();

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const line = lines[i];

    if (blockDisabled === 'ALL') {
      addLineRule(lineNo, null);
    } else if (blockDisabled instanceof Set) {
      addLineRule(lineNo, [...blockDisabled]);
    }

    re.lastIndex = 0;
    let m;
    while ((m = re.exec(line)) !== null) {
      const kind = m[1].toLowerCase();
      const rules = parseRuleList(m[2]);
      directives.push({ line: lineNo, kind, rules });

      if (kind === 'ignore-file') {
        if (!rules) {
          fileIgnored = true;
        } else {
          for (const r of rules) fileIgnoredRules.add(r);
        }
      } else if (kind === 'ignore-next-line') {
        addLineRule(lineNo + 1, rules);
      } else if (kind === 'ignore') {
        addLineRule(lineNo, rules);
      } else if (kind === 'disable') {
        if (!rules) {
          blockDisabled = 'ALL';
        } else if (blockDisabled !== 'ALL') {
          const next = blockDisabled instanceof Set ? blockDisabled : new Set();
          for (const r of rules) next.add(r);
          blockDisabled = next;
        }
      } else if (kind === 'enable') {
        if (!rules) {
          blockDisabled = null;
        } else if (blockDisabled instanceof Set) {
          for (const r of rules) blockDisabled.delete(r);
          if (blockDisabled.size === 0) blockDisabled = null;
        }
      }
    }
  }

  return {
    directives,
    isSuppressed(line, ruleId) {
      const upper = ruleId.toUpperCase();
      if (fileIgnored || fileIgnoredRules.has(upper)) return true;
      const entry = lineRules.get(line);
      if (!entry) return false;
      return entry === 'ALL' || entry.has(upper);
    },
  };
}

/**
 * Produces a length-preserving masked version of `text` for prose scanning.
 * Preserves line breaks and character indices.
 *
 * @param {string} text
 * @param {{ markdown?: boolean }} [options]
 * @returns {{ masked: string, suppressions: ReturnType<typeof parseSuppressions> }}
 */
export function maskText(text, options = {}) {
  const markdown = options.markdown !== false;
  const chars = Array.from(text);
  const suppressions = parseSuppressions(text);

  if (markdown) {
    // 1. Mask fenced code blocks (``` or ~~~)
    const fenceRe = /(^|\r?\n)([ \t]*)(`{3,}|~{3,})[^\r\n]*\r?\n[\s\S]*?(?:\r?\n[ \t]*\3[ \t]*(?=\r?\n|$)|$)/g;
    let m;
    while ((m = fenceRe.exec(text)) !== null) {
      blankRange(chars, m.index, m.index + m[0].length);
    }

    // 2. Mask HTML comments <!-- ... -->
    const commentRe = /<!--[\s\S]*?-->/g;
    while ((m = commentRe.exec(text)) !== null) {
      blankRange(chars, m.index, m.index + m[0].length);
    }

    // 3. Mask inline code spans (`...` or ``...``) on single line
    const inlineCodeRe = /(`+)([^`\r\n]+?)\1/g;
    while ((m = inlineCodeRe.exec(text)) !== null) {
      // Only mask if not already inside a fenced block
      if (chars[m.index] !== ' ' || text[m.index] === ' ') {
        blankRange(chars, m.index, m.index + m[0].length);
      }
    }

    // 4. Mask markdown link targets ](url) while keeping visible [label]
    const mdLinkRe = /\]\(([^)\r\n]+)\)/g;
    while ((m = mdLinkRe.exec(text)) !== null) {
      blankRange(chars, m.index + 2, m.index + m[0].length - 1);
    }

    // 5. Mask markdown image syntax targets ![alt](src) -> keep alt
    const mdRefDefRe = /(^|\r?\n)\[[^\]]+\]:\s*\S+/g;
    while ((m = mdRefDefRe.exec(text)) !== null) {
      blankRange(chars, m.index, m.index + m[0].length);
    }
  }

  // Apply non-prose token masks on the already-partially-masked string
  const current = () => chars.join('');
  /** @param {RegExp} re */
  const maskPattern = (re) => {
    const src = current();
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      blankRange(chars, m.index, m.index + m[0].length);
    }
  };

  // URLs
  maskPattern(/https?:\/\/[^\s<>"')\]]+/gi);
  // Email addresses
  maskPattern(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g);
  // UUIDs
  maskPattern(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi);
  // Semantic versions & dotted software versions: v1.2.3, 1.2.3-beta.1, node 20.11.1, 18.18.0
  maskPattern(/(?<![A-Za-z0-9])v?\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?(?:\+[A-Za-z0-9.-]+)?\b/g);
  // IPv4 addresses (optionally with CIDR /24 or :port)
  maskPattern(/\b(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2}|:\d{1,5})?\b/g);
  // Windows file paths like C:\foo\bar or D:/baz/qux
  maskPattern(/\b[A-Za-z]:[\\/][^\s"'<>|]+/g);
  // Unix-like paths: require ./ ../ ~/ prefix, OR at least one alphabetic segment
  // so numeric dates like 14/03/2027 are never mistaken for "/03/2027" file paths.
  maskPattern(/(?<![A-Za-z0-9])(?:\.{1,2}|~)\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*(?:\.[A-Za-z0-9]+)?/g);
  maskPattern(/(?<![A-Za-z0-9])\/(?=[A-Za-z0-9._/-]*[A-Za-z])[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)+(?:\.[A-Za-z0-9]+)?/g);
  // Relative code paths like src/foo/bar.mjs
  maskPattern(/\b[A-Za-z][A-Za-z0-9._-]*\/[A-Za-z0-9._-]+\/[A-Za-z0-9._/-]+\b/g);
  // ISO 8601 full timestamps stay visible (handled by rules so we know exact anchor),
  // mask only long hex hashes (commit SHAs >= 12 chars)
  maskPattern(/\b[0-9a-f]{12,64}\b/gi);
  // MIME types like application/json, text/plain
  maskPattern(/\b(?:application|text|image|audio|video|multipart|font)\/[a-z0-9.+-]+\b/gi);
  // Markdown inline HTML tags (e.g. <br>, <span class="...">)
  if (markdown) {
    maskPattern(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^>\r\n]*)?\/?>/g);
  }
  // Ignore directive comments in plain text mode (// unambig-..., # unambig-...)
  maskPattern(/(?:\/\/|#)\s*unambig-[^\r\n]*/gi);

  return { masked: chars.join(''), suppressions };
}
