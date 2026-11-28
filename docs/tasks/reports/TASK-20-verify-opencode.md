# TASK-20 Verify: `core.history.undo` / `core.history.redo` (opencode)

## Verdict

**pass with fixes** — Core command behavior is present and scoped checks pass, but TASK-20 requires listening to `session.history.subscribe` so availability observers can refresh; implementation does not subscribe and does not document/report the gap in code/contract beyond Codex report. History subscribe refresh remains unimplemented.

## Done-check output

Ran in `/Users/julianshen/prj/blanco`:

`npx vitest run packages/editor && npm run typecheck -w @blanco/editor && npx eslint packages/editor --max-warnings 0 && npx prettier --check packages/editor`

```text
 RUN  v5.1.2 /Users/julianshen/prj/blanco
 Test Files  6 passed (6)
      Tests  58 passed (58)

> @blanco/editor@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json

Checking formatting...
All matched files use Prettier code style!
```

## Invariant coverage

| Invariant                                                                                                                                                                             | Test                                                                                         | Can it fail?                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Availability: no history port/capability unavailable with reason "This board does not keep history"                                                                                   | `history-commands.test.ts`: "missing capability or port explains unavailable history..."     | Yes. M1 (removed capability/port guard) killed by test failure.                                                                                                              |
| Availability: null undo/redo target unavailable with "Nothing to undo"/"Nothing to redo"                                                                                              | `history-commands.test.ts`: each action availability uses matching current session target    | Yes. M2 (always available with bad txnId) killed.                                                                                                                            |
| Availability: read-only view unavailable; viewers cannot undo/redo                                                                                                                    | `history-commands.test.ts`: "viewers and read-only sessions cannot submit..."                | Yes for covered cases. Relies on editor read-only gate (`create-editor.ts` VIEW_COMMAND_IDS exclusion) plus availability; also kills M5 when redo missing gave wrong reason. |
| Exactly one submit per execute naming current target                                                                                                                                  | `history-commands.test.ts`: each action submits exactly one operation with current target... | Yes. M3 (wrong txnId) killed. Checks submit called once with current target.                                                                                                 |
| Receipt passes through unchanged; outcome/settlement preserved                                                                                                                        | same submit test asserts `result.value.receipt` identity and settled identity                | Yes. M4 (dropped receipt/affected) killed.                                                                                                                                   |
| Viewers cannot undo/redo (execute blocked)                                                                                                                                            | read-only/viewer test asserts execute not ok and no submissions                              | Yes; checks no submit.                                                                                                                                                       |
| Listen to `session.history.subscribe` so availability observers can refresh; expose nothing new on Editor; re-emit through subscribeView only if pattern exists, otherwise report gap | **None.**                                                                                    | **Gap/defect.** Probe in temp copy showed `history.subscribe` notification did not emit `subscribeView` (test passed). Implementation never subscribes to `session.history`. |

## Mutants

Mutations run in temp copy `/tmp/task20-verify-muts` (outside repo, symlinked `node_modules`), command `npx vitest run packages/editor/src/history-commands.test.ts`.

| Mutant | Change                                                                       | Result                                                             |
| ------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M1     | Removed history capability/port guard                                        | **Killed** - TypeError/failed test in missing capability/port case |
| M2     | Treated null target as available with fallback txnId                         | **Killed** - 2 failed                                              |
| M3     | Submitted `"wrong"` txnId instead of current target                          | **Killed** - 2 failed                                              |
| M4     | Returned empty affected/undefined receipt on submit success                  | **Killed** - 2 failed                                              |
| M5     | Registered undo only, omitted redo                                           | **Killed** - 4 failed (redo unknown/unavailable)                   |
| M6     | Used `Redo` description for redo submit instead of literal `"Undo"` fallback | **Killed** - 1 failed (test expects `"Undo"` description for both) |

## Defects

