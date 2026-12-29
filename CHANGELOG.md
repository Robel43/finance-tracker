# Changelog

## 2.0.0 — 2026-12-29

- Approved Home and selectable account cards, light/dark themes, natural-paced Option B account motion, consistent forms, and redesigned breakdowns and secondary pages.
- Compact Entries and Insights metrics, consistent income/expense colours, accessible dialogs and narrow layouts.
- Local-first finance tools, additive database migration, validated backups and merges, recovery snapshots, and guarded financial writes.
- UTF-8 BOM for Amharic spreadsheet exports; private amounts remain hidden by default.
- Production PWA retains its existing GitHub Pages URL, manifest identity and icon assets; unique revisioned files prevent stale script/style combinations. Separate Beta remains isolated.
- For verified acceptance and upgrade limitations, see RELEASE_ACCEPTANCE.md.

## 2.0.0-preview.5
- Reject stale guarded edits before committing. Read consistent snapshots for exports.
- Page filtered Entries in groups of 60. Reserve navigation space on short screens.
- Name month and filter controls, restore dialog focus and bundle Plus Jakarta Sans.
- Animate chart arrivals and exits. Protect spreadsheet text exports.
- QA candidate only. Cross-engine and installed-app acceptance remain pending.

## 2.0.0-preview.4
- QA branch only. Clarify reserve protection and use monochrome SVG symbols for Home income, expenses and net.
- Guard ledger writes against worsening reserved-fund shortfalls; wait for IndexedDB commit.
- Animate retained donut categories and central amount; mask immediately.
- Save recovery snapshot before in-app update.
- Font bundling and browser acceptance remain pending.

## 2.0.0-preview.3
- Separate savings from income, expenses and expense budgets; add reserve and account-transfer modes. Preserve historical envelope balances. Backup v6.
- Browser regression and remaining UI motion/font work pending.

## 1.8.0-preview.2

- Simplified Home, five-item navigation, dedicated More pages and Compare-first Insights.
- Shared responsive form controls, larger dropdowns and touch targets, floating Add action.
- No financial calculation or database migration changes.



## 1.8.0-preview.1 (Beta only)
- Annual insights and conservative backup merge. Remaining 2.0 scope pending independent implementation and testing.

## 1.7.0 (Beta candidate)
- Recurring income and expenses, Ethiopian scheduling, in-app due reminders, manual confirmation, pause/resume and skip/reopen. Backup v5; no database schema change.

## 1.6.1 (Beta candidate)
- Account-linked savings, expense reversals, movement editing, deadline layout and backup v4. Legacy earmarks require explicit account assignment.

## 1.6.0 (Beta candidate)
- Savings goals with targets, optional Ethiopian deadlines, contribution and withdrawal history, automatic completion and archive/reopen.
- Goals are earmarks only; no changes to account balances or financial totals. Stored in settings; backup version 3 and database schema unchanged.

## 1.5.1 (Beta candidate)
- Convert legacy groups to parent categories, display category trees and informational parent spending rollups. No database change.

## 1.5.0 (Beta candidate)
- Parent categories, searchable tags and split allocations.
- Category totals and budgets use allocations; balances still use the original transaction.
- Backup version 3; imports versions 1 and 2. No IndexedDB schema change.

## 1.4.0 (Beta candidate)
- Monthly budgets with copy from previous month, and category groups. Stored in settings; no database change.

## 1.3.0 (Beta candidate)
- Recovery snapshots before restore and delete-all, duplicate warning, undo for deletions.

## 1.2.0 (Beta candidate)
- 1.2.1: all pop-ups use the app’s own dialog.
- Account reconciliation with history. Adjustments change balances only, never income, expense or reports.
- Backups containing adjustments use version 2; version 1 files still restore.

Rollback: the database moves to version 3, so older app code cannot open it. Fix forward, keeping DB_VERSION 3.

## 1.1.0 (Beta candidate, not released)
- Same-day records now show newest first; new sort options on Entries.
- "Update now" notice, app version in Settings, fresh files on each release.
- Backups are validated before restore, and restore is all-or-nothing.
- Saving no longer redraws an open form when the message disappears.
- Separate Beta build (`python3 build-beta.py`).

Rollback: revert the release commit and raise the cache name in `sw.js` (never reuse an old one). The database version is unchanged.

## 2.0.0-preview.1
- Introduce Porcelain and Olive styling, compact controls and floating navigation.
- Add default amount masking, Spending category selection, swipe month navigation, independent comparison year and day/week/month trend selection.
- Refresh offline cache version; preserve existing database and financial library.
- Pending: full browser regression, privacy audit, local font and continuous chart morphing.

## 2.0.0-preview.2
- Midnight Violet theme, compact expandable wallets, SVG navigation and privacy controls, simplified Home and Insights layout.

