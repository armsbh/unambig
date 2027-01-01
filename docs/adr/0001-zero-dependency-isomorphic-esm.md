# ADR 0001: Zero-Dependency Isomorphic ES Modules

## Status
Accepted (2027-01-01)

## Context
Users paste sensitive drafts (contracts, salary memos, internal runbooks, client schedules) and run linters in constrained environments (CI, air-gapped machines, fresh clones, browsers). Heavy dependency graphs introduce supply-chain risk, slow startup, version churn, and build complexity.

## Decision
Implement the entire engine, format parsers, CLI, reporters, HTTP server, and web workbench as pure ES Modules (`"type": "module"`) targeting Node.js `>=18.18` and modern browsers with **zero runtime or dev dependencies**, paired with `src/types.d.ts` for TypeScript consumers.

## Consequences
- **Positive:** Instant startup, zero `npm install`, zero supply-chain exposure, identical diagnostics in CLI and browser, trivial auditing.
- **Negative:** We own small clean implementations of RFC 4180 CSV, RFC 5545 iCalendar, unified diffs, and CLI flag parsing — mitigated by strict unit, property, and fuzz tests.
