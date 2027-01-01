/**
 * Precomputed line-start index for O(log n) offset -> (line, column) lookups.
 * Lines and columns are 1-indexed.
 */
export class LineIndex {
  /** @param {string} text */
  constructor(text) {
    this.text = text;
    /** @type {number[]} */
    this.starts = [0];
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10 /* \n */) {
        this.starts.push(i + 1);
      }
    }
  }

  /**
   * @param {number} offset
   * @returns {{ line: number, column: number }}
   */
  positionAt(offset) {
    const clamped = Math.max(0, Math.min(offset, this.text.length));
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid] <= clamped) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return {
      line: lo + 1,
      column: clamped - this.starts[lo] + 1,
    };
  }

  /**
   * Returns the full text of the 1-indexed line (without trailing \r or \n).
   * @param {number} lineNumber
   * @returns {string}
   */
  lineText(lineNumber) {
    const idx = lineNumber - 1;
    if (idx < 0 || idx >= this.starts.length) return '';
    const start = this.starts[idx];
    const nextStart = idx + 1 < this.starts.length ? this.starts[idx + 1] : this.text.length;
    let end = nextStart;
    if (end > start && this.text.charCodeAt(end - 1) === 10) end--;
    if (end > start && this.text.charCodeAt(end - 1) === 13) end--;
    return this.text.slice(start, end);
  }

  get lineCount() {
    return this.starts.length;
  }
}

/**
 * Returns true if two half-open spans [aStart, aEnd) and [bStart, bEnd) overlap.
 * @param {number} aStart
 * @param {number} aEnd
 * @param {number} bStart
 * @param {number} bEnd
 */
export function spansOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Finds the start and end offsets of the line containing `offset`.
 * @param {string} text
 * @param {number} offset
 * @returns {{ start: number, end: number }}
 */
export function lineBoundsAt(text, offset) {
  const start = text.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
  let end = text.indexOf('\n', offset);
  if (end === -1) end = text.length;
  if (end > start && text.charCodeAt(end - 1) === 13) end--;
  return { start, end };
}

/**
 * Returns surrounding context around [start, end) on the same line.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @param {number} [radius=80]
 */
export function windowAround(text, start, end, radius = 80) {
  const { start: lStart, end: lEnd } = lineBoundsAt(text, start);
  const wStart = Math.max(lStart, start - radius);
  const wEnd = Math.min(lEnd, end + radius);
  return {
    text: text.slice(wStart, wEnd),
    offset: wStart,
    before: text.slice(wStart, start),
    after: text.slice(end, wEnd),
  };
}
