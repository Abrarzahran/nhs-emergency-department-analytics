# Bank connections

Read-only. Balances and transactions only. No payment initiation, no bank passwords, no screen scraping.

## Status

| Bank | Route | State |
|---|---|---|
| Starling (personal) | Personal access token, via the sync backend | Built and unit tested against hand-written fixtures. **Not yet run against a live account.** |
| Starling (business) | Same, with a second token | Built. **Whether Starling issues personal access tokens for business accounts is unconfirmed.** If it does not, use CSV or an Open Banking provider. |
| Santander UK | Open Banking provider | **Not built.** No provider chosen, nothing signed up to. |
| Anything else | CSV import | Works today, no connection needed. |

Nothing is presented as connected unless a sync has actually succeeded. With no backend deployed, the Connected page says so.

## Starling (verified from Starling's developer docs)
- A personal access token is created in the Starling developer portal after linking your customer account. It does not expire. You pick its scopes.
- Needed scopes (read only): `account:read`, `account-list:read`, `balance:read`, `transaction:read`, `space:read` (Savings Spaces).
- Production OAuth for third-party apps needs AISP/PISP regulatory approval, so a personal token is the right route for one person.
- The token is a long-lived secret. Anyone holding it can read that account. Revoke it in the portal if the backend or its settings are ever exposed.

Endpoint shapes used (`src/banking/starling.ts`) follow the public v2 docs from memory of them: `/api/v2/accounts`, `/accounts/{uid}/balance`, `/feed/account/{uid}/category/{cat}/transactions-between`, `/account/{uid}/savings-goals`. Parsing is tolerant and any unexpected shape becomes a `BAD_RESPONSE` error rather than guessed data. **First live run is the real test.** Expect to adjust field names if Starling differs.

## Architecture
```
Browser (encrypted local DB)  --Bearer SYNC_API_KEY-->  /api/banking/starling  --Bearer PAT-->  api.starlingbank.com
```
- Backend: a Cloudflare Pages Function (`functions/api/banking/starling.ts`), same origin as the app, so the CSP stays `connect-src 'self'`.
- The Starling token lives only in the Pages project's encrypted environment variables. Never in the browser, the bundle, Git, KV or logs.
- The backend stores no financial data. It authenticates the request (constant-time key check, uniform 401), makes GET requests only, normalises the response and returns it with `Cache-Control: no-store`. Upstream error text is never forwarded.
- The browser stores the sync key inside the encrypted database. It is excluded from backups and kept across restores.
- The service worker has `NetworkOnly` for `/api/` and never caches API responses.

### Set up (needs you)
1. Create a free Cloudflare account and a Pages project from a **private** copy of this app (the current repo is public).
2. In the Pages project, add secrets: `SYNC_API_KEY` (a long random string), `STARLING_PAT_PERSONAL`, optionally `STARLING_PAT_BUSINESS`.
3. Deploy. Open the app, Finance, Connected, paste the sync key, Connect.

Cloudflare Pages has a free tier. I have not signed up to anything or incurred any cost.

## Sync behaviour
- Manual (Refresh) and automatic while the app is open: on start, on return to foreground, every 15 minutes, at most once per 15 minutes per connection. **A PWA cannot sync in the background on iPhone**, so freshness depends on opening the app.
- Incremental: window starts a week before the last success (catches pending items that settle), capped by the history setting. First sync uses the chosen history (30 days to 1 year).
- Dedupe: by the bank's transaction id. Pending items update in place when they settle. Declined or reversed items are voided. A transaction you deleted is never brought back.
- An existing CSV or manual row with the same amount within 3 days is linked, not duplicated. If several rows match, the new one is imported and flagged for review.
- Retries: transient failures (5xx, network) retry with backoff, 3 attempts. Rate limits honour `Retry-After` up to 30 s, else are reported. Token rejection fails immediately and marks the connection "Reconnect needed". Failures never change existing data.
- Balances: on first sync the opening balance is set so your records equal the bank's effective balance (pending included). Later syncs compute the difference and **show it as drift**. Nothing is silently corrected. "Use bank balance" re-anchors on request.
- History before the sync window is not invented. Net worth history starts at the first sync for that account.
- Savings Spaces appear as separate savings accounts with the bank-reported balance. Transfers into Spaces are transfers, not spend.
- Consent expiry: Starling tokens do not expire, so none is shown. The fields and alerts exist for providers that do.
- Disconnect stops syncing and keeps data. It cannot revoke the token: delete it in the Starling portal and remove the backend secret.

## Santander UK: provider options
Santander has no personal API. The only route is a regulated Open Banking provider. The facts below come from secondary sources and have **not** been checked against current provider terms. Verify before choosing.

| Provider | Notes |
|---|---|
| Enable Banking | Self-serve sign-up, "restricted production" to link your own accounts reported as free. Santander UK coverage, limits and consent length unverified. First candidate. |
| Yapily | Free sandbox. Production reportedly needs a commercial conversation. Can operate under their licence for unregulated developers. |
| TrueLayer, Tink, Plaid | Production access reportedly needs sales contact. Plaid UK/EU is sales only. Likely poor fit for one person. |
| GoCardless Bank Account Data (ex-Nordigen) | Reported to have stopped onboarding new customers in 2025. |

Questions that decide it: does restricted production cover Santander UK personal accounts, is it free, how often must consent be renewed (UK Open Banking is typically up to 90 days, so expect reauthorisation prompts), and can one provider also cover Starling (it probably could, which would replace the token route). **A sandbox is not production access.** Decision and any cost approval are yours.

## Fallback that always works
CSV import for Starling and Santander (preview, dedupe, auto-categorise), reconciliation, manual balances. The dashboard does not depend on any connection.
