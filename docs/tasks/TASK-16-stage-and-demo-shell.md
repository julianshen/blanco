# TASK-16: Konva stage binding and the first runnable demo page

Write directories: `packages/konva/src/` (new `stage.ts`, `painters.ts` and tests) and `apps/demo/`
(Vite app scaffold). Coordinator decisions: Vite for the demo (OD-06), Playwright for browser
tests (OD-11). Add `konva` to `packages/konva` dependencies; `vite` and `@playwright/test` to
`apps/demo` devDependencies; a `dev` and an `e2e` script in `apps/demo/package.json`. Run
`npm install` once and `npx playwright install chromium` if needed. Never touch the root
`package.json`.

Read: `docs/specs/architecture.md` "Rendering and input" and "Local storage"; `docs/specs/product.md`
"Single-user demo"; `docs/design/design-system.md` for sticky and canvas colours (read them from
`@blanco/theme`); `packages/konva/src/` (render plan, scene index, hit test); the editor and
local adapter APIs.

## 1. `createStage(container, editor, options)` in `packages/konva`

- A viewport-sized Konva `Stage` with a shape layer and an interaction overlay layer (arch p7).
  Konva's own event handling is off (`listening: false`); input goes through this package's hit
  testing.
- Pointer events on the container: convert with `clientToWorld` using the container's bounding
  rect, compute `targets` with `hitTest` (tolerance from `size.hitTolerance.mouse` or `.touch`),
  and call `editor.pointer`. Coalesce `move` to one per animation frame (arch p7). `pointercancel`
  and `lostpointercapture` send `cancel`.
- Wheel: ctrl or meta wheel zooms at the cursor (`core.view.zoom`), plain wheel pans
  (`core.view.pan`). `ResizeObserver` reports the viewport with `editor.setViewport`.
- Draws `renderPlan` items with painters for the core types (`painters.ts`): colours and stroke
  widths from `@blanco/theme`; unknown types as a dashed placeholder with the type name. The
  overlay draws the preview, the selection outline and the marquee. Redraw on session change,
  view change and preview change, at most once per frame.
- `dispose()` removes listeners, observers and the stage. Twice is safe. No module state.

## 2. `apps/demo` shell

A Vite page that opens a board with the local adapter on IndexedDB, creates an editor with the
core shapes (via the built-in registration) and `crypto.randomUUID`, and mounts `createStage` in a
full-window container. A temporary minimal toolbar (plain buttons, no design work yet) runs
`core.node.create` for a sticky and a rectangle, and `core.view.fit`. The header text shows the
session status: "Saved" only when durable, "Saving…" while pending, "This tab only" when
`tabOnly` (hard rule 8). No React yet.

## 3. Playwright tests (`apps/demo/e2e/`)

- The page loads, the canvas fills the window, no console errors.
- Create a sticky; drag it; exactly one transaction is submitted for the drag (count through a
  test hook exposed on `window` only in the e2e build, or by journal length), and the sticky is at
  the new position after reload (D-03).
- Ctrl+wheel zooms keeping the world point under the cursor fixed (E-01).
- "Saved" appears only after the write is durable: delay IndexedDB in the page and check "Saving…"
  first.
- Record a screenshot of the page with two stickies and a rectangle into
  `.claude/evidence/TASK-16/` for the report.

Done-check: the scoped unit checks for `packages/konva` and `apps/demo`, plus
`npm run e2e -w @blanco/demo`.
