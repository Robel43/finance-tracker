# Phase 0

## Code review
- Previous feature branches are all incorporated into `main` (contents compared).
- One 550-line `app.js` mixes storage, calculations and UI. Pure logic now starts moving to `lib.js`.
- No automated tests existed. Money is stored as floating-point numbers.
- Imported values are not all escaped on screen; the new id check narrows this risk.
- Pagumen stays out of account balance history, as intended.

## Test report
| Check | Result | How |
|---|---|---|
| Ordering, sorts, fallback, Ethiopian leap/year boundaries, backup validation | PASS | Automated, synthetic (`node --test tests/lib.test.mjs`) |
| Reference backup passes validation; record counts survive restore and update | PASS | Local headless Chromium, not on a phone |
| Old app to 1.1.0, Update now, offline reload, newest entry first | PASS | Same |
| Beta build | Built only | Not deployed or browser-tested |
| Phone install, side-by-side isolation, dark/light, desktop/mobile layout | Awaiting you | |
| Balances, reports, transfers, loans regression | Not tested | No calculation code was changed |

## Beta setup (needs your approval)
All `robel43.github.io` project sites share one origin, so a second GitHub Pages repo would share production data.
Recommended: Cloudflare Pages (free). Connect this repo, set its production branch to `release/phase-0`,
build command `python3 build-beta.py`, output folder `dist`. The URL is assigned when the project is created.
Alternatives: Netlify, or a free GitHub organisation with its own `github.io` address.

## Testing your backup on your phone
1. In production: Settings, Export JSON backup.
2. Open the Beta URL in Chrome, choose Install app. Check for the BETA label.
3. In Beta: Settings, Import JSON, choose the file.
4. Compare record counts and every account balance with production.
5. Add two entries dated today; the second should be on top.
6. Turn on airplane mode and reopen Beta. Confirm production is unchanged.

First production update from the old version: close BirrTrack fully and reopen. Later updates show "Update now".

## Roadmap (one release each, each tested in Beta first)
- 1.2 (Phase 1): record-treatment document and calculation tests; recovery snapshots; reconciliation; duplicate warning and undo; categories, then split entries; merge and encrypted backup.
- 1.3 (Phase 2): budgets; recurring schedules; loans both directions; savings goals.
- 1.4 (Phase 3): note suggestions, favourites, transfer fees, bulk edit; reports and forecasts; CSV statement import.
- 2.0 (Phase 4): navigation prototypes for approval, then redesign.

New data types will need a database upgrade and a new backup version that still reads version 1.

## Decisions for you
1. Which Beta host?
2. Should Pagumen also stay out of any future history charts?
3. Which banks' statement files should CSV import support?
4. Is interest on loans needed, and how should it be calculated?
