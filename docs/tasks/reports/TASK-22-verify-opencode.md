# TASK-22 Verify: `Board.Canvas` and IME-safe text editing (opencode)

## Verdict

**pass with fixes** — TASK-22 scope behavior is present and key hard-rule-7 cases pass (canvas tests 11/11, demo e2e 4/4 including CJK reload). **Interference from in-progress TASK-23 changes in `packages/react` and `apps/demo` breaks package-scoped typecheck/prettier and unrelated chrome tests**; TASK-22-specific checks pass.

## Done-check output

Ran in `/Users/julianshen/prj/blanco` (worktree has concurrent TASK-23 edits).

| Command                                                                                                                                                                                                                                                                                                              | Result                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run e2e -w @blanco/demo`                                                                                                                                                                                                                                                                                        | **PASS** — 4 passed (5.5s): stage atomic drag/persistence, offset/coalesce/cancel/resize/dispose, Web Locks read-only second tab, `E-05: editing a sticky with CJK text survives reload`                                                                                        |
| `npx vitest run packages/react apps/demo`                                                                                                                                                                                                                                                                            | **FAIL (TASK-23 interference)** — 1 failed file / 3 failed tests (`packages/react/src/chrome.test.tsx`: `Board.Header`/`Board.Toolbar` undefined; Element type invalid). TASK-22 file `packages/react/src/canvas.test.tsx` passed 11/11. Overall 5 files, 23 passed / 3 failed. |
| `npx vitest run packages/react/src/canvas.test.tsx`                                                                                                                                                                                                                                                                  | **PASS** — 1 file, 11 tests                                                                                                                                                                                                                                                     |
| `npm run typecheck -w @blanco/react`                                                                                                                                                                                                                                                                                 | **FAIL (TASK-23 interference)** — `src/board-chrome.tsx` missing `./chrome-styles`, null/index errors; `chrome.test.tsx` expects `Board.Header/Toolbar` missing from `Board` export.                                                                                            |
| `npm run typecheck -w @blanco/demo`                                                                                                                                                                                                                                                                                  | **PASS**                                                                                                                                                                                                                                                                        |
| `npx eslint packages/react/src/board.tsx packages/react/src/text-input.ts packages/react/src/canvas-editing.ts packages/react/src/canvas.test.tsx packages/react/src/board-provider.tsx packages/react/src/index.ts apps/demo/src/index.tsx apps/demo/e2e/stage.test.ts apps/demo/src/drag-tool.ts --max-warnings 0` | **PASS**                                                                                                                                                                                                                                                                        |
| `npx prettier --check packages/react apps/demo/src apps/demo/e2e apps/demo/index.html apps/demo/package.json apps/demo/playwright.config.mjs apps/demo/tsconfig.json`                                                                                                                                                | **FAIL (TASK-23 interference)** — `packages/react/src/board-shortcuts.ts`, `chrome-actions.ts`, `chrome.test.tsx` need formatting. TASK-22-touched files checked clean when scoped.                                                                                             |

## Interference / scope note

`git status` shows TASK-22-relevant changes plus TASK-23-looking files: `packages/react/src/board-shortcuts.ts`, `chrome-actions.ts`, `chrome.test.tsx`, modified `contracts.ts` (not read deeply), and other react/demo modifications. `packages/react/src/board.tsx` currently exports only `Board.Canvas`; `chrome.test.tsx` imports `Board.Header`/`Board.Toolbar`, causing failures unrelated to TASK-22 brief. I did not change any files.

## Invariant coverage

| Invariant                                                                                   | Test                                                                                                                                                                          | Can it fail?                                                                                                                            |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Hard rule 7: textarea DOM node keeps identity across remote move and unrelated re-renders   | `canvas.test.tsx`: "hard rule 7: position and rerenders preserve textarea identity..."                                                                                        | Yes. M1 killed (key changed to include pose/version-like value) would fail identity; M2 masking removal killed by snapshot expectation. |
| Hard rule 7: nothing submitted during composition; exactly one replace after compositionend | `canvas.test.tsx`: "E-05: IME draft survives..." and "confirmed candidate takes precedence..."                                                                                | Yes. M3 (submit on composition input) killed.                                                                                           |
| Enter/Esc during composition do not end editing / belong to IME                             | `canvas.test.tsx`: "IME draft survives..." sends Enter/Escape with `isComposing:true`; textarea remains                                                                       | Yes. M4 (ended editing on composing key) killed.                                                                                        |
| Caret kept across remote change while composing/editing                                     | `canvas.test.tsx`: remote prefix during composition preserves selection/value; plain typing rebases selection                                                                 | Partial. Composition case covered; candidate-window/native IME caret not verified.                                                      |
| One stage per mount under Strict Mode                                                       | `canvas.test.tsx`: "arch p4: Strict Mode stage effects pair setup and disposal"                                                                                               | Yes. M5 (missing dispose/duplicate setup guard not added) killed by expected dispose/setup counts.                                      |
| No double-drawn text while editing                                                          | `canvas.test.tsx`: stage display editor snapshot masks focused node text to `""` while textarea keeps value                                                                   | Yes. Masking assertion present; visual pixel check not done.                                                                            |
| Double-click/Enter/Text tool open editable field; Esc/Ctrl/Cmd+Enter end; blur commits      | `canvas.test.tsx`: Enter opens selection, plain Enter stays native, Ctrl/Cmd+Enter ends, blur flushes; Text tool opens hit target and closes after tool change                | Yes, jsdom-level.                                                                                                                       |
| CJK text saved and survives reload                                                          | `apps/demo/e2e/stage.test.ts`: "E-05: editing a sticky with CJK text survives reload" uses `keyboard.insertText("卡片顯示步行時間")`, reload checks IndexedDB-backed snapshot | Yes, Playwright/Chromium.                                                                                                               |
| Real IME candidate windows / on-screen keyboards                                            | **Not verified** (physical device required)                                                                                                                                   | N/A - reported as not verified.                                                                                                         |

## Mutants

Targeted mutants run in temp copy `/tmp/task22-react-verify` (outside repo, symlinked node_modules) on TASK-22 files; command `npx vitest run packages/react/src/canvas.test.tsx`.

| Mutant | Change                                                                              | Result                                                                              |
| ------ | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| M1     | Removed text masking in `displayEditor` snapshot/preview (edited text left visible) | **Killed** — "preserve textarea identity..." failed expecting masked `""`           |
| M2     | Made composition `onInput` flush/submit draft during composition                    | **Killed** — composition tests failed (`replace` called / value mismatch)           |
| M3     | Allowed Enter/Escape during composition to close editor                             | **Killed** — IME draft/composition test failed (textbox removed / wrong behavior)   |
| M4     | Cleared focus on every remote scene change by returning no node                     | **Killed** — remote-prefix/identity tests failed (textbox missing)                  |
| M5     | Gave `FieldEditor` unstable key including render counter (forced remount)           | **Killed** — identity test failed (`expect(received).toBe(expected)` same DOM node) |

## Defects

- **T22-D1 (Major, TASK-23 interference/blocker for scoped package checks).** Current worktree has concurrent TASK-23 react/demo edits causing `@blanco/react` typecheck failure, prettier failures, and 3 unrelated chrome test failures. TASK-22 deliverables themselves pass targeted checks, but repo/package scoped verification cannot be clean until TASK-23 files are completed/reconciled.
  - **Reproduction:** `npm run typecheck -w @blanco/react`; `npx vitest run packages/react apps/demo`; `npx prettier --check packages/react ...`.
  - **Suggested fix:** Complete TASK-23 chrome integration (export `Board.Header/Toolbar` or adjust tests/contracts), add missing `chrome-styles`, fix null/index issues, format touched files; then rerun full scoped checks.

## Rule violations

- TASK-22 files inspected (`board.tsx`, `text-input.ts`, `canvas-editing.ts`, `canvas.test.tsx`, demo wiring) use React/DOM appropriately in react/demo packages; no Konva/Yjs direct dependency added outside existing architecture. No module-level mutable editor state observed in inspected TASK-22 files.
- I did not modify repo files; probes/mutants ran in `/tmp`.

## [draft] / assumptions checked

- Codex report `[draft]` items: primary field selection precedence, overlay layout/fill/masking via snapshot+preview, 500ms plain-input idle commit/blur/Ctrl+Cmd+Enter end/Esc, composition empty-confirmation cancel/blur waits for compositionend, anchor conflict reporting — all consistent with tests/code inspected.
- Hard rule 7 is satisfied at jsdom/Playwright abstraction level; physical IME candidate windows/on-screen keyboards explicitly not verified.

## Not verified

- Real IME candidate windows and on-screen keyboards on physical devices.
- Cross-browser native IME event ordering beyond Chromium Playwright + jsdom simulation.
- Live shared-adapter concurrent merge behavior while editing (tests use fake/local session behavior).
- Full package checks for `@blanco/react` due TASK-23 interference (see T22-D1).
