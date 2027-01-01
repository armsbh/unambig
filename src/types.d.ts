export type Severity = 'error' | 'warning' | 'info';
export type Profile = 'relaxed' | 'balanced' | 'strict' | 'india-global';
export type Category =
  | 'calendar'
  | 'timezone'
  | 'numeric'
  | 'currency'
  | 'units'
  | 'commitments'
  | 'ics'
  | 'csv';

export interface Diagnostic {
  ruleId: string;
  category: Category;
  severity: Severity;
  start: number;
  end: number;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  raw: string;
  message: string;
  explanation: string;
  suggestion: string;
  candidates: string[];
  replacement: string | null;
  autoFixable: boolean;
  meta: Record<string, unknown>;
}

export interface LintOptions {
  filename?: string;
  markdown?: boolean;
  profile?: Profile;
  refDate?: string | Date;
  dateOrder?: 'auto' | 'dmy' | 'mdy' | 'ymd';
  numberFormat?: 'auto' | 'us' | 'eu' | 'in';
  defaultCurrency?: string;
  audiences?: string[];
  checkPast?: boolean;
  ignoreRules?: string[];
  onlyRules?: string[] | null;
}

export interface LintResult {
  filename: string;
  profile: string;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  counts: { error: number; warning: number; info: number; total: number; autoFixable: number };
  byCategory: Record<string, number>;
  byRule: Record<string, number>;
  context: {
    refDate: string;
    inferredDateOrder: 'dmy' | 'mdy' | 'mixed' | 'unknown';
    dateOrderConflict: boolean;
    inferredNumberStyle: 'us' | 'eu' | 'mixed' | 'unknown';
    numberStyleConflict: boolean;
    explicitCurrencies: string[];
    regionHints: string[];
    isMultiRegion: boolean;
    audiences: string[];
  };
  diagnostics: Diagnostic[];
}

export interface FixResult {
  filename: string;
  original: string;
  fixed: string;
  changed: boolean;
  appliedCount: number;
  skippedCount: number;
  applied: Diagnostic[];
  diff: string;
  before: LintResult;
  after: LintResult;
}

export interface RuleMeta {
  id: string;
  title: string;
  category: Category;
  severity: Severity;
  profiles: Profile[];
  autoFixable: boolean | 'conditional';
  summary: string;
  rationale: string;
  badExample: string;
  goodExample: string;
}

export function lintText(text: string, options?: LintOptions): LintResult;
export function fixText(text: string, options?: LintOptions): FixResult;
export function lintIcs(content: string, options?: { filename?: string; audiences?: string[] }): any;
export function lintCsv(content: string, options?: { filename?: string; delimiter?: string }): any;
export function convertUnit(
  value: number,
  fromRaw: string,
  toRaw: string
): { value: number; from: string; to: string; dimension: string } | null;
export function convertNumberExpr(expr: string): {
  value: number;
  exactIntl: string;
  exactIndian: string;
  intlShort: string;
  indianShort: string;
} | null;
export const RULE_CATALOG: RuleMeta[];
export const RULE_MAP: Map<string, RuleMeta>;
export function renderRulesMarkdown(): string;