- **T20-D1 (Major, spec/task gap).** TASK-20 requires: "Listen to `session.history.subscribe` so availability observers (the toolbar) can refresh: expose nothing new on `Editor`; re-emit through `subscribeView` only if the editor already has a pattern for availability changes, otherwise report the gap." Implementation does not subscribe to `session.history` and does not emit any availability/view refresh. Codex report notes the gap, but code/task behavior is incomplete.
  - **Reproduction:** In temp probe, create editor with session.history.subscribe capturing listener, subscribeView spy, change undo target and invoke history listener; `subscribeView` not called. Availability is read live on query, so passive toolbar observers cannot refresh without polling.
  - **Suggested fix:** Subscribe to `session.history.subscribe()` when present during editor construction; on notification, either re-emit view/availability signal through an existing pattern (none obvious on Editor contract) or add a narrowly-scoped internal refresh mechanism consistent with editor patterns. At minimum, document/implement the chosen contract-compliant refresh path; do not add new public Editor API without spec/contract update.

- **T20-D2 (Minor, test/assumption fragility).** Redo submit description is hardcoded to `"Undo"` and test enforces it. TASK-20 says "description naming what is undone... otherwise \"Undo\""; this is ambiguous for redo. Current behavior matches Codex [draft] assumption but is easy to regress/misinterpret.
  - **Reproduction:** M6 changing redo submit description to `"Redo"` fails history command tests.
  - **Suggested fix:** Clarify spec/contract for redo submit description; align test name/comment with decided string.

## Rule violations

- Changes are confined to `packages/editor/src/commands.ts` and `packages/editor/src/history-commands.test.ts` (task-appropriate). No other files changed by inspection of `git status/diff`.
- No new dependencies observed. No module-level mutable state added. No Konva/Yjs/DOM/Node API in non-test editor code touched. No array index used as identity.
- Existing declarations/contracts not changed; commands use existing `Session.history`, `Receipt`, `CommandOutcome` shapes.

## [draft] / report assumptions checked

- Codex `[draft]` missing history capability/port uses "This board does not keep history": matches TASK-20 brief fallback; design copy table has no specific history string (checked). Acceptable draft.
- Codex assumption submit description uses literal `"Undo"` fallback for both operations: matches brief fallback text but ambiguous for redo; tracked as T20-D2.
- Codex reported history subscription/toolbar invalidation gap: confirmed; escalated as T20-D1 because TASK-20 explicitly requested listening/reporting pattern.

## Not checked

- Host toolbar refresh wiring/end-to-end UI behavior.
- Desktop shortcut wiring.
- Real Session/HistoryPort implementations beyond fake session.
- Concurrent history target changes during in-flight submit beyond single-threaded fake.
- Full repo `npm run check` / format; only scoped done-check run.

## Fixes

Applied TASK-20 review ruling (after verification). `Editor.subscribeAvailability` was already declared in `packages/editor/src/contracts.ts` by the user; implemented it in `packages/editor/src/` only.

- `packages/editor/src/create-editor.ts`: added `availabilityListeners`, microtask-coalesced `notifyAvailability()` (at most once per synchronous burst `[draft]`), `subscribeAvailability()` returning cleanup safe twice; notifications on view changes (`notifyView`), session scene changes (`session.subscribe`), session status changes (`session.subscribeStatus`), history target changes (`session.history.subscribe` when present), and plugin load/unload via registry callback. Dispose clears listeners and unsubscribes history/status/session.
- `packages/editor/src/registry.ts`: added optional `onChange` callback to `activateBuiltIn`/`activateAll`/internal `activate`; invoked on plugin activation and on plugin cleanup/unload.
- `packages/editor/src/history-commands.test.ts`: added ruling test covering view/session/status/history/plugin notification sources, burst coalescing, dispose plugin-unload notification, and cleanup-safe-twice.

**Scoped done-check:** `npx vitest run packages/editor` PASS (6 files, 59 tests). `npm run typecheck -w @blanco/editor` PASS. `npx eslint packages/editor --max-warnings 0` PASS. `npx prettier --check packages/editor` PASS.

**Not changed:** `packages/editor/src/contracts.ts` (user-declared), no other packages/files.
