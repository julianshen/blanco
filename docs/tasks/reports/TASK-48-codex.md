# TASK-48 — Isolated drafts UI (C-05)

## Files

- `packages/react/src/drafts.tsx` — reads the actor's draft port, announces a rejection, and displays the review panel or phone sheet.
- `packages/react/src/board-chrome.tsx` — mounts the review surface per board and gates Create new on the live role and status.
- `packages/react/src/board.tsx` — marks affected canvas objects and retains the focused inline editor when its object is deleted.
- `packages/react/src/panels.tsx` — retains the focused built-in inspector field on deletion and offers its text for copying.
- `packages/react/src/phone-sheet.tsx` — keeps the inspector mounted across deletion and shares the clipboard fallback.
- `packages/react/src/text-input.ts` — protects the DOM value and stops writes when a deleted target sends a binding update before React commits the read-only field.
- `packages/react/src/drafts.test.tsx` — fail-first banner, list, permissions, clipboard, creation, marking, cleanup, and focused-input cases.
- `apps/demo/e2e/drafts.html` — fixture entry point.
- `apps/demo/e2e/drafts-page.tsx` — two shared sessions with the in-memory authority and the real IndexedDB pending store.
- `apps/demo/e2e/drafts.test.ts` — rejection/reload/discard, remote deletion and focus identity, restored epoch and retransmission, and phone sizing and axe checks.
- `docs/tasks/reports/TASK-48-codex.md` — this report.

## Exports

- Internal `useDrafts` observes the supplied session port and returns its subscription cleanup through React.
- Internal `DraftsReview` owns dismissal and review state per board. Create new calls `core.node.create` for one sticky with the chosen text, using a fresh editor-generated ID.
- Internal `CopyDraftText` copies the literal string and selects the visible input on clipboard failure.
- Internal `draftReason` and `rejectedOutline` share the reason text and theme-derived outline between the banner and affected objects.

## Commands

