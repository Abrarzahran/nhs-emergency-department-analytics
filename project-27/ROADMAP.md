# Roadmap

## Phase 1 (this repository): local-first PWA. Built.
See `PROGRESS.md` for the verified status of each area.

## Phase 2: sync and integrations (not started, needs your credentials and approval)
- Supabase project, Postgres schema mirroring the Dexie tables, row-level security (`user_id = auth.uid()`), email or passkey auth, encrypted storage of attachments.
- Sync engine using the existing `updatedAt` and `deletedAt` fields (last-write-wins per record, conflicts logged).
- Gmail (read-only) review inbox for invoices, bills and application replies. Google Calendar and Drive read access. No automatic edits or deletes.
- Cloudflare Pages deployment behind authentication.

## Phase 3: bank sync and notifications (not started)
- Open Banking through an FCA-authorised aggregator (GoCardless Bank Account Data, TrueLayer or Yapily). Consent flow only. Provider pricing must be approved first.
- Web push where the platform allows (iOS requires the installed PWA and iOS 16.4+), email digests, PDF/CSV reports.

## Phase 4: optional AI layer (not started)
- Opt-in only. Excludes Personal reflections and the decision journal. Derived summaries are labelled and never count as skill evidence.

## Known Phase 1 limitations
- Single device, no sync. Backups are manual.
- Screen lock is not encryption.
- ICS import does not expand recurring events. Non-London time zones in ICS are read as London time.
- No push notifications. Alerts show in-app only.
- No HealthKit. Workouts and sleep are manual or via Shortcuts deep link.
- UK tax figures in the hiring model are editable placeholders and must be checked against HMRC.


## Security and banking addendum
Done: vault, encryption at rest, auto-lock, passkeys (PRF only), encrypted backups, Starling connector and backend, sync engine, Connected accounts, review inbox, recurring detection, bank alerts.
Needs you: Cloudflare Pages project and secrets, a Starling token, first live sync, Santander provider decision and any cost approval, iPhone testing.
Next: live Starling verification and field fixes, Santander connector once a provider is chosen, consent renewal flow, Supabase sync (Phase 2) with RLS only if you want cross-device.
