# Roadmap

## Shipped in v1.0.0

- Zero-dependency isomorphic ES-module engine (`src/core/*`) running identically in Node.js and browsers.
- 50 deterministic rules covering calendar integrity, IANA DST gaps/folds, cross-timezone arithmetic, weekday rollover, Indian/international numeric scales, currencies, SI/IEC & US/Imperial units, commitments, RFC 5545 `.ics`, and RFC 4180 `.csv`.
- Safe deterministic auto-fixer (`fix`) with unified diffs and strict idempotency guarantee.
- Multi-format CLI (`pretty`, `json`, `sarif`, `markdown`, `diff`), `--staged` git check, `resolve`, `convert`, `rules`, `explain`, and `init`.
- Local offline interactive web workbench (`unambig serve`) with live underline overlays, diff view, `.ics`/`.csv` drag-and-drop auditing, converter, and rule catalog.
- Hand-labeled precision/recall benchmark corpus, property-based DST invariants, and Unicode fuzz tests.

## Next 30 Days

- Pre-commit hook installer (`unambig install-hook`) with zero Husky dependency.
- Locale-aware Markdown table auditing (detect mixed DMY/MDY or mixed currency symbols inside a single Markdown table column).
- Extended seasonal abbreviation coverage (Chile, Brazil, Mexico, Egypt, Morocco historical shifts) and localized month/weekday parsing (Spanish, French, German, Hindi transliteration).

## Next 90 Days

- **VS Code extension** built directly on `src/index.mjs` (squiggly diagnostics + quick-fix code actions, zero network calls).
- **Browser extension (Manifest V3)** for Gmail, Slack Web, Teams, Notion, and Google Docs — highlights silent ambiguities right before you click Send.
- **Language Server Protocol (LSP)** wrapper for Neovim, Helix, Zed, and JetBrains editors.

## Next 365 Days

- GitHub Action marketplace wrapper emitting inline PR annotations via SARIF 2.1.0.
- Optional `.docx` / `.pdf` pre-send auditor via clean pluggable text extractors while keeping the core package zero-dependency.
- Custom team glossary/convention rules inside `.unambigrc.json` (e.g., enforce company fiscal year, default billing currency, and approved timezone pairings).
