# TASK-168 · Board offline status and Update

On 2026-12-17, Board actions gained an offline entry for local boards, both panes of a split board, and shared boards. Preparing offline use… and Ready offline are disabled. Update available activates the waiting worker. The start page keeps its visible status and shows an Update button when a worker is waiting.

A single provider observes the registration across board navigation. Its board announcement uses a clipped, out-of-flow polite live region outside the board root. Both update controls send `SKIP_WAITING` to the waiting worker. The tab that requested the update reloads once when that worker becomes its controller.

## Verification

The five new Chromium journeys failed against `1bd406b` and passed against `ecee19f`. The offline suite used the production build, a real service worker and a second tab. It checked the message received by the waiting worker, the requesting tab’s controller and navigation count, and the other tab’s navigation count.

At 390 × 844 the phone board root and stage were each within one pixel of viewport height. A touch on Add a sticky created a sticky and opened its inspector. At 1440 × 900 the Kanban header controls passed pointer hit tests. The preparation test held precaching open and saw the disabled menu entry change to Ready offline after completion. A physical phone and screen-reader speech were not verified.

SHA-tagged logs and screenshots are in `/tmp/blanco-task168-evidence/`. The `screenshots/before/` and `screenshots/after/` directories each contain the phone board and menu, desktop Kanban board and menu, and the start page with a waiting update.

The full gate at `ecee19f` passed formatting, lint, typechecking and all 1,792 unit tests. Playwright passed 617 default, 37 shared and 9 offline tests with retries disabled.

Removing the board menu entry failed all three R5-G cases. Replacing `SKIP_WAITING` with an unrecognised message failed both R5-H cases because the waiting worker did not take control and the page did not reload. See `mutation-board.log` and `mutation-update.log`.

## Verifier round 1

On 2026-12-17, two production-preview journeys exercised the shared board and the right pane of a split board. The shared journey creates a board on a real backend and waits for Synced. Both journeys check the disabled Ready offline entry from the relevant board menu, the polite status outside the board root and root height within one pixel of the viewport. Both failed against `1bd406b` and passed at `3d41fb0`. The local phone and desktop Kanban journeys now measure status–canvas intersection directly. The Copy table attributes Preparing offline use… and Update available to D-03 / R5-H [draft].

**Phone mutation.** With the old absolutely positioned chip inside the root, the 390 × 844 browser test detected canvas overlap. To reproduce the original layout failure, the WebKit run also restored the original component from `1d8be3a`, including registration when the board chip mounted. An iPhone 15 context opened Blank board by touch and tapped Add a sticky. Both builds used the same device, production build mode with the test observer, and `/blanco/` base path.

| WebKit at 393 × 659 | Root height | Stage height | Stickies after tap | Editor opened |
| ------------------- | ----------: | -----------: | -----------------: | ------------- |
| Restored board chip |       48 px |        48 px |                  0 | No            |
| Clean `3d41fb0`     |      659 px |       659 px |                  1 | Yes           |

The coordinator separately observed a 714 px root in a 714 px viewport in the iOS 26.1 Simulator, a disabled Ready offline entry and successful sticky creation. Physical-device behavior remains unverified. The paired assertions, mutation diff and gate logs are in `/tmp/blanco-task168-review-evidence/`.

At `3d41fb0`, `npm run check` passed all 1,792 unit tests. The zero-retry browser suites passed 617 default, 37 shared and 11 offline cases. Friday killed the first default and shared processes. Both suites then ran from the beginning at the same SHA. The evidence directory retains both interrupted logs.

### Follow-ups

- Clear `requested` when the requested worker becomes redundant.
- Decide whether offline entries belong in the command palette.
- Other open tabs continue running the old JavaScript after activation. Decide when they should reload.
- Review the order of offline entries across board views.
- Review the start-page Update button’s font and gap.
- The original `after.log` has a misleading SHA label. Use the SHA-tagged final gate logs for release evidence.
