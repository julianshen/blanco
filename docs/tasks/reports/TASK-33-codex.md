# TASK-33 Phone layout

## Files

- `packages/react/src/board-provider.tsx`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board.tsx`
- `packages/react/src/panels.tsx`
- `packages/react/src/phone-layout.ts`
- `packages/react/src/phone-interaction.ts`
- `packages/react/src/phone-geometry.ts`
- `packages/react/src/phone-touch.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/phone-sheet.tsx`
- `packages/react/src/phone-styles.ts`
- `packages/react/src/phone.test.tsx`
- `apps/demo/index.html`
- `apps/demo/src/index.tsx`
- `apps/demo/src/board-views.tsx`
- `apps/demo/src/phone.css`
- `apps/demo/e2e/phone.test.ts`
- `.claude/evidence/TASK-33/phone-sheet.png`
- `docs/tasks/reports/TASK-33-codex.md`

## Exports

- `Board.Toolbar` switches between the desktop rail and the phone bar below 600 CSS px. The
  phone bar supports Select/Pan, Sticky, Text, Insert and More. Host slots expose the demo's image
  picker and file actions in those menus. The shared header keeps the document title and save state.
- `Board.Phone` supplies the phone UI for hosts with their own desktop toolbar or object surface.
  The Kanban host opens the registered card inspector with `surface: "sheet"` and preserves its
  Move to action.
- `InspectorContent` shares registered plugin panels and fallback fields between the desktop
  inspector and the phone sheet. A sheet keeps its current field mounted while it collapses or its
  visual viewport changes.
- The provider-local phone tool uses the stage's touch hit targets. Select pans empty space,
  selects on tap and previews a selected-object drag until release. Pan accepts one finger.
  Two fingers move and zoom the camera and cancel the one-finger gesture. Multi-select toggles
  objects and offers the existing arrangement, duplicate and delete commands. The connector
  chooses source and target ports without a drag and lists ports when their touch targets overlap.

## Commands

| Command                                                | Result                                             |
| ------------------------------------------------------ | -------------------------------------------------- |
| `npx vitest run packages/react apps/demo`              | 9 files, 46 tests passed                           |
| `npm run typecheck -w @blanco/react`                   | Exit 0                                             |
| `npm run typecheck -w @blanco/demo`                    | Exit 0                                             |
| `npx eslint packages/react apps/demo --max-warnings 0` | Exit 0, no diagnostics                             |
| `npx prettier --check packages/react apps/demo`        | All matched files use Prettier code style          |
| `npm run build -w @blanco/demo`                        | Built the demo and generated `dist/sw.js`          |
| `npm run e2e -w @blanco/demo`                          | 26 passed in Chromium, including all 3 phone cases |
| `npm run e2e:offline -w @blanco/demo`                  | 3 passed in Chromium                               |
| `git diff --check -- packages/react apps/demo`         | Exit 0                                             |

The jsdom test first failed because Select did not toggle to Pan. It now checks switching modes,
opening the sheet, swipe collapse, Back and the selection bar. Playwright used 390 and 360 CSS px
with touch emulation and also checked the desktop rail at 768 and 1440 CSS px. It exercised
one- and two-finger camera motion, tap selection, release-to-move, multi-select, bound connector
endpoints, sheet text editing, 44-pixel targets and moving a Kanban card to another column.

The visual viewport test shortens the viewport while a field is focused. It checks the position
of the name, field and Done, plus the field identity, text and caret through keyboard dismissal.
An early run exposed a height transition that left the field below the scrollable body. The
final keyboard layout snaps to the measured viewport and scrolls the field into the sheet body.

The browser runs used an isolated copy to avoid the shared dev server. A concurrent Org test
initially failed in the inspector. It reproduced with the pre-TASK-33 React sources and passed
after the Org work was updated, as recorded in the final full run.

Screenshot: [Phone inspector sheet](../../../.claude/evidence/TASK-33/phone-sheet.png).

## Guesses

- **[draft] Phone host menus.** The canvas Insert menu exposes registered core shapes, Section,
  Connector and the host image action. The More menu exposes existing history, file, object
  and camera commands. The Kanban list uses its own card selection and Move to controls, with the
  shared sheet and More menu.
- **[draft] Sheet and connector behavior.** Tap opens the sheet at half height. The handle
  expands or collapses it by one level. Back retraces the visible sheet or menu level. A tap
  outside overlapping port targets uses the nearest valid port on the tapped object.

## Contract problems

None. The phone layout uses the existing editor, panel and text binding contracts.

## Not verified

**Real devices, physical touch behavior, on-screen keyboards, device safe areas and IME were
not verified.** Chromium touch emulation, mock visual viewport dimensions and the screenshot
are browser evidence only.
