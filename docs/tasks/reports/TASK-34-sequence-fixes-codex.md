# TASK-34 U-06 Sequence fixes

Fixed RV34-SEQ-01 through RV34-SEQ-06. The original Sequence UI failed eight Chromium regression probes covering the six findings before the implementation edits. The final suite also checks both relative move controls, a change to the reviewed fragment, capture loss, and the exact direction of PaintPort arrow paths.

| Finding     | Fix and regression coverage                                                                                                                                                                                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RV34-SEQ-01 | Call, Participant and Fragment text fields use TASK-36 `useBoundText`. A newer label survives a dirty IME completion and the input reports the conflict. Selection switching and untouched blur perform no replacement.                                                                                                                                             |
| RV34-SEQ-02 | The shared hook owns the binding per field and releases it on scope changes. The browser test observes the failure from an accepted receipt's later settlement and verifies that just one binding remains active after switching fields.                                                                                                                            |
| RV34-SEQ-03 | Branch review uses TASK-36 `useBoundConfirmation` with the selected event, source fragment, destination fragment and insertion anchor. The tests invalidate review on selection away and back, an intervening event edit and an intervening source fragment edit.                                                                                                   |
| RV34-SEQ-04 | Fragment selection and both Move buttons share a branch-exit path. The tests observe zero submissions while review is open, one exact reorder on confirmation, and zero on cancellation. The authority still rejects a linked return before its call.                                                                                                               |
| RV34-SEQ-05 | Message drags update only the preview until release, then submit one `blanco.sequence.reorder` with an insertion anchor. Capture loss clears the gesture. The order keys drive the vertical diagram and inspector order after both pointer and button moves. The submitted event's stored pose remains intact.                                                      |
| RV34-SEQ-06 | The layout resolves message endpoints to participant lifelines. PaintPort places the arrowhead at the target for calls and returns, and returns retain their dash pattern. Changing Source changes the actual canvas bitmap. A painter test checks exact path coordinates and direction after a participant crosses another lifeline while preserving endpoint IDs. |

## Files

- `plugins/sequence/src/index.ts`
- `plugins/sequence/src/inspector.tsx`
- `plugins/sequence/src/painters.ts`
- `plugins/sequence/src/seq-data.ts`
- `plugins/sequence/src/sequence-ui.test.tsx`
- `plugins/sequence/src/timeline.ts`
- `plugins/sequence/src/timeline-tool.ts`
- `apps/demo/e2e/sequence-page.tsx`
- `apps/demo/e2e/sequence.test.ts`
- `docs/tasks/reports/TASK-34-sequence-fixes-codex.md`

## Exports

- `createSequenceCanvasSession(session)` supplies stable, derived canvas snapshots and forwards edits to the backing session. The e2e page uses it for `BoardProvider` and keeps the backing session for stored-scene assertions.
- `sequenceTimelineTool` names the timeline tool registered by each Sequence plugin activation. Its drag state belongs to the editor instance.

## Commands

| Command                                                                                                                            | Result                                    |
| ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run plugins/sequence/src`                                                                                              | 3 files passed, 26 tests passed           |
| `npm run typecheck -w @blanco/plugin-sequence -w @blanco/demo`                                                                     | Both workspaces exited 0                  |
| `npx eslint plugins/sequence apps/demo --max-warnings 0`                                                                           | Exit 0                                    |
| `npx prettier --check plugins/sequence apps/demo/e2e/sequence-page.tsx apps/demo/e2e/sequence.test.ts apps/demo/e2e/sequence.html` | All matched files use Prettier code style |
| `npm run e2e -w @blanco/demo -- e2e/sequence.test.ts`                                                                              | 14 passed in 4.5s, in an isolated copy    |
| `git diff --check`                                                                                                                 | Exit 0                                    |

The browser run wrote its screenshot to `/tmp/blanco-seqfix.hyOFG7/.claude/evidence/TASK-34-sequence/sequence-board.png`.

## Guesses

- **[draft]** Vertical drag reorders within the event's current timeline. Moving out of a fragment uses the inspector's reviewed action. A specified canvas interaction for dropping across fragment boundaries would settle that behavior.
- **[draft]** Timeline layout uses theme spacing for rows and branch labels, with a loop for a self-message. A design ruling on row spacing and loop geometry can replace these presentation defaults.

## Contract problems

PaintPort receives one node at a time. The test-page host wraps its canvas session to supply derived poses and path coordinates, with the backing session remaining the source for persistence and export. An explicit scene-aware presentation input would allow registration alone to provide the layout to any canvas host.

## Not verified

The browser checks use Chromium composition events and local adapter writes. Physical IME, shared-room sync, other browsers, and the three separate findings RV34-SEQ-07 through RV34-SEQ-09 were outside this pass.
