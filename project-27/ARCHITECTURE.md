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


## Security model (added with the vault)

**Threat model.** Protects data at rest against someone who obtains a copy of the browser storage (a lost or stolen phone, a backup, a disk image) without the password, recovery key or passkey. It does not protect against malware or an attacker using the unlocked app, a compromised device, or a weak password guessed offline.

**Keys.** A random 256-bit data key (DEK) encrypts the database. It is stored only wrapped (AES-256-GCM) by: a password key (PBKDF2-SHA256, 600,000 iterations), a recovery key (192 random bits, HKDF), and optionally a passkey (WebAuthn PRF output, HKDF). Wrapped keys and non-secret parameters live in localStorage (`p27-vault`). The DEK exists only in page memory while unlocked and is zeroed on lock. A reload locks the app. No custom primitives: WebCrypto for key derivation and wrapping, `@noble/ciphers` AES-GCM for the database layer (synchronous, because IndexedDB transactions cannot span async WebCrypto calls).

**Database.** A Dexie DBCore middleware (`src/db/encryption.ts`, below the hooks) encrypts each row into one AES-GCM blob bound to `table:id`, so moving ciphertext between records fails authentication. Primary keys and indexed fields stay plaintext because IndexedDB must query them: record ids, dates, account ids, kinds, stages, import hashes and bank transaction ids. Amounts, descriptions, names, notes, reflections, contacts, settings, the audit log and safety copies are inside the ciphertext. Once the vault exists, a stored row without ciphertext is rejected.

**Locking.** Manual lock button, inactivity (min 15 s) and background timeout, default 60 s, configurable, or immediately on leaving. A privacy cover is rendered synchronously when the page is hidden so the app-switcher snapshot is blank (**unverified on a real iPhone**). Failed unlocks back off after 5 attempts (30 s doubling to 1 h). This delay is stored locally, so it does not stop an attacker who copies the data and guesses offline. Password length (12+) is the real defence.

**Passkeys.** WebAuthn passkeys with the PRF extension, used only if the authenticator supports PRF, because only PRF yields a secret that can wrap the key. Without it a passkey cannot protect local data, so it is refused and not stored. There is no server, so no assertion is verified. The protection is that the authenticator releases the PRF secret only after user verification. This is **not** native iOS Face ID. Whether an iOS Home Screen web app exposes PRF is unknown and needs a physical iPhone.

**Backups.** Encrypted export (AES-256-GCM, PBKDF2 600k, own passphrase) is the default. Unencrypted export needs confirmation. The sync API key is never exported.

**Lost or stolen phone.** Data is ciphertext without the secrets. Lock timeout and the phone's passcode are the first barrier. If the password is weak, offline guessing is possible. Consider changing banking tokens: revoke the Starling token in its portal and rotate `SYNC_API_KEY`. Restore from an encrypted backup on a new device. With no password, no recovery key and no backup, the data is gone. That is by design.

**Not done / limits.** No remote wipe. No server-side copy. Secrets in a JS heap cannot be reliably scrubbed. The plaintext metadata above is visible. `npm audit` still reports 4 moderate dev-tool advisories. The repo is public: deploy from a private copy.

## Banking layer
See `docs/BANKING.md`. Modules: `src/banking/` (types, client, sync, Starling connector and handler, auto-sync), `src/domain/bankSync.ts` (pure planner), `src/domain/rules.ts` (rules and learning), `src/domain/review.ts` (review inbox), `src/domain/recurring.ts` (recurring detection), `functions/api/banking/` (backend). Schema v2 adds `connections`, `syncLogs`, `txns.externalId` and optional account and transaction fields, with no data migration. v1 backups still restore.
