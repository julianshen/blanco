# TASK-171 · R5-K

## Placement among 2,000 objects

The placement test on PR #48 took 7.17 ms against a 5 ms limit. The revised test measures work directly. Placement must produce a position, call the spatial index at least once and at most 12 times, and look up at most one record per target. On this fixture the padded 220 × 48 chip intersects at most two columns and one row of the 200-unit grid, so the hit loop may inspect at most two records per query.

At `f5f0756`, an isolated mutation queried the whole index for every candidate, read each object's bounds and filtered them to the original overlap rectangle. Placement still ran with the original query-count limit, but made 20,001 record lookups against a limit of one. The restored placement file passed all 11 tests. See `mutation.log` and `placement.log`.

## X-14 · Corner menu

On Friday the original journey passed 50/50 consecutive runs at `f6ace61`. The artifact for CI run 50183804910, attempt 1, contains an accessibility snapshot with the Whiteboard focused and no Canvas actions menu. The final geometry assertion timed out after Fit board had already appeared. The artifact contains no menu coordinates or event trace.

A separate probe harness, which is not committed, delayed the first menu's Radix focus-scope unmount callback until after the right-click menu opened. The corner menu was already inside the 1440 × 900 viewport at (1169, 664), size 259 × 166. Releasing the callback moved focus from that menu to the Whiteboard and dismissed it. The same sequence with the fix kept the same menu box and focus. This reproduces the CI symptom and explains how a correctly placed menu can disappear between the two assertions.

Canvas menu cleanup now restores stage focus only when the document has no active element or its body has focus. The closing focus scope is already detached when this callback runs. The browser test presses the Menu key, closes with Escape and right-clicks the corner using real input. It holds the page clock for the reopen, then runs the queued cleanup before checking the original viewport bounds. In `clock-red.log`, the new, uncommitted test failed against the product code at `f5f0756` and passed **50/50** consecutive runs on `50b5075`, one worker with zero retries.

## Gate and evidence

On Friday at `50b5075fd34d5e62bc737470082638fe7b8ad6b8`, `npm run check` passed formatting, lint, typechecking and 1,795 unit tests. Playwright passed 633 default, 37 shared and 11 offline cases. Each suite started after port 4173 was free and ran with zero retries.

The SHA-tagged logs and screenshots are in `/tmp/blanco-task171-evidence/`. Compare `probe-base.png` and `probe-fixed.png` after the delayed cleanup. The corresponding logs contain the focus and geometry observations. `before.log`, `clock-red.log` and `after.log` record the repeated baseline, controlled failure and repeated fix. The CI error context was downloaded from the playwright-report artifact.

## Verifier round 1

The original lookup bound missed a full-index query that filtered the returned entries using their own bounds. That mutation passed all 11 placement tests on `fa4b63c` (`r1-survivor.log`). Each candidate query on this fixture must now return at most two raw entries, before any filtering. At `1da9e8c` the same mutation returned 2,000 and failed that assertion (`r1-mutation.log`). All 11 tests passed after restoration (`r1-placement.log`). The earlier lookup-based mutation remains in `mutation.log`.

On Friday, `npm run check` passed at `1da9e8c330aca147559318e7c2ccbf6a6fa791cc`, including 1,795 unit tests. The X-14 corner-menu journey passed 50/50 consecutive runs and the default browser suite passed all 633 cases, both with zero retries. See `r1-check.log`, `r1-repeat.log` and `r1-default.log`.
