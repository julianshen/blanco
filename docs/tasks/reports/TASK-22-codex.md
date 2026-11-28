# TASK-22 Board.Canvas and text editing

## Files

- `packages/react/src/board.tsx` mounts the stage, routes editing gestures, masks the edited canvas field, and positions the textarea.
- `packages/react/src/board-provider.tsx` registers the editing command and tool per editor instance.
- `packages/react/src/canvas-editing.ts` selects a text field and manages transient view focus.
- `packages/react/src/text-input.ts` implements the anchored textarea controller.
- `packages/react/src/canvas.test.tsx` tests stage cleanup, edit entry points, overlay identity and transforms, keyboard handling, composition ordering, remote edits and read-only behavior.
- `packages/react/src/index.ts` exports `Board`.
- `apps/demo/index.html` hosts the React root.
- `apps/demo/src/index.tsx` replaces `apps/demo/src/index.ts` and composes `BoardProvider`, `Board.Canvas`, and the existing toolbar.
- `apps/demo/src/drag-tool.ts` supplies pointer observations to the browser tests.
- `apps/demo/src/style.css` sets the canvas background and layers the toolbar above it.
- `apps/demo/package.json` declares the React runtime, React DOM, and React DOM types.
- `apps/demo/e2e/stage.test.ts` adds the CJK persistence case and adapts the existing stage probes to the React mount.
- `docs/tasks/reports/TASK-22-codex.md` records implementation and verification.

## Exports

- `Board.Canvas` owns a Konva stage per mounted provider view and disposes it with the component. A focused textarea uses a stable node-and-text-key identity, follows the composed world transform and camera, and masks only the corresponding field in the renderer's scene and preview.
- Internal `createCanvasEditing`, `editableNode`, `EDIT_TEXT_ID`, and `TEXT_TOOL_ID` route double-click, Enter on a selection, and Text tool hits through the editor. Opening checks write access and ancestor locks. Closing releases transient focus even if the active tool changed.
- Internal `bindTextInput` holds the native composition draft and selection, submits the confirmed candidate once through `TextBinding.replace`, and uses anchors to update ordinary typing and caret positions when the binding changes. It reports anchor conflicts and submission failures through the provider callback.

## Commands

The first jsdom run failed on the missing Canvas. Targeted follow-up reproductions failed on late composition input, interim candidate data, repeated-character insert placement, and closing after a Text-tool switch. Each passes with the current implementation.

| Command                                                                                                                                                               | Result                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `npx vitest run packages/react apps/demo`                                                                                                                             | 4 files, 23 tests passed                                                                   |
| `npm run typecheck -w @blanco/react`                                                                                                                                  | Exit 0, no diagnostics                                                                     |
| `npm run typecheck -w @blanco/demo`                                                                                                                                   | Exit 0, no diagnostics                                                                     |
| `npx eslint packages/react apps/demo --max-warnings 0`                                                                                                                | Exit 0, no diagnostics                                                                     |
| `npx prettier --check packages/react apps/demo/src apps/demo/e2e apps/demo/index.html apps/demo/package.json apps/demo/playwright.config.mjs apps/demo/tsconfig.json` | All matched files use Prettier code style                                                  |
| `npm run e2e -w @blanco/demo`                                                                                                                                         | 4 Chromium tests passed, including one durable CJK edit and reload                         |
| `npm run build -w @blanco/demo`                                                                                                                                       | Built successfully. Vite reported a 530.43 kB JS chunk above its 500 kB warning threshold. |
| `git diff --check`                                                                                                                                                    | Exit 0                                                                                     |

The existing stage screenshot is generated under `apps/demo/test-results/stage-demo.png`.

## Guesses

- **[draft] Entry points and field selection.** `T` selects the Text tool, which opens the top hit target on release. Enter opens the sole selected object. Core text and section objects use body and title, respectively. Other nodes use the painter's label, body, title precedence, then the first valid stored text key. Shape-level metadata would settle field choice and per-field layout for custom shapes.
- **[draft] Text overlay layout.** The textarea fills the node's box, with the section header height for section titles. The stage receives a snapshot and preview with only the edited text blanked. A renderer-level field suppression and bounds API would let custom painters supply exact overlay geometry.
- **[draft] Commit policy.** Plain input uses a 500 ms timer, blur, or the end-edit shortcut. Enter stays native. Escape and Ctrl/Cmd+Enter flush plain input and return focus to the canvas. A composition with empty confirmation data is treated as canceled. A blur during composition waits for composition end.
- **[draft] Concurrent edits.** During composition the DOM value and candidate selection stay under browser control. Confirmation resolves the saved range against the current binding. If its anchors no longer resolve, the input refreshes from the binding and reports a conflict.

## Contract problems

- The stage API has no edited-field suppression hook. The rendering snapshot adapter supplies that behavior.
- Shape definitions expose no primary text key or field bounds. The Canvas uses the field choice and layout described above.
- Text bindings expose only whole-binding release. Temporary selection and edit anchors are released when the field editor closes. The contract offers no way to release individual obsolete anchors during a long editing session.
- The root lockfile is outside the task write scope. The demo manifest declares its dependencies, and the scoped checks used a local install. The root lockfile still needs to record those dependencies for reproducible clean installs. An isolated offline `npm ci --dry-run` stopped with `ENOTCACHED` for `@types/react-dom`.

## Not verified

Real IME candidate windows and on-screen keyboards were not verified. They require physical devices. jsdom covers composition events and remote updates against simulated anchors. Chromium uses `page.keyboard.insertText` and verifies IndexedDB persistence through reload. Cross-browser native IME event ordering and live shared-adapter merge behavior were not exercised.
