# TASK-94: working copy for the two undo-unavailable reasons (collab.undo, R-25, R-15)

The design gives no text for these two reasons, so TASK-88 used placeholder wording. The owner
asked for a suggestion on 2026-12-01 and the coordinator set this working copy, which the owner
may still change:

| Reason      | Current text                                           | New text                                         |
| ----------- | ------------------------------------------------------ | ------------------------------------------------ |
| `expired`   | "Earlier undo history expired"                         | "Only your last 100 changes can be undone."      |
| `new-epoch` | "Undo history was cleared when the board was restored" | "Undo starts fresh after a version is restored." |

The "100" must come from the server's history cap constant through a shared place the demo can
import without depending on `apps/server` (for example a named constant in `packages/model` next
to `myHistoryResponse`, used by both the server cap and this text). If moving the constant would
change the server's behaviour or its tests, stop and report.

Write: `apps/demo/src/shared-board.tsx`, `apps/demo/e2e` (only the assertions that quote these
strings), `packages/model/src` and `apps/server/src` only for the shared cap constant,
`docs/design/design-system.md` only to add an "Undrawn working copy (R-15)" note listing these two
strings and TASK-90's "This edit was not queued." (not the spec Copy table, which lists only
strings the spec gives). Never check out, restore or stash any file.

## Tests (cite R-25, R-15)

Update the existing browser assertions to the new strings. A unit or component test that the
`expired` text uses the shared cap constant. `npm run check`, the shared suite, and the default
suite if `apps/demo/src` changes affect it.

Desktop and phone screenshots of the `new-epoch` text after a named restore. Physical devices not
verified.

## Report

`docs/tasks/reports/TASK-94-opencode.md`, Prettier-formatted. If ports 4173 and 4174 are busy, run
browser suites in a disposable copy on other ports and say so.
