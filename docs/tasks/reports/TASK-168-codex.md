# TASK-168 · Board offline status and Update

On 2026-12-17, Board actions gained an offline entry for local boards, both panes of a split board, and shared boards. Preparing offline use… and Ready offline are disabled. Update available activates the waiting worker. The start page keeps its visible status and shows an Update button when a worker is waiting.

A single provider observes the registration across board navigation. Its board announcement uses a clipped, out-of-flow polite live region outside the board root. Both update controls send `SKIP_WAITING` to the waiting worker. The tab that requested the update reloads once when that worker becomes its controller.

## Verification

The five new Chromium journeys failed against `1bd406b` and passed against `ecee19f`. The offline suite used the production build, a real service worker and a second tab. It checked the message received by the waiting worker, the requesting tab’s controller and navigation count, and the other tab’s navigation count.

At 390 × 844 the phone board root and stage were each within one pixel of viewport height. A touch on Add a sticky created a sticky and opened its inspector. At 1440 × 900 the Kanban header controls passed pointer hit tests. The preparation test held precaching open and saw the disabled menu entry change to Ready offline after completion. A physical phone and screen-reader speech were not verified.

SHA-tagged logs and screenshots are in `/tmp/blanco-task168-evidence/`. The `screenshots/before/` and `screenshots/after/` directories each contain the phone board and menu, desktop Kanban board and menu, and the start page with a waiting update.

The full gate at `ecee19f` passed formatting, lint, typechecking and all 1,792 unit tests. Playwright passed 617 default, 37 shared and 9 offline tests with retries disabled.

Removing the board menu entry failed all three R5-G cases. Replacing `SKIP_WAITING` with an unrecognised message failed both R5-H cases because the waiting worker did not take control and the page did not reload. See `mutation-board.log` and `mutation-update.log`.
