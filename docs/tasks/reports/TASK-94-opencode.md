# TASK-94 report: undo-unavailable working copy

Status: implemented and verified.

## Change

- Added `HISTORY_STACK_LIMIT = 100` to `packages/model/src/http.ts`, next to
  `myHistoryResponse` (R-25).
- `apps/server/src/history-heads.ts` now imports that shared constant instead of declaring its
  own. The server cap and its tests keep the same 100-entry behaviour.
- Added `apps/demo/src/history-copy.ts`, which maps the two reasons to the working copy and uses
  `HISTORY_STACK_LIMIT` for `expired`:
  - `expired`: “Only your last 100 changes can be undone.”
  - `new-epoch`: “Undo starts fresh after a version is restored.”
- `apps/demo/src/shared-board.tsx` uses that helper.
- Updated the existing shared-browser assertion for the restored-round message.
- Added the **Undrawn working copy (R-15)** note to `docs/design/design-system.md`, outside the
  spec Copy table. It lists the two strings above and TASK-90’s “This edit was not queued.”

No other copy changed, and no wire or HTTP shape changed.

## Tests

- `apps/demo/src/history-copy.test.ts` — cites R-25/R-15; checks the `expired` text literally
  against `HISTORY_STACK_LIMIT`, the `new-epoch` text, and the empty reason.
- Existing `apps/demo/e2e/shared-server.test.ts` restore case asserts the new `new-epoch` copy.
  Its desktop and phone screenshots show the same text.
- The shared suite covers the restored-round undo/redo disabled state around the new text.

## Verification

```text
npm run check
Test Files  108 passed (108)
     Tests  1323 passed (1323)
```

The shared suite passed all 31 tests, including the named-restore assertion and screenshots:

```text
npm run e2e:shared -w apps/demo
31 passed (1.6m)
```

Port 4173 was occupied, so the default suite ran in a disposable copy on port 4286:

```text
npm run e2e -w apps/demo
183 passed (1.8m)
```

Screenshots copied from the shared restore case:

- `/tmp/blanco-task94-evidence/desktop-history-unavailable.png` (1100 × 760)
- `/tmp/blanco-task94-evidence/phone-history-unavailable.png` (390 × 844)

Physical devices were not verified; these are Chromium desktop and phone-viewport screenshots.
The disposable default-suite copy was deleted.
