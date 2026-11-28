# TASK-20: `core.history.undo` and `core.history.redo` in `packages/editor`

Write directory: `packages/editor/src/` (not `contracts.ts`).

Read: `packages/session/src/contracts.ts` (`HistoryPort`, `Session.history`); `packages/editor/src/contracts.ts`
(`Editor.execute` doc); `docs/specs/contracts.md` command table row `core.history.*`;
`docs/specs/product.md` E-02 and the desktop shortcuts (`Ctrl/Cmd+Z` personal undo);
`docs/design/design-system.md` Copy table for the unavailable reasons if it has them.

- Register `core.history.undo` and `core.history.redo` as built-in write commands. Each submits one
  `history.undo` or `history.redo` operation naming `session.history.undoTarget()` or
  `redoTarget()`, with a description naming what is undone (the target record's description when
  the session exposes it, otherwise "Undo").
- Availability: unavailable with a reason when the session has no `history` (capability not
  declared: "This board does not keep history" `[draft]` unless the Copy table has a string), when
  the target is null ("Nothing to undo" / "Nothing to redo"), or when the view is read-only.
- The outcome's receipt settles with the session's `applied` or `noop` and its skipped list; pass
  it through unchanged.
- Listen to `session.history.subscribe` so availability observers (the toolbar) can refresh:
  expose nothing new on `Editor`; re-emit through `subscribeView` only if the editor already has
  a pattern for availability changes, otherwise report the gap.

Tests with a fake session that has a `HistoryPort`: availability in each case; one submit per
execute with the right target; a viewer cannot undo; no history port means unavailable with the
reason.

## Review ruling (after verification)

From `reports/TASK-20-verify-opencode.md`. `Editor.subscribeAvailability` is now declared.
Implement it: notify listeners (at most once per synchronous burst `[draft]`) on view changes,
session changes and status changes, `session.history.subscribe` events, and plugin load or
unload. The cleanup is safe twice and dispose drops all listeners. Tests for each source.
