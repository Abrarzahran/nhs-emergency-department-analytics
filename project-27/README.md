# PROJECT 27

A private, local-first personal operating system: finance, EXTERMA business intelligence, career, education, skills, goals, reviews, calendar and wellbeing in one installable web app.

**Phase 1 status:** working app, no accounts, no server, no cloud. Data lives in your browser (IndexedDB) on the device you use. See `PROGRESS.md` for exactly what was built and tested, and `ROADMAP.md` for what is not.

> **Privacy warning.** The repository this folder sits in is public. Do not put personal data, exports or backups in it. Before you deploy, move this folder to a **private** repository. Do not deploy a public URL that holds real data without authentication (Phase 2). In Phase 1 data never leaves the device, so a deployed copy is an empty app until you add data on your own device.

## Run locally
```bash
cd project-27
npm install
npm run dev          # http://localhost:5173
npm run build && npm run preview   # production build on http://localhost:4173
```
Requires Node 20+.

## Tests
```bash
npm run typecheck && npm run lint && npm test
npm run e2e          # Playwright, uses the pre-installed Chromium
```

## First run
Onboarding asks for a name, an optional date of birth and an objective date. It seeds generic categories, a skills map and optional editable starter objectives. Nothing personal ships in the app.

To load your own starting data (for example a dated EXTERMA snapshot), use a backup-format JSON: **Settings, Data, Restore from file**. Keep such files out of Git (`personal/` is git-ignored).

## Install on iPhone
1. Deploy over HTTPS (below) and open the URL in **Safari**. Other iOS browsers cannot install web apps.
2. Share, **Add to Home Screen**, Add.
3. Open it from the Home Screen icon. Installed apps get more durable storage than Safari tabs.
4. Settings, Data: **export a backup** now and after meaningful changes. Phase 1 has no sync, so the phone's copy is the only copy.

Limits on iOS: no HealthKit access from a web app, no background sync, and push notifications are not implemented.

## Deploy to Cloudflare Pages (free tier, needs your approval and account)
Not done by Claude: it needs your account. From a **private** repository:
- Build command `npm run build`, output directory `dist`, root directory `project-27`, Node 20.
- `public/_redirects` handles single-page routing. `public/_headers` sets a strict Content-Security-Policy.
- Cost: Pages free tier is £0 for this use. A custom domain is optional and is your decision.

## Backup, restore, recovery
- Settings, Data: export JSON (full), CSV (key tables). Restore validates the file, shows counts, takes a safety copy first, then replaces data in one transaction.
- Deleted records go to Trash (Settings, Data) until emptied.
- If the browser clears site data you lose everything not exported. Request persistent storage in Settings.

## Costs
Phase 1: £0. No paid service is used. Future options and indicative costs are in `ARCHITECTURE.md`; none is enabled.
