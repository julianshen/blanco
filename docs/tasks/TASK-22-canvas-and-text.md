# TASK-22: `Board.Canvas` and IME-safe text editing in `packages/react`

Write directories: `packages/react/src/` (not `contracts.ts`) and `apps/demo/` (switch the page to
React: `BoardProvider` + `Board.Canvas` + the existing minimal toolbar as React buttons).
`react-dom` may become a dependency of `apps/demo`.

Read: `CLAUDE.md` hard rules 3, 6, 7; `docs/specs/architecture.md` "Rendering and input" (IME
bullet), "SDK contract" (text bindings); `docs/specs/product.md` E-05 and Q-04/Q-05 if present;
`docs/specs/sync-and-server.md` "Text undo and redo"; `packages/session/src/contracts.ts`
(`TextBinding`, anchors); `packages/konva/src/stage.ts`; `packages/react/src/board-provider.tsx`.

## `Board.Canvas`

Mounts `createStage` on a div for the provider's editor; disposes it on unmount; one stage per
mount (Strict Mode safe, as the provider is).

## Text editing (E-05)

- Double-click a node with a text field (or the Text tool, or Enter on a selection) opens a DOM
  `textarea` overlay positioned and scaled over the field using the camera and the node's world
  transform; it sets `view.focus` to the text address.
- The overlay's React key is the object id plus the field key (hard rule 7: a remote move or any
  re-render must not remount it). It follows the node if the node moves while editing.
- `compositionstart` starts a draft; nothing is submitted until `compositionend`. Then one
  `TextBinding.replace` covering the composed range (arch p7 "compositionend produces one text
  operation"). Plain typing outside composition is batched and submitted on a short idle or on
  blur `[draft: 500 ms]`, using anchors so concurrent changes do not shift the caret.
- During composition, Enter and Esc belong to the input method (E-05). Outside it, Esc ends
  editing and Enter inserts a line break (Ctrl/Cmd+Enter ends editing) `[draft]`.
- A remote change to the field while editing updates the text around the caret via anchors
  without remounting and without moving the caret or the IME candidate selection.
- Konva does not draw the text of the field being edited (no double text).

## Tests

- jsdom: the overlay keeps the same DOM node (identity) across a session change that moves the
  node and across unrelated re-renders.
- jsdom: composition events produce exactly one `replace` after `compositionend` and none before;
  Enter during composition does not end editing.
- Playwright (`apps/demo/e2e/`): double-click a sticky, type text, click away; it is saved and
  survives reload. Use `page.keyboard.insertText` for a CJK string ("卡片顯示步行時間").
- State plainly in the report that real IME candidate windows and on-screen keyboards are **not
  verified** (they need physical devices; `CLAUDE.md`).
