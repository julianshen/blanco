# TASK-168: Offline status in the board menu, and a visible Update (R5-G and R5-H)

Polish round 5 phase 2, findings F7 and F9 of hands-on review 8 (`reports/REVIEW-8-hands-on.md`). The owner approved the placement on 2026-12-17.

- **Base:** `main` at `1bd406b`. **Branch:** `task/168`. **Report:** `docs/tasks/reports/TASK-168-<agent>.md`.

## The problems

- **F7:** on board views, `<OfflineStatus />` (`apps/demo/src/offline-status.tsx`, rendered at `apps/demo/src/index.tsx:641`) is an in-flow chip. On desktop example views it shows above the header at y ≈ 10; on the phone it sits just below the header. An earlier fix (TASK-165 fix round 2) made it `position: absolute` inside `.blanco-root` on the phone. That collapsed the phone board root to 48 px tall, so "Add a sticky" created nothing. That fix was reverted. Don't repeat it.
- **F9:** when a new build is waiting (`registerType: "prompt"` in `apps/demo/vite.config.mjs`, Workbox with `skipWaiting: false`), the only sign is the text "Update available". The owner's Chrome kept serving an old build without anyone noticing.

## What to do

- **Board views:** remove the visible status chip. Show the offline state in the board menu ("Board actions") through `Board.Header`'s existing `moreEntries` prop (`HeaderMenuEntry`: id, label, onSelect, disabled):
  - "Preparing offline use…" and "Ready offline" appear as disabled informational entries;
  - "Update available" appears as an enabled entry. Selecting it applies the update: post `{ type: "SKIP_WAITING" }` to the waiting worker, then reload once on `controllerchange`.
  - Name the entry from the Copy table. If you need a new string such as "Update and reload", add it.
- **Screen readers:** status changes are still announced politely on board views, through a live region that takes no layout space and cannot change the size of `.blanco-root` or the stage. The simplest option is the visually hidden pattern in `packages/react/src/chrome-styles.ts:58-60`, placed outside `.blanco-root`, or anywhere else proven not to affect layout.
- **Start page:** keep the visible status. When an update is waiting, show an "Update" button next to it that does the same as the menu entry.
- Desktop and phone behave the same, apart from layout.

## Tests

Each test must fail on `1bd406b`; mutation-test the behaviour ones.

- Phone at 390 × 844 (touch) on a blank board:
  - `.blanco-root` and `[data-blanco-stage]` are full height (equal to the viewport height, within 1 px);
  - no status chip intersects the canvas;
  - "Add a sticky" creates a sticky and opens its inspector.
  - This is the regression that sank the earlier attempt.
- Desktop at 1440 × 900 on the Kanban example: nothing overlaps the header, and the board menu contains the offline entry.
- Update flow: with a waiting worker, the menu entry and the start-page button post SKIP_WAITING and reload. Use the offline suite (`playwright.offline.config.mjs`) if it can produce a waiting worker. Otherwise unit-test the update action with a fake registration and say so in the report.
- The polite live region exists on board views with the current status text.

## Evidence

Screenshots before and after: phone (390 × 844) board and board menu, desktop (1440 × 900) Kanban and board menu, and the start page with "Update".

## Rules

- Colours and sizes come only from `@blanco/theme`. Strings come from the Copy table in `docs/design/design-system.md`; add any new string to it. The hard rules in `CLAUDE.md` apply.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t168a`, and delete only that. Put the tested SHA at the top of each log. If the fixtures-10000 test needs the gitignored board-39 fixture, generate it rather than counting it as a failure.
- State plainly that a real phone is not verified. The coordinator also runs phone changes in the iOS Simulator.
- Commit on `task/168` only, and never push.

Reply `DONE task/168 <sha>` or `PARTIAL task/168 <sha>`.
