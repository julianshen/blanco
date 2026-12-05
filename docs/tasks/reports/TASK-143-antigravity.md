# TASK-143: focus and transient UI (K1, K3, K8, K10)

## Baseline reproduction (`4ff7eae`)

Added real pointer and keyboard regression tests in `apps/demo/e2e/focus-transient-task143.test.ts`
and ran them on `4ff7eae` in `/tmp/blanco-t143` (ports `4530`/`4531`):

- **K1:** Clicking `Zoom out` left focus on the `Zoom out` button instead of `[data-blanco-stage]`.
- **K3:** Selected locked sticky showed no `[data-blanco-lock-indicator]` or lock badge.
- **K8:** Pressing `ControlOrMeta+z` after `Connect to…` left the `"… — Undo"` toast open.
- **K10:** Pressing `Escape` while `[aria-label="Board files"]` was open did not close it.

## Fixes

1. **K1 (`packages/react/src/board-chrome.tsx`, `apps/demo/e2e/layout-guide.test.ts`):**
   - Returned focus to `[data-blanco-stage]` after desktop toolbar clicks (`run` when
     `source === "toolbar" && action !== "sticky"`, `Zoom in`, `Zoom out`) and after choosing items
     from toolbar menus (`Shapes`, `More tools`, `Fit`) via `onCloseAutoFocus`, while keeping
     `Escape` on a menu returning focus to its trigger.
   - Tracked `spaceHeld` on `window` `keydown` (`!isTextInput`) and switched to `core.pan` in
     `onPointerDownCapture` whenever `Space` is held during a canvas pointer-down, so `Space+drag`
     always pans and never moves an object regardless of which element held focus.
   - Updated `apps/demo/e2e/layout-guide.test.ts:160,176` (`Fit board` / `Fit selection`) to assert
     canvas focus instead of trigger focus.
2. **K3 (`packages/editor/src/object-commands.ts`, `packages/react/src/board-chrome.tsx`, `packages/react/src/selection-bar.tsx`, `packages/konva/src/stage.ts`):**
   - Updated `requireUnlocked` in `packages/editor/src/object-commands.ts` to format locked node
     labels with `shape.accessibleName(node)` (falling back to `node.id` if uninstalled), and
     updated `object-commands.test.ts:216`, `phone.test.tsx:375`, and `org-ui.test.tsx:454`.
   - Routed `Delete` / `Backspace` lock errors in `board-chrome.tsx` through `Notifications`
     (`onNotifyReady` bridge) with a `valid: () => false` subscription on `editor.subscribeView` /
     `editor.session.subscribe`, so the notice times out after 5 s and clears on the next action.
   - Added a lock indicator on selected locked nodes in `packages/react/src/selection-bar.tsx`
     (Lucide `Lock` icon + `color["text.secondary"]`) and on the Konva selection overlay in
     `packages/konva/src/stage.ts` (top-right badge using `surface.panel`, `border.strong`, and
     `text.secondary`).
3. **K8 (`packages/react/src/notify.tsx`):**
   - Extended `Notice` with optional `valid` and `subscribe` callbacks; `notifyAfterCommand`
     subscribes to `editor.session.history` so any `Undo` toast dismisses immediately when
     `history.undoTarget() !== txnId`, and clicking the toast's `Undo` button always dismisses it
     without undoing a different transaction.
4. **K10 (`apps/demo/src/board-files.tsx`, `apps/demo/src/index.tsx`):**
   - Added a capture-phase `window` `Escape` listener in `BoardFiles` that calls `close()`.
   - Captured the opening element (`fileOpener` / `exportTrigger`) in `apps/demo/src/index.tsx` and
     restored focus to it when `BoardFiles` closes.

## Mutation testing

All 5 targeted mutations were killed by `apps/demo/e2e/focus-transient-task143.test.ts`:

- **K1 (zoom):** Removing `focusStage()` after `Zoom out` → killed by `K1:` test.
- **K1 (plain toolbar `run()`):** Disabling `else if (!phoneLayout && source === "toolbar")` in
  `board-chrome.tsx` `run()` → killed by `K1:` test (`Text` / `Select` clicks).
- **K3:** Returning `node.id` in `nodeLabel` (`object-commands.ts`) → killed by `K3:` test.
- **K8:** Disabling `notice.subscribe` in `Notifications` → killed by `K8:` test.
- **K10:** Skipping `close()` on `Escape` in `BoardFiles` → killed by `K10:` test.

## Verification (on Linux `friday` in `~/prj/blanco-t143`, ports `4530`/`4531`, no `--retries`)

Browser runs and the full gate were executed on Linux (`friday`) because macOS Chromium could not launch (`MachPortRendezvousServer` error 141).

| Check                                                                        | Result                                                                              |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `npx playwright test ... focus-transient-task143.test.ts` on `4ff7eae` (red) | `4 failed` (`K1`, `K3`, `K8`, `K10`)                                                |
| `npx playwright test ... focus-transient-task143.test.ts` with patch (green) | `4 passed (10.7s)`                                                                  |
| Mutation (`board-chrome.tsx` `run()` `source === "toolbar"` disabled)        | `1 failed, 3 passed (39.6s)` (`K1` failed on `Text` click canvas focus)             |
| `VITEST_MAX_WORKERS=3 npm run check`                                         | Passed (`format:check`, `lint` 0 warnings, `typecheck`, `156` files / `1521` tests) |
| `npm run e2e -w apps/demo`                                                   | `329 passed (14.9m)`                                                                |
| `npm run e2e:shared -w apps/demo`                                            | `31 passed (7.0m)`                                                                  |
| `npm run e2e:offline -w apps/demo`                                           | `4 passed (12.7s)`                                                                  |

Logs copied to `/tmp/blanco-task143-evidence/t143-*.log`.
Patch against `4ff7eae`: `/tmp/blanco-task143-evidence/task143.patch`.
