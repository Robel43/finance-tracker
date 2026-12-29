# BirrTrack — Ethiopian Calendar Personal Finance Tracker

**Version 2.0.0** · Local-first, installable Progressive Web App (PWA)

- **Production:** [robel43.github.io/finance-tracker](https://robel43.github.io/finance-tracker/)
- **Isolated Beta:** [birrtrack-beta.pages.dev](https://birrtrack-beta.pages.dev/)
- [Release history](CHANGELOG.md) · [Release acceptance and upgrade evidence](RELEASE_ACCEPTANCE.md)

BirrTrack helps you track personal finances in Ethiopian birr (ETB) using the Ethiopian calendar. It runs entirely in your browser, stores its data locally in IndexedDB, and can work offline after its initial successful online load. No registration or server database is required.

## What's new in 2.0.0

- Redesigned Home and a selectable stack of distinctive account cards in the approved Porcelain light and Midnight Violet dark themes.
- Consistent mobile forms, dedicated account details, more compact Entries, and income/expense breakdown sheets.
- Interactive comparison, cash-flow/asset trends, and spending analysis.
- Monthly budgets, category hierarchy, transaction splits and tags, templates, recurring payments, savings goals, loans and reconciliation.
- Private amounts start hidden; use the eye button to reveal balances and monetary form fields.
- Stronger financial-data validation, duplicate-submission protection, guarded edits, backup/merge validation, and recovery snapshots.
- Physically versioned app assets, safer service-worker updates and a readable startup recovery screen.
- UTF-8 BOM in CSV exports so Amharic text is recognized by spreadsheet software.

## Using BirrTrack

| Section | What you can do |
| --- | --- |
| Home | Review available-to-spend balances, monthly income, expenses and net; change the reporting month; inspect income/expense breakdowns; jump to accounts and quick actions. |
| Entries | Add, edit, duplicate or delete income and expenses; select an individual entry to access actions; search and filter, add notes and tags, split entries across categories. |
| Accounts | Tap stacked cards to select an account, view its history, manage it, transfer money between accounts, reconcile balances and review transfer/reconciliation history. |
| Insights | Compare annual and monthly results, explore day/week/month trends, and review spending distribution. |
| More | Manage budgets, savings goals, recurring payments, loans, categories, transaction templates, backup/recovery and settings. |

### Ethiopian calendar and financial rules

- Dates support all 13 Ethiopian months, including the correct length of Pagumen. Monthly financial reports include Pagumen in Nehase. Date entry still distinguishes the two months.
- Internal account transfers, loan principal and repayments, reconciliation adjustments, and savings movements are not ordinary income or expenses.
- A savings reservation stays in its actual account but reduces available spending. Transfers into a real savings account move money between accounts; they do not create additional assets. Historical envelope movements retain their original effects; ordinary ledger changes cannot worsen a reserved-fund shortfall; release reserved money first.
- Recurring payment reminders are in-app only. Confirm the actual payment/receipt to create one normal transaction. Monthly and quarterly schedules count Ethiopian months, including Pagumen. Pause, skip or resume occurrences without posting a transaction automatically.
- Budgets are expense plans, not money movements. Select a reporting month to see spending against limits.
- Recorded assets represent recorded account balances and applicable tracked savings/loans, not a complete calculation of your net worth.

### Appearance and accessibility

The sun/moon switch changes the theme and remembers the preference. The approved account card motion is intentionally paced; the app respects the operating system's reduced-motion setting. The app bundles Plus Jakarta Sans under the [SIL Open Font License](OFL.txt). The balance eye is visual privacy, not encryption, authentication or a device lock.

## Installation and updates

1. Open the **production link** in Chrome on Android or Safari on iPhone.
2. Wait for the initial online load to finish.
3. Choose **Install app / Add to Home screen** in Chrome, or **Share → Add to Home Screen** in Safari.
4. Launch the installed icon. The first online visit prepares the offline cache.

When an update is offered, save or close unfinished forms, select **Update now** and let BirrTrack reload. If the browser still displays a previous version, close all BirrTrack tabs and installed app windows, then reopen while online.

**Do not clear site data or browser storage to update the app. Clearing storage can erase your financial records.** If the app has trouble opening, use Retry and keep your records intact.

## Backup, restore and migration

Your data remains on the device and in the browser profile where you entered it. BirrTrack does not sync between devices or automatically share data between Beta and production. Export a separate JSON file and restore a copy on the intended origin if you choose to move data.

- Go to **More → Backup & recovery → Export JSON backup**. Keep regular copies somewhere safe, outside browser storage.
- **Restore JSON backup** replaces the local dataset only after validation and confirmation. Verify the preview carefully.
- **Merge backup** adds non-conflicting records. Identical IDs are deduplicated; conflicting IDs abort the merge. Independently created logical duplicates with different IDs require manual review.
- Recovery snapshots retain the last three local recovery points and are created before replacement operations and supported in-app updates. They are not a substitute for external backups: clearing browser storage can remove them too.
- CSV is intended for spreadsheet analysis, not complete disaster recovery; export JSON for all records and configuration.

### Upgrading from 1.1.0

1. If you are still on 1.1.0, export JSON from **Settings → Backup & restore** before updating. Keep this file independently.
2. Update at the **same production URL**, keeping the existing browser profile and storage. Version 2.0.0 makes an additive IndexedDB schema upgrade from v2 to v3, keeping the original database name and installed app identity.
3. Check balances and recent entries after the update. Version 2 accepts validated backup formats v1 through v6 and exports v6.
4. Export a fresh version 6 backup once the upgraded records are confirmed.

**Do not downgrade an upgraded browser database to 1.1.0.** That older app does not support schema v3 or all v6 records. Recover using a schema-3-compatible release and a separate backup. Never delete the only copy of the ledger. If a temporary older app is absolutely necessary, use a disposable separate profile and a pre-upgrade v1 export, not live v3 storage.

## Privacy and limitations

BirrTrack includes no analytics, ads, external font requests, accounts, cloud database or remote financial-data API. The app downloads its own static assets; financial calculations and records stay on your device unless you explicitly export or transfer them. Browser storage is not an encrypted vault, can be affected by browser policies or device loss, and should not be your only copy of important financial records.

## Run locally and build

No runtime dependencies or backend are required. Production is a static GitHub Pages project under **/finance-tracker/**. Clone the repository into a directory named `finance-tracker`, then serve its parent:

```sh
python3 -m http.server 8080
```

Open `http://localhost:8080/finance-tracker/`. This is a different origin from production; use disposable test records.

Source: `app.js`, `lib.js`, `styles.css`, `interaction-ui.css`, `build-source/index.html` and `build-source/sw.js`. Production root HTML, worker and physically revisioned assets are generated from those sources. Preserve the app's manifest ID, scope and start URL to retain the installed PWA identity.

```sh
python3 build-beta.py --production  # dist-production/ for GitHub Pages project path
python3 build-beta.py              # dist/ for isolated Beta origin
node --test tests/*.test.mjs       # Node 24
```

When modifying production, regenerate and commit the root HTML, worker and revisioned assets from the production build. Keep previous supported release assets until the deployment is verified. Never use production browser storage for synthetic test data.

## Release and quality assurance

The production site is served from `main`. The separate `release/phase-0` branch is the Cloudflare Beta. The production candidate workflow tests a disposable localhost project-path build and the previous production release before publication; it does not deploy. The acceptance record lists the verified checks, including the three browser engines, actual production-path upgrade/recovery rehearsal and remaining device-specific limitations.

For future rollback, retain the last known good schema-v3-compatible release commit (2.0.0 or later), and build a new physically revisioned deployment from it so the worker detects the update. Roll forward to that compatible code if necessary. Do not force the v1.1.0 app onto upgraded data. See [release acceptance](RELEASE_ACCEPTANCE.md).
