# TASK-122 polish pass 2 and canvas text wrapping

R-28 (G-09, G-10; Q-03). This pass keeps the names and behaviour from TASK-116, TASK-119 and
TASK-120 except where the task lists a change. It also makes canvas and SVG text wrap at word
boundaries.

## Work

- **Text wrapping.** Added a deterministic greedy wrapper with a conservative glyph-width model.
  Words stay whole while they fit, a word wider than the line breaks without a hyphen, and CJK
  characters wrap per character. The same model is used in `packages/konva` and
  `packages/export`.
  - `packages/konva/src/text-wrap.ts`: new `textWidth` and `wrapText`.
  - `packages/konva/src/painters.ts`: `text` now pre-wraps its value and accepts a `wrap` flag;
    the unknown-shape placeholder call in `coreNodePaint` passes `false` so the type name keeps
    its previous exact rendering.
  - `packages/export/src/text-wrap.ts`: the same `textWidth` and `wrapText` model for SVG.
  - `packages/export/src/svg.ts`: new `decodeXmlText` and `wrapSvgText`; `exportSvg` wraps each
    node's shape content before embedding it. Sticky content is left unchanged because TASK-121's
    `stickyLayout` already emits wrapped `<tspan>` lines and the creator footer must not be
    rewritten.
- **Board outline.** Present is a secondary `Button`. Close is a ghost icon button with a Lucide
  `X` and the accessible name “Close”. Rows show the name and type; the visible raw “X …, Y …”
  position is gone while the accessible description still carries it.
- **Outline no longer hides the canvas.** Opening the outline keeps the current selection, or the
  board content when nothing is selected, clear of the panel by shifting the camera through
  `core.view.set`. That is a view command, so it writes no history. Closing restores the camera
  from before the outline opened.
- **Phone More tools.** “Insert image” now sits in the same icon-led tool row as the other phone
  entries.
- **Kanban.** The board surface has top spacing that clears the floating groups. The Move to
  trigger uses the secondary treatment. The checklist is a styled `group` labelled by its visible
  “Checklist” text instead of a browser fieldset frame.

## Tests

- `packages/konva/src/polish2-text-wrap.test.ts`: a two-word sticky and a two-word core shape wrap
  between words; a long word still breaks; Chinese wraps per character.
- `packages/export/src/polish2-svg-wrap.test.ts`: SVG wraps two words at the boundary, still breaks
  a long word, and wraps Chinese per character.
- `packages/react/src/polish2-outline.test.tsx`: rows show name and type without visible
  coordinates; Close is an icon button named “Close”; opening the outline moves the selected
  object out from behind the panel and closing restores the camera.

Two mutation checks were run and reverted:

| Mutation                                      | Failing checks                                                  |
| --------------------------------------------- | --------------------------------------------------------------- |
| Break a word mid-line even when it fits alone | `polish2-text-wrap` core-shape case and `polish2-svg-wrap` case |
| Leave the selection under the outline panel   | `polish2-outline` “opening the outline moves the selection …”   |

Existing assertions changed only for the renamed Close button:

- `apps/demo/e2e/sections.test.ts`
- `apps/demo/e2e/header-rebuild.test.ts`
- `apps/demo/e2e/layout-guide.test.ts`
- `apps/demo/e2e/phone-layout-guide.test.ts`
- `apps/demo/e2e/outline-board.test.ts`

Each now asks for the button named exactly “Close” instead of “Close board outline” or “Close
sections”. The TASK-121 sticky-height change in `sections.test.ts` is not part of this task.

## Verification

`VITEST_MAX_WORKERS=3 npm run check` passed on the TASK-121 merge tree: formatting, ESLint with zero
warnings, all workspace type checks, and 143 test files / 1,446 tests. The extra polish2 assertion
added afterwards was run separately and passed. Later, parallel work outside this task appeared in the
shared checkout; its unfinished files now fail repo-wide lint, typecheck and tests, and are outside
this task. Our touched files
pass Prettier and ESLint.

Browser suites ran in the disposable copy at
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/blanco-task122` on ports 4373 and 4374:

- `e2e`: 242 passed
- `e2e:shared`: 31 passed
- `e2e:offline`: 4 passed

Screenshots in `/tmp/blanco-task122-evidence/`:

- `outline-1440.png` — outline at 1440, with secondary Present, Close icon and type-only rows
- `kanban-1100.png` — Kanban surface clearing the floating board pill
- `phone-more-390.png` — phone More tools with the Insert image icon
- `sticky-wrap-1100.png` — a 100-unit sticky wrapping “Alpha beta” between words

Physical-device touch, safe-area and IME behaviour was not verified; the browser runs above are
Chromium desktop and phone-viewport checks only.

## File list

New:

- `packages/konva/src/text-wrap.ts`
- `packages/konva/src/polish2-text-wrap.test.ts`
- `packages/export/src/text-wrap.ts`
- `packages/export/src/polish2-svg-wrap.test.ts`
- `packages/react/src/polish2-outline.test.tsx`
- `docs/tasks/reports/TASK-122-opencode.md`

Modified:

- `packages/konva/src/painters.ts`
- `packages/export/src/svg.ts`
- `packages/react/src/board-sections.tsx`
- `packages/react/src/section-list.tsx`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/phone-styles.ts`
- `plugins/kanban/src/inspector.tsx`
- `plugins/kanban/src/styles.ts`
- `apps/demo/e2e/sections.test.ts`
- `apps/demo/e2e/header-rebuild.test.ts`
- `apps/demo/e2e/layout-guide.test.ts`
- `apps/demo/e2e/phone-layout-guide.test.ts`
- `apps/demo/e2e/outline-board.test.ts`

No commit was made.
