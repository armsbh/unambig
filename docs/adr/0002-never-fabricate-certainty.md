# ADR 0002: Never Fabricate Certainty in Auto-Fixes

## Status
Accepted (2027-01-01)

## Context
An auto-fixer that silently turns `03/04/2027` into `2027-03-04` has a 50% chance of corrupting meaning worse than leaving it untouched.

## Decision
Split findings into two classes:
1. **Provably deterministic fixes** (`autoFixable: true`): DST abbreviation errors on a known date (`EST -> EDT`), wrong weekday for a given calendar date (`Tuesday -> Thursday`), broken cross-timezone arithmetic, exact Indian/Western scale math errors, exact unit conversion errors, and date/number normalization *only* when the user explicitly supplies `--date-order` or `--number-format`.
2. **Genuine ambiguities** (`autoFixable: false`): Reported with explicit candidate interpretations and suggested canonical phrasing, never mutated automatically by `fix`.

## Consequences
- **Positive:** `unambig fix` is safe to run automatically in pipelines and satisfies idempotency (`fix(fix(x)) === fix(x)`).
- **Negative:** Users still make the judgment call on genuinely ambiguous values — which is the honest, correct behavior.
