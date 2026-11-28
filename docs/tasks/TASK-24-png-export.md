# TASK-24: PNG export (browser)

Write directories: `packages/export/src/` (new `png.ts` and tests) and `apps/demo/` (an Export
button: PNG and SVG of the board, plus `.blanco` download and import via `native.ts`).

Read: `docs/specs/architecture.md` "Native file" (export, fallback); `docs/specs/acceptance.md` D-02;
`docs/design/screens.md` `board.export` and `board.import`; `packages/export/src/svg.ts` and
`native.ts`.

- `exportPng({ svg, width, height, scale })` renders the SVG export to a canvas in the browser and
  returns a PNG `Blob`. DOM is allowed only in `png.ts`; keep `svg.ts` and `native.ts` pure. The
  image is the document, without cursors, handles or overlays (arch p6). Default scale 2 `[draft]`;
  refuse sizes above 16384 px on a side with `TOO_LARGE`.
- Assets: `core.image` nodes are embedded as data URLs from the asset port when available; when not,
  the export lists them and follows the user's fallback choice (arch p6).
- Demo: Export menu (PNG, SVG, `.blanco`) and Import `.blanco`, which opens the imported file as a
  **new** local board (arch p5 "Reimport creates a new … identity"); errors shown with the problem
  message.

Tests: Playwright: export PNG of a board with two stickies, decode it in the page, check the size
and that a sticky-coloured pixel exists where a sticky is; export `.blanco`, import it, and compare
`canonicalJson` of the two boards (D-02, A-01); import a corrupt file shows an error and leaves the
current board untouched.
