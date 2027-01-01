/**
 * Project configuration loader (.unambigrc.json) and simple glob matching.
 */

import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_CONFIG = {
  profile: 'balanced',
  dateOrder: 'auto',
  numberFormat: 'auto',
  defaultCurrency: 'auto',
  audiences: ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'UTC'],
  checkPast: false,
  ignoreRules: [],
  ignorePaths: ['node_modules/**', '.git/**', 'dist/**', 'coverage/**'],
};

/**
 * Walks up from `startDir` looking for `.unambigrc.json`.
 * @param {string} startDir
 */
export function loadConfig(startDir = process.cwd()) {
  let dir = path.resolve(startDir);
  while (true) {
    const candidate = path.join(dir, '.unambigrc.json');
    if (fs.existsSync(candidate)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        return {
          path: candidate,
          rootDir: dir,
          config: { ...DEFAULT_CONFIG, ...parsed },
        };
      } catch (err) {
        throw new Error(`Failed to parse ${candidate}: ${/** @type {Error} */ (err).message}`);
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return { path: null, rootDir: path.resolve(startDir), config: { ...DEFAULT_CONFIG } };
}

/**
 * Converts a basic glob pattern (`**`, `*`, `?`) to a RegExp for POSIX-normalized paths.
 * @param {string} pattern
 */
function globToRegex(pattern) {
  const norm = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  let re = '^';
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i];
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      re += '\\' + ch;
    } else {
      re += ch;
    }
  }
  re += '$';
  return new RegExp(re);
}

/**
 * Returns true if `relPath` matches any ignore glob.
 * @param {string} relPath
 * @param {string[]} patterns
 */
export function isIgnoredPath(relPath, patterns) {
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  return patterns.some((p) => {
    const clean = p.replace(/\\/g, '/');
    return globToRegex(clean).test(norm) || (clean.endsWith('/**') && norm.startsWith(clean.slice(0, -2)));
  });
}
