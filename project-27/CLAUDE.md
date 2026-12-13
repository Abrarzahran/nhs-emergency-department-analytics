# PROJECT 27: working rules for Claude Code

Personal operating system. Local-first, installable PWA. Phase 1 is complete in this folder; Phases 2 to 4 are not started.

## Commands
- `npm run dev` start dev server. `npm run build` typecheck and production build. `npm run preview` serve the build on :4173.
- `npm run typecheck`, `npm run lint`, `npm test` (vitest), `npm run e2e` (Playwright, builds and serves first), `npm run assets` (regenerate icons and splash).
- Playwright uses the pre-installed Chromium at `/opt/pw-browsers/chromium`. Do not run `playwright install`.

## Hard rules (from the owner)
- All data is sensitive. Never commit personal data, exports, backups, `.env` files or anything under `personal/`.
- The parent GitHub repository is PUBLIC. No real names, birthdays, financial figures or EXTERMA data may appear in source, tests, fixtures or screenshots. Test data must be obviously synthetic.
- Never handle banking passwords. No screen scraping. Bank data comes from user-supplied CSV in Phase 1, official Open Banking in Phase 3.
- No analytics, trackers or third-party scripts. No paid services or spend without explicit approval.
- Never fabricate data, test results or completed work. Use empty states, not invented numbers. Label anything awaiting credentials.
- Personal reflections and decisions stay out of search and out of any external or AI service.
- Do not auto-modify or delete calendar events, emails or files in external systems.
- Do not open PRs unless asked.

## Conventions
- Money is integer pence everywhere (`src/lib/money.ts`). Never use floats for money.
- Dates are `YYYY-MM-DD` keys in Europe/London; instants are UTC ISO strings (`src/lib/dates.ts`). Do not use `new Date()` arithmetic for calendar logic.
- Every record has `id`, `createdAt`, `updatedAt`, `deletedAt`. Delete with `remove()` (tombstone). Use `create`/`patch` from `src/db/db.ts`, which maintain timestamps and the audit log.
- Domain logic is pure and lives in `src/domain/`, with tests in `tests/`. UI lives in `src/features/`.
- Every derived figure shows its provenance with `ProvBadge` (Manual, Imported, Historical, Estimate, Calculated, Projection, No data).
- Transfers and drawings never count as spend or business revenue. Snapshot windows exclude ledger records inside them.
- Skills: AI summaries never count as evidence. Weekly score: paused weeks are not scored, no streaks.
- Schema changes need a Dexie version bump with an upgrade path, plus backup `schemaVersion` handling.

## Security and banking (added)
- The database is encrypted at rest (`src/db/encryption.ts`). Tests set a synthetic key in `tests/setup.ts`. Never read or write `db` before the vault is unlocked. Use `nav()` in e2e instead of `page.goto` after setup, because a reload locks the app.
- No `console.*` (eslint enforces it). Never log financial data.
- Bank tokens exist only in the backend environment. The `banking` setting (sync key) is excluded from backups (`SECRET_SETTINGS`).
- Automation only suggests. Anything uncertain goes to the review inbox. Never overwrite a transaction with `userConfirmed`.
- Do not claim Starling works live, or that Santander is connected, until a real run has happened.
