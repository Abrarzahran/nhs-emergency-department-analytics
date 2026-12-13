# Progress (Phase 1)

Verified on 13 Dec 2026 in the build container. Everything below marked "run" was actually executed.

| Check | Result |
|---|---|
| `npm run typecheck` | run, clean |
| `npm run lint` | run, clean |
| `npm test` (Vitest) | run, 10 files, 49 tests passing |
| `npm run build` | run, succeeds; PWA service worker generated |
| `npm run e2e` (Playwright, Chromium) | run, 11 tests passing |
| Screenshots 390x844, 430x932, 1440x900 | taken with synthetic data, 9 routes each; 6 kept in `docs/screenshots` |
| `npm audit` | run: 4 moderate advisories in build tooling (glob/minimatch via the PWA build chain). Not shipped to the browser. Fix needs a breaking upgrade, not applied |

## Built
Home dashboard with configurable widgets; Finance (accounts, transactions, splits, transfers, drawings, bills and obligations, debts and receivables, bank CSV import with presets, preview, dedupe and history, reconciliation, projections); EXTERMA (jobs, customers, money, invoices, quotes, service reports, growth, scalability and hiring scenario, historical snapshots); Career (pipeline, contacts, offer comparison); Education; Skills (evidence rules); Goals (hierarchy, daily focus, check-in, weekly score); Reviews (weekly, monthly, quarterly); Personal (private notes, decision journal); Calendar with ICS import and export and time tracking; Health (manual logs, `/log` deep link); Integrations status page; Settings (profile, targets, preferences, categories and rules, backup and restore, trash, storage, screen lock, reset); global search; quick add; in-app alerts; PWA install and offline.

## Not verified or not done
- Not tested on a real iPhone or in Safari. iOS install, splash screens and storage behaviour are unverified.
- Playwright covers 11 critical flows, not every screen. Most features were exercised by unit tests and page-load screenshots only.
- Bank CSV presets for Santander and Starling are built from column-name assumptions, not from real exports. Check a real file in the preview step before importing.
- UK tax figures in the hiring model are placeholders.
- No push notifications, no sync, no Gmail, Calendar OAuth, Drive, Open Banking or AI (Phases 2 to 4).
- Not deployed. No remote hosting, no repository was made private, no cost incurred.
