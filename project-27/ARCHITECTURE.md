# Architecture

## Stack
Vite, React 19, TypeScript (strict), Tailwind v4, react-router, Dexie (IndexedDB), Recharts, vite-plugin-pwa (Workbox, `registerType: prompt`). Tests: Vitest with fake-indexeddb, Playwright. No runtime network calls.

## Layout
- `src/db`: Dexie schema (`db.ts`), entity types (`types.ts`). Hooks stamp `createdAt/updatedAt` and write an audit log. Soft delete via `deletedAt`.
- `src/domain`: pure logic (finance, bank import, EXTERMA metrics, career funnel, education classification, skills evidence rules, weekly execution score, alerts, ICS, backup). Unit tested.
- `src/features`: one folder per area. `src/ui`: primitives, forms, charts. `src/layout`: shell, nav, search, quick add.
- `src/hooks/data.ts`: `useRows` and `useSetting` over `useLiveQuery`, so every screen updates when data changes.

## Data rules
- Money: integer pence. Dates: `YYYY-MM-DD` in Europe/London; instants in UTC ISO.
- Accounts have an ownership of mine, held or business. Held and business accounts are excluded from personal net worth, income and spend.
- Transfers are two linked legs excluded from cash flow. EXTERMA drawings count as personal income and never as business revenue.
- Bank import is idempotent: hash of account, date, amount, normalised description and occurrence index. Manual entries with the same date and amount are flagged.
- A historical EXTERMA snapshot covers a date window. Ledger records inside that window are excluded from totals, so nothing is double counted. Snapshot spend is allocated to months by revenue share and shown as an estimate.

## Security model (Phase 1)
- Data never leaves the device. No analytics, no third-party scripts, fonts bundled. A strict CSP is set in `public/_headers`.
- Screen lock (PBKDF2, 150k iterations) hides the UI. It is not encryption of the IndexedDB contents.
- Backups are plaintext JSON and are as sensitive as the data itself.
- Private notes (reflections, decisions) are excluded from global search and flagged for exclusion from any future AI feature.

## Phase 2 sketch (Supabase)
Tables mirror Dexie stores, each with `id uuid pk`, `user_id uuid default auth.uid()`, `updated_at`, `deleted_at`, `data jsonb` or typed columns. RLS on every table: `using (user_id = auth.uid()) with check (user_id = auth.uid())`. Sync pulls rows with `updated_at > last_sync`, pushes local rows changed since, resolves by latest `updatedAt`. Attachments in a private bucket with per-user path policies. Service-role keys are never shipped to the client.

## Open Banking options (Phase 3, none enabled)
GoCardless Bank Account Data, TrueLayer, Yapily. All require a developer account, consent flows and may charge per connection. Confirm current pricing and whether a personal-use tier exists before approving. Never screen scraping.

## Indicative costs
| Item | Phase 1 | Later |
|---|---|---|
| Hosting (Cloudflare Pages) | £0 | £0 on free tier |
| Domain | optional | roughly £10 to £15 a year |
| Supabase | not used | free tier may suffice; Pro is paid |
| Open Banking | not used | provider dependent, check before approving |
| AI | not used | usage based |
These are indicative and unverified for your account. Nothing is enabled without your approval.

## Known limitations
No multi-device sync, no push, no HealthKit, ICS recurrence not expanded, Safari may evict data of non-installed sites, tax rates are placeholders.
