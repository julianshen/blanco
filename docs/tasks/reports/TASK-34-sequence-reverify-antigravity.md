# TASK-34 U-06 Sequence UI re-verification

## Verdict

**Pass.** All six requested findings (`RV34-SEQ-01` through `RV34-SEQ-06`) are fixed and verified. Every scoped unit, typecheck, ESLint, Prettier, and all 14 Playwright E2E tests in `apps/demo/e2e/sequence.test.ts` pass without mutating repository code. (`RV34-SEQ-07` through `RV34-SEQ-09` were outside Codex's fix pass and remain as noted in the original verification report.)

## Done-check output

| Command                                                                                                           | Observed output                                   |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `npx vitest run plugins/sequence/src`                                                                             | `Test Files 3 passed (3)`, `Tests 26 passed (26)` |
| `npm run typecheck -w @blanco/plugin-sequence`                                                                    | Exit 0 (`tsc --noEmit -p tsconfig.json`)          |
| `npx eslint plugins/sequence/src apps/demo/e2e/sequence-page.tsx apps/demo/e2e/sequence.test.ts --max-warnings 0` | Exit 0, zero warnings                             |
| `npx prettier --check plugins/sequence/package.json plugins/sequence/src apps/demo/e2e/sequence*`                 | `All matched files use Prettier code style!`      |
| `npm run e2e -w @blanco/demo -- e2e/sequence.test.ts`                                                             | `14 passed (4.9s)`                                |

## Invariant coverage

| Finding                                                                                          | Fix verification                                                                                                                                                                                                                                                                                                                                                       | Can it fail?                                                                                                                   |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `RV34-SEQ-01` (Same-event IME composition cannot overwrite newer text)                           | `plugins/sequence/src/inspector.tsx:26-59` uses `useBoundText` with `key={text.key}`; `e2e/sequence.test.ts` tests `RV34-SEQ-01: dirty IME cannot overwrite a newer same-event label`, `selecting another event abandons the old composition`, and `untouched text blur performs no replacement after a remote update` all pass.                                       | Yes — replacing `useBoundText` with raw `replace` overwrites the remote label and fails the E2E test.                          |
| `RV34-SEQ-02` (Text bindings release and late failed settlement is shown)                        | `useBoundText` manages binding disposal and surfaces `text.problem`; `e2e/sequence.test.ts` (`RV34-SEQ-02: text bindings release and late failed receipt is shown`) passes.                                                                                                                                                                                            | Yes — leaking bindings or dropping settlement errors fails the E2E test.                                                       |
| `RV34-SEQ-03` (Branch confirmation invalidated on selection away/back or reviewed record edits)  | `plugins/sequence/src/inspector.tsx:74` uses `useBoundConfirmation(editor, selectedId)`; `e2e/sequence.test.ts` tests `branch confirmation does not revive after switching selection away and back`, `RV34-SEQ-03: intervening event change invalidates branch confirmation`, and `RV34-SEQ-03: a change to the reviewed fragment invalidates a branch exit` all pass. | Yes — checking only `node.id` and `parentId` fails the away/back and intervening-edit tests.                                   |
| `RV34-SEQ-04` (`Move up` / `Move down` require review before leaving a branch)                   | `plugins/sequence/src/inspector.tsx` routes fragment select and both move buttons through branch-exit review; `e2e/sequence.test.ts` (`RV34-SEQ-04: Move up prompts before leaving a branch` and `RV34-SEQ-04: Move down requires review and cancel leaves the branch unchanged`) pass.                                                                                | Yes — calling `executeReorder` directly from Move up/down commits immediately without review and fails the E2E test.           |
| `RV34-SEQ-05` (Vertical drag and non-drag reorder agree on timeline order; capture loss cancels) | `plugins/sequence/src/timeline-tool.ts` (`blanco.sequence.timeline`) previews on move, submits one `blanco.sequence.reorder` on release, and clears on cancel/lost capture; `createSequenceCanvasSession` projects order keys to diagram Y; `e2e/sequence.test.ts` tests 9, 11, and 12 pass.                                                                           | Yes — submitting `node.place` instead of `blanco.sequence.reorder` or skipping order-driven Y projection fails tests 9 and 11. |
| `RV34-SEQ-06` (Arrows follow source/target participant lifelines)                                | `plugins/sequence/src/timeline.ts` and `painters.ts` resolve message endpoints to participant lifelines with arrowheads at the target; `e2e/sequence.test.ts` (`RV34-SEQ-06: changing directed endpoints moves visible message arrow`) and unit tests pass.                                                                                                            | Yes — drawing arrows from the static event box fails the visible canvas pixel/arrow check.                                     |

## Mutants

Re-verification relied on targeted inspection of `plugins/sequence/src/inspector.tsx` and `plugins/sequence/src/timeline-tool.ts` plus the 26 Vitest tests and 14 Playwright E2E regression tests. No source mutations were run in this re-check.

## Defects

- None in `RV34-SEQ-01` through `RV34-SEQ-06`.

## Rule violations

- None. Only `docs/tasks/reports/TASK-34-sequence-reverify-antigravity.md` was written in the repository.

## Not checked

- Physical phone/IME devices, non-Chromium browsers, and `RV34-SEQ-07` through `RV34-SEQ-09` (outside this fix pass).
