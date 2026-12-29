# BirrTrack 2.0 — release candidate hardening and acceptance

Scope: `release/phase-0` / Cloudflare Beta only. The GitHub Pages production branch `main` (1.1.0) must not be moved as part of this work. Automated browser and regression suites use synthetic records only. The historical backup check is private and read-only.

## Phase 1 — implemented in UI.20

- Validate backup versions 1–6, including record types, Ethiopian dates, monetary precision, references, duplicates, splits, loans/repayments, reconciliation, budgets, templates, recurring plans and goals. Reject new inconsistencies inside the original IndexedDB read/write transaction. Existing malformed records are not silently modified.
- Compare the full ledger atomically before restoring, merging or clearing data. Keep independent recovery snapshots before replacement; reject concurrent edits rather than losing them. Reconciliation and recurring posting also compare the ledger seen by the user.
- Prevent repeat form submissions during a pending write and prevent a successful entry from appearing to fail when only saving optional form preferences failed. Keep consecutive success feedback from racing previous timers.
- Preserve the existing balance-hiding defaults and extend masking to monetary form inputs and comparison bars. Private amounts can be temporarily revealed within a form. This is shoulder-surfing protection, not encryption or application authentication; trusted browser/device access is still required.
- Escape user-configured icons and reject unsafe icon markup. Use an explicit startup error/retry screen instead of silently resetting.
- Keep both approved theme stylesheets, the font, the 1,350 ms Option B account motion, sheet/pop-up and page layouts unchanged. Advance asset cache revision to UI.20 and cache-bust both app modules. UI.17 live testing exposed an old-worker/new-library mismatch; UI.18 added coordinated module URLs and a startup retry fallback, but live hosting still served stale query-string responses. UI.19 emits uniquely named physical modules and stylesheets plus shell/update cache headers. Retain UTF-8 BOM in CSV.

## Phase 2 — evidence and gates (29 December 2026)

**Automated acceptance: PASS. Production sign-off: HOLD for physical-device/manual gates.**