| Command                                                                                                                                        | Output                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run packages/react/src/drafts.test.tsx` and the focused inspector selection                                                        | Eight cases failed on the first run. The two inspector identity cases failed before their implementation. All ten passed with the fixes. |
| `npx vitest run packages/react/src plugins/kanban/src/kanban-ui.test.tsx`                                                                      | 10 files passed, 95 tests passed.                                                                                                        |
| `npm run typecheck -w @blanco/react -w @blanco/demo`                                                                                           | Both workspaces exited 0.                                                                                                                |
| `npx eslint packages/react/src apps/demo/e2e/drafts-page.tsx apps/demo/e2e/drafts.test.ts --max-warnings 0`                                    | Exit 0, no diagnostics.                                                                                                                  |
| `npx prettier --check packages/react/src apps/demo/e2e/drafts* docs/tasks/reports/TASK-48-codex.md`                                            | All matched files use Prettier code style.                                                                                               |
| `git diff --check`                                                                                                                             | Exit 0, no diagnostics.                                                                                                                  |
| `npm run e2e -w @blanco/demo -- e2e/drafts.test.ts e2e/phone.test.ts e2e/a11y.test.ts e2e/presence.test.ts e2e/kanban.test.ts --timeout=15000` | 18 Chromium tests passed in 15.1 seconds. Ran against a temporary copy with the TASK-48 files overlaid.                                  |

The rejected edit persisted across reload and copied the same text through the browser clipboard. The deletion case confirmed the original phone textarea stayed mounted, focused and read-only. It copied the local value with zero outgoing transactions and left the remote object deleted. The restore case checked the new peer epoch, the old text in the drawer, zero accepted writes and an empty `resentDrafts` list.

## Guesses

- **[draft] Review order and dismissal.** Current stores and the adapter expose oldest first. The UI reverses their order and announces the newest undismissed draft. Dismissal lasts for the mounted board. The data remains available from Drafts.
- **[draft] Create new.** One selected field makes one fresh sticky filled with that field's text. The source draft stays available until the user discards it. The existing command handles validation and settlement.
- **[draft] Deleted input.** Built-in inputs retain the last rendered field until the user closes it or changes the object. An explicit Copy can use its current DOM value. That value is not added to the durable draft port unless it was submitted through the session.
- **[draft] Discard.** The row stays visible with its discard action disabled while the UI awaits the port's update. Closing and reopening permits a retry if the row still exists.

### New strings for review

- Actions and headings: **Review**, **Dismiss**, **Drafts**, **Close**, **Copy**, **Discard**, **Create new**.
- Defaults: **Edit**, **The board refused the change**, **Time unavailable**, **No drafts**.
- Banner: **{description}{ · object name or ID}. {reason}. Your draft is kept here. Review the draft to keep your work. ({code})**
- Clipboard: **Text copied.** and **Clipboard is unavailable. Your text is still here. Copy the selection manually.**
- Creation failure: **{reason} Your draft is still here. Copy it or try again.**

The implementation uses the existing **A version was restored**, **Your access changed**, **Deleted**, **Done**, **Draft text**, and **Edit text** copy where applicable. Field labels and rule messages come from the data.

## Contract problems

- **Draft time and ordering.** `Draft` exposes no isolation timestamp, and `DraftPort.list()` does not declare an order. The durable store already retains `isolatedAt` internally. Exposing that value would allow real time labels and formalize ordering for other adapters. Until then the row shows **Time unavailable** and the review uses the current adapter's order.
- **Deletion attribution.** Session `Change` contains a source, affected IDs and a snapshot. It exposes no deleting actor or commit attribution. The interface would need to supply that data for the UI to name a person.
- **Discard outcome.** `DraftPort.discard` returns `void`. The UI can observe a successful removal through the port and has no failure signal to display if persistence fails.

## Not verified

Physical devices, hardware touch, mobile clipboard permission prompts and real IME were not verified. Chromium touch emulation and granted clipboard permissions covered the fixture. The retained DOM identity is verified for the built-in canvas and inspector editors. Custom presentation panels control their own input lifetime. The phone sheet can offer a copied preview of their last input, and keeping the same custom DOM node after a panel unmount would require panel cooperation.

## Fixes

- **TASK48-C01.** The shared adapter records `Draft.isolatedAt` from its clock at isolation. IndexedDB writes and reloads that value using the existing `txnDrafts.isolatedAt` column. The port lists and announces drafts newest first, with ascending ID order for equal timestamps, both live and after reopening. The review consumes the port order directly and uses it for both the banner and rows.
- **Relative time.** Rows use a `time` element with an ISO datetime. Its English relative label uses elapsed minutes, hours or days and refreshes once per minute while Review is open. The browser test checks that a reloaded draft displays **now** with a recent epoch timestamp.
- **TASK48-C02.** Deletion uses **Deleted**, with no deleting actor attribution.
- **TASK48-C03.** Discard still returns `void`. The row stays visible until the port removes it. The regression exercises a pending discard and confirms that repeated clicks issue one request.

Four assertions failed before the update. The IndexedDB tests lost the timestamp on readback, the shared session listed drafts in insertion order without timestamps, and the banner chose the oldest item from a newest-first port.

| Command                                                                                                                                                   | Output                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `npx vitest run packages/react/src packages/local/src packages/shared-client/src`                                                                         | 17 files passed, 212 tests passed.                          |
| `npm run typecheck -w @blanco/react -w @blanco/local -w @blanco/shared-client -w @blanco/demo`                                                            | All four workspaces exited 0.                               |
| `npx eslint packages/react/src packages/local/src packages/shared-client/src apps/demo/e2e/drafts-page.tsx apps/demo/e2e/drafts.test.ts --max-warnings 0` | Exit 0, no diagnostics.                                     |
| `npx prettier --check packages/react/src packages/local/src packages/shared-client/src apps/demo/e2e/drafts* docs/tasks/reports/TASK-48-codex.md`         | All matched files use Prettier code style.                  |
| `git diff --check`                                                                                                                                        | Exit 0, no diagnostics.                                     |
| `npm run e2e -w @blanco/demo -- e2e/drafts.test.ts --timeout=15000`                                                                                       | 3 Chromium tests passed in 3.2 seconds in a temporary copy. |

## Fixes 2

- **TASK48-01.** The built-in inspector tracks the focused input by node ID and field kind and key. A remote deletion keeps that DOM input, its focus and its current value. It becomes read-only, is described by **Deleted**, and offers **Copy**. Scalar and pose blur handlers check the live scene before writing. The retained panel also hides the lock action. No new strings.
- **TASK48-02.** Added a test that types, deletes and advances the 500 ms idle timer, and a test that starts composition, deletes and then dispatches composition end. Both trigger the pending event before React detaches the text listener and assert zero writes. The existing guards already implement this behavior.
- **TASK48-03.** Both pending-store contracts and all callers now use `isolate(scope, draft)`. Both implementation bodies already accepted those two arguments and use `Draft.isolatedAt` as the timestamp.

Before the fix, the focused scalar property disappeared on desktop and phone, and each of the five pose inputs disappeared on desktop. All seven cases failed at the post-delete input lookup. The same tests now check DOM identity, focus, read-only state, the exact clipboard value and no writes after focusing **Copy**. Updating the IndexedDB tests to call the two-argument contract first produced `TS2554: Expected 3 arguments, but got 2`.

For mutation checks, each guard was removed independently in a temporary copy. Running `npx vitest run packages/react/src/drafts.test.tsx -t 'pending idle flush'` without the flush guard and `npx vitest run packages/react/src/drafts.test.tsx -t 'pending composition end'` without the composition-end guard each failed with `expected "vi.fn()" to not be called at all, but actually been called 1 times`.

| Command                                                                                                                                                   | Output                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `npx vitest run packages/react/src packages/local/src packages/shared-client/src`                                                                         | 17 files passed, 220 tests passed.         |
| `npm run typecheck -w @blanco/react -w @blanco/local -w @blanco/shared-client -w @blanco/demo`                                                            | All four workspaces exited 0.              |
| `npx eslint packages/react/src packages/local/src packages/shared-client/src apps/demo/e2e/drafts-page.tsx apps/demo/e2e/drafts.test.ts --max-warnings 0` | Exit 0, no diagnostics.                    |
| `npx prettier --check packages/react/src packages/local/src packages/shared-client/src apps/demo/e2e/drafts* docs/tasks/reports/TASK-48-codex.md`         | All matched files use Prettier code style. |
| `npm run e2e -w @blanco/demo -- e2e/drafts.test.ts --timeout=15000`                                                                                       | 3 Chromium tests passed in 2.7 seconds.    |
| `git diff --check -- packages/react/src packages/local/src packages/shared-client/src`                                                                    | Exit 0, no diagnostics.                    |

The scalar and pose cases ran in jsdom. The existing phone deletion fixture ran in Chromium with clipboard permissions granted. Physical devices, hardware touch, mobile clipboard permission prompts and native IME were not verified.
