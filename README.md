# Moola

A personal pay-cycle budget app: **left to spend until payday**, budget vs actual by block, goals,
a projection to 2029 with what-if scenarios, and kind course-correction alerts. Built from
`Payday_App_Spec.md` (v1.1) and the Moola designs (Dusk is the default theme, Dawn the light one).

Local-first: everything lives in IndexedDB on the device. No server, no accounts, no analytics.

## Install on your iPhone

Moola is a Progressive Web App. iOS installs it from Safari with **Add to Home Screen**, after which it
opens full-screen, works offline and keeps its data on the phone.

1. **Host the built app on HTTPS** (needed for offline support). The simplest option is GitHub Pages:
   ```bash
   npm run build
   ```
   then publish `dist/` (see *Deploying* below). Any static HTTPS host works (Cloudflare Pages, Netlify).
2. **Make your plan file** on your Mac. It never goes into the app bundle:
   ```bash
   npm run plan:export
   ```
   This writes `private/moola-plan.json` (git-ignored). AirDrop it to your iPhone and choose **Save to Files**.
3. On the iPhone, open the site in **Safari**, tap **Share → Add to Home Screen → Add**.
4. Open **Moola** from the home screen, tap **Choose a backup or plan file**, and pick `moola-plan.json`.
5. In **Settings → Lock**, set a PIN and turn on Face ID. In **Settings → Backup and data**, save an
   encrypted backup now and then (to Files or iCloud Drive).

Notes for iOS:
- Use the home-screen app, not a Safari tab. iOS can clear website data that isn't used for 7 days, but
  home-screen apps are exempt, and Moola also asks for persistent storage.
- Data belongs to the address you installed from. If you move hosts, back up first and restore on the new one.
- Statement PDFs: save the PDF from the bank email to Files, then use **Import**. Password-protected
  statements ask for the password once and don't store it.

### Deploying (GitHub Pages)

The build uses relative paths and hash routing, so it works from any sub-path:

```bash
npm run build
npx gh-pages -d dist   # pushes dist/ to the gh-pages branch of this repo's GitHub remote
```

Then enable Pages for the `gh-pages` branch in the repository settings. The build fails if any personal
plan values from `private/bundle-needles.json` appear in `dist/` (`scripts/check-bundle.mjs`), so a public site is safe.

### Trying it on the phone without hosting

```bash
npm run build && npm run preview:lan
```

Open the printed `http://<your-mac-ip>:4173` in Safari on the same Wi-Fi. Fine for a look, but without
HTTPS there's no offline mode, and the data is tied to that IP address, so don't use it day to day.

## Develop

Requires Node 22 (`.nvmrc`).

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # typecheck + lint + tests
npm run build      # production build + bundle privacy check
```

## How it's built

| Area | Choice | Why |
|---|---|---|
| App | React 19, TypeScript (strict), Vite 7, React Router 7 (hash routes) | Hash routes work offline and on any static host |
| PWA | vite-plugin-pwa (Workbox), prompt-to-update | Offline, installable, never reloads mid-task |
| Storage | IndexedDB via Dexie 4 | Best-supported local storage in iOS home-screen apps (the spec suggested SQLite/OPFS; Safari's OPFS support is patchier) |
| Money | Integer cents everywhere | No floating-point drift |
| PDF | pdf.js 6 (legacy build, patched for GHSA-hq66-cqwq-w95j), per-bank column parsers | Runs on-device |
| AI | Anthropic SDK, `claude-haiku-5-5`, opt-in, your own key | Sends description, amount and date only, long digit runs removed |
| Backup | AES-256-GCM, PBKDF2-SHA-256 600k iterations | Passphrase-encrypted export |
| Lock | PIN (PBKDF2-hashed) + Face ID via WebAuthn | Privacy screen |

Code map:
- `src/domain/` — data model, money/date/pay-cycle maths, categories and merchant rules.
- `src/domain/engine/` — left to spend, bounce risk, payday waterfall, projection and scenarios, alerts, 72-hour list.
- `src/import/` — PDF text extraction, Capitec/GoTyme/CSV/OFX parsers, validation, dedupe, transfer pairing, categorisation, debit-order matching, the import pipeline, Claude categorisation.
- `src/db/` — Dexie schema, plan load/save, encrypted backup, app lock.
- `src/screens/`, `src/ui/`, `src/app/` — the UI.
- `src/seed/demo.ts` — a fictional demo plan ("Sam Sample") used by the public tests. Never bundled (ESLint rule).

## Your private plan

Everything personal stays in `private/` and `fixtures/`, which git ignores:

| Path | What |
|---|---|
| `private/plan.ts` | Your real plan. `npm run plan:export` turns it into `private/moola-plan.json` for the phone. |
| `private/spec/` | The spec acceptance tests, run against your real plan and statements. |
| `private/bundle-needles.json` | Names and amounts from your plan that the build must never contain. |
| `private/design/` | The Moola design mockups (they show real figures). |
| `fixtures/` | Real bank statements for the real-statement tests (see `fixtures/README.md`). |

To start your own, copy `src/seed/demo.ts` to `private/plan.ts`, change its imports to `../src/domain/…`, and fill it in.

## Tests

`npm test` runs the public tests against the demo plan, plus everything in `private/spec/` when it's present.
CI and fresh clones run only the public ones.

- Domain engine: plan totals, left to spend and bounce risk, the payday waterfall, card payoff and goal projection, alerts.
- Import: PDF layout parsing on synthetic Capitec and GoTyme statements, CSV/OFX, dedupe, transfer pairing, categorisation, debit-order matching.
- Storage: plan and backup round-trips, encryption, the v1 → v2 id migration.
- Every screen renders with the demo plan (`tests/screens.test.tsx`).

The private spec tests pin the spec's numbers for your plan (§2 totals, §5.2 left to spend, §5.3 payday waterfall,
§5.4 projection) and check the §3 numbers against your real October statements when those PDFs are in `fixtures/`.

## Known gaps

- Absa and African Bank PDFs aren't parsed yet (no sample statements). Use their CSV/OFX export; the column mapping is saved per bank.
- v1.5 email-in, share-sheet import and keychain-stored statement passwords aren't possible in an iOS web app (no share target, no keychain API). Import from Files instead.
- "2027 goal money" can differ slightly from the spec's estimates because the model charges every 4-weekly pen in the Apr–Dec 2027 cycles (see the note in `private/spec`).
- Open questions from spec §10 (a family transfer, ceremonies total, trainer fee, raise amounts, GoalSave numbers) are editable in Settings.