Tested application commit: [4ae6af74](https://github.com/Robel43/finance-tracker/commit/4ae6af74b1ec8354d3d13e0ecdcd54d4559dcba2). Hosted [acceptance run 52509088297](https://github.com/Robel43/finance-tracker/actions/runs/52509088297) completed successfully on all three engines. No application code is changed by this evidence update.

| Check | Result |
| --- | --- |
| Local regression suite (`node --test tests/*.test.mjs`) | PASS — 64/64 (28 new cases) |
| Beta production-style build (`python3 build-beta.py`) | PASS |
| Chromium, 390×844 touch viewport | PASS |
| Firefox, 1280×900 desktop viewport | PASS |
| WebKit, 390×844 touch viewport | PASS |
| Previous v1 backup validation (private, read-only) | PASS — zero issues, 17 independent balance/month-total checks |
| Live Cloudflare Beta UI.20 | PASS — physically versioned script rendered Home |
| Approved visual design | PASS — both source stylesheets and font unchanged; existing Option B motion regression passes |

Each hosted real-browser run checked:

- Clean initialization, stale worker startup and safe update, production-compatible v2→v3 IndexedDB migration, and record-by-record preservation.
- Both themes, main pages, navigation, card selection, Home breakdown sheets, privacy, narrow-screen layout checks and back-button containment.
- Private amount entry, rejection of excessive decimal precision, successful entry persistence, Amharic text and UTF-8 BOM in downloaded CSV.
- Malformed restore and conflicting merge rejection, successful restore, snapshot reinstatement and non-conflicting merge.
- Actual forms: transfer, loan, repayment, reconciliation, reserved savings, budget, recurring payment, category and template; validate resulting ledger.
- Offline server-network failure launch, offline entry, reload persistence and no uncaught page errors.

Earlier attempts discovered the stale module delivery problem, a worker installation stall and feedback timing issues. Unique revisioned asset paths, sequential verified asset installation, worker observation, safe form submissions and fixed toast timing address these. The final passing matrix exercised the corrected paths.

The previous backup was validated only inside a private workspace; no personal data was posted to GitHub, CI or Beta. Its 17 account/total/month checks matched an independent integer-cent calculation. This is not a destructive restore of a live personal ledger. The actual live Beta smoke test checked both themes, account selection, both breakdowns, and masking/revealing amounts, with no transaction writes.

Run it on a machine with Playwright (Chromium, WebKit, Firefox):
```sh
python3 build-beta.py
npm install --no-save --no-package-lock playwright@1.56.1
npx playwright install --with-deps chromium firefox webkit
BROWSER=chromium node tests/browser-acceptance.mjs
BROWSER=firefox DESKTOP=1 node tests/browser-acceptance.mjs
BROWSER=webkit node tests/browser-acceptance.mjs
```

Remaining production gates (not claims of completion):
- Real Android Chrome (normal, installed PWA, offline, update from earlier cached Beta); real iOS Safari (if supported), including long text, both themes, keyboard/form behavior and slow card motion.
- A supervised restore of a copy of the latest production export into a disposable browser profile, followed by comparison with production totals; historical v1 validation and synthetic actual restore already passed. Confirm Amharic CSV in actual Excel, not just its tested bytes.
- Manual accessibility/touch checks including reduced motion, keyboard focus, narrow screen, long account/category names; check layout at text zoom.
- Check production backup procedure, release notes, deploy configuration, and a forward-compatible rollback candidate. Production 1.1.0 uses IndexedDB schema 2; the candidate upgrades to schema 3. Do not blindly roll back to 1.1.0 after a schema migration. An old version cannot reliably open the upgraded DB. Export and retain an independent pre-upgrade JSON backup and rehearse recovery using a disposable copy (never erase the only data).
- Final release approval after all blocking issues are resolved. Do not deploy or merge to production from this acceptance workflow.

Beta and production are separate browser origins. Export/import is required to transfer data between them; a Beta install does not migrate actual production data automatically. Browser/site storage can be cleared by the browser or user. Keep regular independent backups.

## Production 2.0.0 acceptance

Release preparation: 2026-12-29. The owner approved completion of the available checks followed by production publication. The historical hold above describes the Beta-only acceptance stage.

The production candidate preserves the approved UI and theme assets, existing GitHub Pages project path and installed PWA identity. The production-only build removes the Beta label and uses stable version 2.0.0 with revisioned physical assets.

Production candidate acceptance runs independently on a disposable local project-path origin, with the exact prior 1.1.0 commit materialized for upgrade and recovery rehearsal. Neither the candidate workflow nor the synthetic test ledger deploys to or writes to the live production site.

The remaining physical-device and Excel-specific checks are not represented as completed by browser-engine automation. Production 1.1.0 data is never modified by these rehearsals.

### Production-specific checks

- 65/65 local Node tests; both production and isolated Beta build validation pass.
- Production CSS, interaction stylesheet and bundled font remain byte-for-byte identical to the approved Beta design.
- Actual synthetic BirrTrack CSV opened in LibreOffice Calc: Amharic category/account/note, quoted comma and quotation marks, amount, and no executable spreadsheet formula all verified.
- Historical user-provided v1 backup revalidated privately with the production source: no validation issues; earlier independent ledger checks are recorded above. The historical file was not committed, sent to CI, or restored into production.
- Production source retains the original manifest ID, scope, start URL, icon assets and IndexedDB database name. A versioned production asset build is used, with the exact old release exercised by the isolated acceptance workflow.
- The first production run verified actual upgrades in all three engines but attempted to click the covered center of a stacked card during a new narrow-layout test. The test now clicks the visible card strip, as a user would; the approved card design was not altered.

### Final release-candidate results — PASS

Tested commit: 5a05615f6bf5a1a810946903c2865a27f622e5a7. [GitHub Actions run 52511062692](https://github.com/Robel43/finance-tracker/actions/runs/52511062692), all three jobs successful.

| Check | Chromium | Firefox | WebKit |
|---|---|---|---|
| Actual old 1.1.0 export, waiting worker update, v2→v3 migration and record preservation | PASS | PASS | PASS |
| Clean startup, all main pages and both themes, Home breakdowns and account selection | PASS | PASS | PASS |
| 320px, long account label, reduced motion, keyboard focus, Escape, 125% zoom | PASS | PASS | PASS |
| Financial validation, UTF-8 CSV, old backup restore, recovery snapshot and merge | PASS | PASS | PASS |
| Transfer, loan/repayment, reconciliation, reserve, budget, recurring payment, category and template forms | PASS | PASS | PASS |
| Network failure, offline launch/write/reload and no uncaught page errors | PASS | PASS | PASS |

Release disposition: all available automated and isolated browser checks passed. Owner approved publication after the remaining available checks. Physical Android/iOS home-screen installation, actual Microsoft Excel, and comparison against the owner's current live production ledger were not directly tested; retain independent backups and verify your own balances after the upgrade. No known blocking issue remains in the tested candidate. Production publication uses the tested application tree, with this documentation-only acceptance record added.
