# TASK-23 Verify: header, toolbar and shortcuts (desktop) (opencode)

## Verdict

**pass** — Scoped done-checks pass in current worktree (react+demo vitest 4/27, react/demo typecheck, eslint, prettier, demo e2e 6/6). Hard rule 8 save-state wording, shortcut gating/remapping/isolation, availability-reason exposure, keyboard-only flow, and accessible names are covered by tests and targeted mutants.

## Done-check output

Ran in `/Users/julianshen/prj/blanco`:

| Command                                                                                                                                                               | Result                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run packages/react apps/demo`                                                                                                                             | **PASS** — 4 files, 27 tests                                                                                                                                                                                        |
| `npm run typecheck -w @blanco/react`                                                                                                                                  | **PASS**                                                                                                                                                                                                            |
| `npm run typecheck -w @blanco/demo`                                                                                                                                   | **PASS**                                                                                                                                                                                                            |
| `npx eslint packages/react apps/demo --max-warnings 0`                                                                                                                | **PASS**                                                                                                                                                                                                            |
| `npx prettier --check packages/react apps/demo/src apps/demo/e2e apps/demo/index.html apps/demo/package.json apps/demo/playwright.config.mjs apps/demo/tsconfig.json` | **PASS**                                                                                                                                                                                                            |
| `npm run e2e -w @blanco/demo`                                                                                                                                         | **PASS** — 6 passed (6.2s), includes keyboard sticky create/undo/redo, accessible tool names, read-only rail, Pan camera-only, Connector two clicks, screenshot `../../.claude/evidence/TASK-23/header-toolbar.png` |

## Invariant coverage

| Invariant                                                                                                                                       | Test                                                                                                                                                            | Can it fail?                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Hard rule 8: save-state wording per status; "Saved locally" only durable local; "This tab only" for tabOnly; quota shown on local quota problem | `chrome.test.tsx`: "hard rule 8: the header follows live durability..." and "quota failure announced..."                                                        | Yes. M1 changed durable local to "Saved" and killed 2 tests. M4 removed problem state update and killed quota announcement test.   |
| Shortcuts ignored in text fields and during IME composition; remappable; per-provider listeners only                                            | `chrome.test.tsx`: remap/textarea/composition/isComposing test; two-provider isolation; disposal test                                                           | Yes. M2 made `isTextInput` always false and killed shortcut-gating test. M3 removed composition/text-input guards and killed test. |
| Disabled tools expose reason; undo availability reason shown                                                                                    | `chrome.test.tsx`: undo disabled has aria-describedby containing "Nothing to undo"; quota/undo feedback cases                                                   | Yes. M5 removed `aria-keyshortcuts` (accessibility wiring) killed; reason exposure asserted via describedby text.                  |
| No window-level listeners; two providers isolated                                                                                               | `BoardRoot` uses element `onKeyDown/onComposition*` handlers, not window listeners (inspection); isolation/disposal tests pass                                  | Yes by isolation tests; code inspection confirms no window addEventListener for shortcuts.                                         |
| Keyboard-only flow; accessible names                                                                                                            | `apps/demo/e2e/stage.test.ts`: Tab to tools, Enter creates sticky, Ctrl+Z/Ctrl+Shift+Z undo/redo, tooltip visible, aria snapshot contains all tool button names | Yes. E2E failed on missing behaviors during dev history; now passes.                                                               |
| Undo feedback for noop/partial; stale epoch message                                                                                             | `chrome.test.tsx`: noop/partial/applied feedback assertions                                                                                                     | Yes. Feedback cleared on applied; partial/noop text asserted.                                                                      |
| Remappable shortcuts and active shortcut shown                                                                                                  | `chrome.test.tsx`: Alt+J remap, aria-keyshortcuts and tooltip text; e2e tooltip "Sticky note · N"                                                               | Yes. M5 killed.                                                                                                                    |

## Mutants

Targeted mutants run in temp copy `/tmp/task23-react-verify` (outside repo, symlinked node_modules), command `npx vitest run packages/react/src/chrome.test.tsx`.

| Mutant | Change                                                        | Result                                                                 |
| ------ | ------------------------------------------------------------- | ---------------------------------------------------------------------- |
| M1     | Durable local save label "Saved locally" -> "Saved"           | **Killed** — 2 failed (status/quota expectations)                      |
| M2     | `isTextInput` always returned false                           | **Killed** — 1 failed (shortcuts fired in text field/composition path) |
| M3     | Removed keydown guard for composing/text input/repeat/process | **Killed** — 1 failed                                                  |
| M4     | Prevented problem state updates in `BoardRoot`                | **Killed** — 1 failed (quota feedback/save label)                      |
| M5     | Removed `aria-keyshortcuts` from tool buttons                 | **Killed** — 1 failed                                                  |

## Defects

No defects found in TASK-23 scope.

## Rule violations

- Inspected TASK-23 files: React/DOM in `packages/react` is appropriate; no window-level shortcut listeners; handlers attached to provider root. No Konva/Yjs/Node APIs in non-test code. No module-level mutable state. Theme tokens used via `chrome-styles.ts`/theme imports. I changed nothing.
- Probes/mutants ran in `/tmp`; no symlinks created in repo.

## [draft] / assumptions checked

- `BOARD_SHORTCUT_IDS` includes tool IDs for select/pan/text/connector and command IDs for sticky/escape/undo/redo — matches report and shortcut-remap behavior.
- Shortcut parsing: portable Ctrl/Cmd/mod, empty override disables, invalid modifier syntax falls back to default, first rail-order match wins — consistent with implementation/tests.
- Shapes chooser opened by click/context/arrow key; Fit carried over; "Untitled board" fallback — consistent with code/e2e.
- Pan view-only; Escape exits group then select; Connector two clicks/fixed world points — consistent with e2e and action code.
- History feedback for noop/partial/skipped fields, stale epoch restore message — consistent with tests.
- Contract gaps noted by Codex remain (quota not in SessionStatus union, no distinct syncing state, history lacks actor/original command description, connector port-hit data unavailable, no board rename/comment gesture) — not defects in TASK-23 scope.

## Not checked

- Physical devices, native IMEs/on-screen keyboards, screen reader announcements (beyond accessibility tree/names/aria attributes).
- Live shared-adapter transitions beyond fake session status changes.
- Full repo `npm run check`; only scoped react/demo checks and demo e2e run.
