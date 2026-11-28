# TASK-23 Desktop header, toolbar and shortcuts

## Files

- `packages/react/src/board-chrome.tsx` renders the header and toolbar, dispatches provider-local shortcuts, and announces command outcomes.
- `packages/react/src/board-shortcuts.ts` normalizes shortcuts, matches modifiers, and gates native text input.
- `packages/react/src/chrome-actions.ts` maps tool actions to editor commands and adds Pan and Connector.
- `packages/react/src/chrome-styles.ts` styles the desktop chrome from theme tokens.
- `packages/react/src/chrome.test.tsx` exercises status changes, quota, availability, undo feedback, shortcut remapping, composition and provider disposal.
- `packages/react/src/board-provider.tsx` owns the shortcut root and registers the additional tools for each editor.
- `packages/react/src/board.tsx` exports the new Board components and routes the Text shortcut through the provider.
- `packages/react/src/index.ts` exports the shortcut remapping keys.
- `apps/demo/src/index.tsx` replaces the temporary toolbar with Board.Header and Board.Toolbar.
- `apps/demo/src/style.css` retains the canvas layout and hands off chrome styling to the React components.
- `apps/demo/index.html` names the opening save-state label.
- `apps/demo/src/status.ts` and `apps/demo/src/status.test.ts` were removed. Save-state rendering and coverage moved into the header and its tests.
- `apps/demo/e2e/stage.test.ts` verifies the migrated demo, keyboard history, accessible names, the read-only rail, and Pan and Connector.
- `.claude/evidence/TASK-23/header-toolbar.png` captures the desktop after keyboard redo with the Sticky note tooltip visible.
- `docs/tasks/reports/TASK-23-codex.md` records the work and verification.

## Exports

- `Board.Header` shows the live document title, mode, role indicator and save state. Durable local status displays “Saved locally”, a temporary session displays “This tab only”, and a held lease displays “Open in another tab”.
- `Board.Toolbar` exposes Select, Pan, Shapes, Sticky note, Text, Connector, Exit current mode, Undo, Redo and Fit. It refreshes command state through `subscribeAvailability`. Disabled actions remain keyboard-focusable so users can read the reason.
- `BOARD_SHORTCUT_IDS` exposes the keys used by `BoardProviderProps.shortcuts`. Select, Pan, Text and Connector use tool IDs to distinguish inputs to `core.tool.set`. Sticky note, Escape, Undo and Redo use their command IDs.
- `BoardProvider` accepts an optional `selectTool` override. The demo uses its existing drag tool, and the default remains `core.select`.

## Commands

The first three jsdom checks failed on the missing header and toolbar. The completed tests cover both the DOM affordances and the observable command or session outcome.

| Command                                                                                                                                                               | Result                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `npx vitest run packages/react apps/demo`                                                                                                                             | 4 files, 27 tests passed                                                         |
| `npm run typecheck -w @blanco/react`                                                                                                                                  | Exit 0                                                                           |
| `npm run typecheck -w @blanco/demo`                                                                                                                                   | Exit 0                                                                           |
| `npx eslint packages/react apps/demo --max-warnings 0`                                                                                                                | Exit 0, no diagnostics                                                           |
| `npx prettier --check packages/react apps/demo/src apps/demo/e2e apps/demo/index.html apps/demo/package.json apps/demo/playwright.config.mjs apps/demo/tsconfig.json` | All matched files use Prettier code style                                        |
| `npm run e2e -w @blanco/demo`                                                                                                                                         | 6 Chromium tests passed, including keyboard sticky creation, undo and redo       |
| `npm run build -w @blanco/demo`                                                                                                                                       | Built successfully. Vite reported a JS chunk above its 500 kB warning threshold. |
| `git diff --check`                                                                                                                                                    | Exit 0                                                                           |

The reported shortcut and tool lint errors were fixed with typed key conversion, explicit override handling, context method calls, and an explicit no-op for Connector motion. CSS serialization explicitly converts numeric tokens to strings.

## Guesses

- **[draft] Shortcut keys.** Overrides accept exact key and modifier combinations, portable Ctrl/Cmd or Mod, and an empty value to disable a binding. Invalid modifier syntax falls back to the default. If two actions match, the first in rail order wins. The Text overlay owns native editing keys.
- **[draft] Rail choices.** Shapes opens a rectangle, ellipse and diamond chooser by click, right click, or an arrow key. The rail uses the task's specified default shortcuts. Fit carries over from the demo. Empty document titles display “Untitled board”.
- **[draft] Tool gestures.** Pan updates only view state. Escape exits one group level and returns to Select, or returns to Select directly at the root. Connector supports a drag or two clicks between fixed world points.
- **[draft] History copy.** A partial or noop outcome reports what happened and lists the returned field and reason pairs. An undo rejected as stale epoch uses the restore message. Successful full undo or redo clears the previous history feedback.

## Contract problems

- The session status union carries no quota state. The header can show “Local storage full” when a toolbar write returns a quota problem. Quota failures originating in other surfaces require an observable session status or a common error channel.
- Shared status carries an online pending count and an offline pending count. The header can display “Synced”, “Pending sync · n changes” and “Offline”. A distinct “Syncing” transition needs adapter state for reconnect and send progress.
- History settlements carry skipped fields and reasons. The actor name and original command description required for personalized copy are unavailable.
- Renderer tool pointers provide object IDs and world coordinates. Bound connector gestures require port hit data. The current rail uses the supported fixed-world command path.
- The screen design describes in-place board rename and a commenter tool. The current command and tool contracts provide no board-rename command or comment gesture.

## Not verified

Verification covered desktop Chromium and the software accessibility tree. Physical devices, native IMEs, on-screen keyboards, screen reader announcements and live shared-adapter transitions remain unverified.
