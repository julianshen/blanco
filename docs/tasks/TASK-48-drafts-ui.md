# TASK-48: isolated drafts UI (C-05)

Write directories: `packages/react/src/`, and new files under `apps/demo/e2e/` (`drafts*`). Do not
edit `packages/session`, `packages/model`, `packages/editor/src/contracts.ts` or
`packages/shared-client`; report a missing declaration as a contract problem. Never check out,
restore or stash any file. OpenCode is editing `packages/local/src/undo.test.ts` and
`packages/konva/src/image.test.ts`; leave them alone.

Read: `docs/specs/product.md` C-05 and p10 (version restored, access changed: "Protect drafts");
`docs/design/screens.md` "collab.sync-status" (Transaction rejected, Role downgraded, Version
restored); `docs/design/design-system.md` the remote states table (Error or rejected, around line
96), the Copy table and "Rules for new copy" (around line 280 to 310); arch p14 ("preserve copyable
drafts … do not automatically resend the old epoch") and p16 scenario 3 ("Show Deleted, allow
copying the draft … cannot automatically recreate the object"), in
`docs/source/text/Blanco_Software_Architecture_and_Interfaces_EN.txt`;
`packages/session/src/contracts.ts` `Draft` and `DraftPort`; `packages/react/src/board.tsx` (the
session passthrough already forwards `drafts`). CLAUDE.md hard rules 3, 4, 6, 7, 10, 12.

## Problem

The shared adapter isolates work the authority will not take (rejected, stale epoch, deleted
target) and exposes it as `Session.drafts`. Nothing reads it, so a user whose edit was refused
sees nothing and loses the text they typed.

## Behaviour `[draft]`

- **Banner:** when a draft appears, a banner names what was refused and why, in the three-part form
  (what happened, what is safe, what to do next), with the problem code after the sentence. Use
  `Draft.description` and the affected object's name or title when it still exists. Reasons:
  rule rejection, `STALE_EPOCH` ("A version was restored", from the Copy table), `DELETED`
  ("Deleted", from the Copy table, naming who deleted it when the change source says so). The
  banner offers "Review" and dismisses without discarding.
- **Drafts list:** a panel (desktop) or sheet (phone) lists the actor's drafts, newest first. Each
  row: description, reason, time, and per text in `Draft.texts` a read-only preview with a "Copy"
  action (clipboard; keyboard reachable) and "Discard" (`DraftPort.discard`). Where the role
  allows creating objects, "Create new" submits a new object holding the draft text as one
  ordinary transaction through the editor's commands, never by resubmitting `Draft.ops`
  (arch p14, p16; hard rule 10). Never offer to recreate a deleted object with its old id.
- **Objects:** an object named in an open draft's `affected` shows the "Error or rejected"
  remote state (outline from `status.danger` and a text reason, never colour alone). A deleted
  object being edited locally: its focused input is not remounted by the deletion until the user
  has had the chance to copy (hard rule 7), and it shows "Deleted".
- Drafts survive reload when the adapter keeps them (local `txnDrafts` store is durable); the UI
  only reads the port. Discard removes the row everywhere at once. Two providers on one page each
  show only their own session's drafts (hard rule 3). Every `subscribe` is cleaned up on unmount
  (hard rule 4).
- Colours, sizes and copy come from `@blanco/theme` and the Copy table. New strings follow "Rules
  for new copy"; list each new string in your report so the owner can rule on it.
- Phone: banner, sheet and row actions are at least 44 × 44 CSS px (hard rule 12).

## Tests

- Unit (react, jsdom, fake `DraftPort`): banner text per reason, with the code after the
  sentence; list order and rows; Copy writes exactly `Draft.texts[i].text`; Discard calls
  `discard(id)` once and the row goes; Create new submits one transaction with the draft text and a
  fresh id and never `Draft.ops`; "Create new" absent for a viewer or commenter; a draft for a
  deleted object never offers recreating it; affected-object outline and text reason; unmount
  cleans up; two providers independent.
- Playwright: new `apps/demo/e2e/drafts.html` and page, two shared sessions against the in-memory
  authority from `@blanco/shared-client/testing`. Cover (1) `deny` a text edit: banner, Review,
  Copy gives the typed text, Discard clears it; (2) `remote` deletes a card while the other view
  edits its title: "Deleted" shown, focused input kept, Copy works, no recreation; (3) `restore`
  moves the epoch: pending work becomes drafts, nothing is resent (check `resentDrafts` is empty).
  Also 44 px targets at 390 × 844 and an axe scan of the banner and drafts sheet.

## Report

`docs/tasks/reports/TASK-48-codex.md`, Prettier-formatted, with the scoped done-check output and
the list of new strings. State plainly that touch, clipboard permission prompts on phones, IME and
physical devices are not verified.

## Contract rulings (TASK48-C01 to C03)

- **C01:** `Draft.isolatedAt` (epoch milliseconds) is added in `packages/session/src/contracts.ts`,
  and `DraftPort.list()` is newest first by `isolatedAt`, ties by `id`. Populate it in
  `packages/shared-client` (set when the adapter isolates the work) and carry it through the
  durable store in `packages/local/src/pending-store.ts` (the `txnDrafts` record already keeps
  `isolatedAt`). Your write scope now includes those two places and their tests. Rows show a
  relative time from it; drop the "Time unavailable" string.
- **C02:** naming who deleted an object needs commit attribution in `Change`, which is not drafted.
  Show "Deleted" without a name for now. Recorded as open in `docs/reviews/DISPOSITION.md`.
- **C03:** `discard` stays `void`. The row disappears when the port's list no longer has it; no
  failure UI.
