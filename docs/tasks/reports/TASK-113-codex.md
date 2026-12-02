# TASK-113 Guide workspace layout

The desktop and tablet workspace now floats the board identity and collaboration controls in
opposite corners. The creation dock sits at bottom centre. Undo and Redo sit at bottom left.
Zoom, current percentage and Fit sit at bottom right. The Board outline button opens the
existing Sections and object tree. Board actions retains the existing host entries, capability
checks and export policy.

The dock orders Select, Sticky note, Text, Shapes, Pen, Connector, Comment where available
and More. More contains Hand, permitted image and section commands, and host-supplied plugin
placement entries. Existing diagram views retain their diagram-specific tools. Insert image
keeps the existing file picker. Pen previews a stroke and creates one undoable object on
release. Escape discards an unfinished stroke. The separate Fit menu uses the existing editor
fit command within the canvas area clear of the header, dock and any visible inspector.
Tooltips show keyboard shortcuts and unavailable reasons. The visible dock tooltips use
the guide’s parenthesized shortcut style. Accessible descriptions retain their prior
wording and the existing unit assertions pass unchanged. The six tool states use the
theme palette and its focus ring. Phone keeps the preceding header, tool bar and sheets.

At tablet widths the People roster replaces the avatar stack. Opening a panel dismisses the
previous one, including Sections, Search and registered host panels. Switching away from a
panel preserves normal focus behavior for the incoming panel. Resizing from desktop to
tablet dismisses other panels when the latest one is open. Tablet controls use the 44 px
target. The dock rises one row on narrower tablets and split views when the navigation groups
need the bottom corners.

The inspector header has 16 px inline and 4 px block padding where the container lacks its own
inset. Desktop checkbox labels use sentence case. A first pass added 16 px block padding and
changed the starting caret in two existing shared typing journeys. The compact header passed
both unchanged journeys twice in a focused probe. The repeated **Card properties** heading
and **Move to** button are emitted by `plugins/kanban/src/inspector.tsx`. The **List view**
button is emitted by `plugins/kanban/src/board-surface.tsx`. Those plugin changes are outside
the task’s write scope.

## Public draft props

- `Board.Header` accepts `onDismiss` on a host menu entry and `dismissPrimaryPanel` for a
  primary action that opens a panel. The callbacks let a tablet close the previous surface
  before opening the next one.
- `Board.Toolbar` accepts `comment` and `insertEntries` from the host. The former drives the
  Comment creation action and the latter exposes applicable plugin actions in More.
- `Board.usePanel()` gives host actions outside the chrome, such as a comment pin, access to
  the same tablet panel switching.

## Browser evidence

| Surface                                                  | Evidence                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------- |
| Local desktop at 1100 px with Board actions open         | [Screenshot](/private/tmp/blanco-task113-evidence/layout-local-1100.png)  |
| Local desktop at 1440 px with a selection and inspector  | [Screenshot](/private/tmp/blanco-task113-evidence/layout-local-1440.png)  |
| Shared desktop at 1100 px with Board actions open        | [Screenshot](/private/tmp/blanco-task113-evidence/layout-shared-1100.png) |
| Shared desktop at 1440 px with a selection and inspector | [Screenshot](/private/tmp/blanco-task113-evidence/layout-shared-1440.png) |
| Shared tablet at 800 px with People open                 | [Screenshot](/private/tmp/blanco-task113-evidence/layout-tablet-800.png)  |

Physical devices were not verified.

## Verification

The final gate used an archive of `1c1c637` with only the TASK-113 paths and hunks overlaid.
It excluded the TASK-114 selection bar, including the adjacent `board.tsx` hunks. The
default suite used port 4365, the offline suite used 4364 and the shared runner assigned
its own ports. The generated performance fixture `board-39.blanco` was copied into the
disposable checkout for the default suite.

| Command                              | Result                                                           |
| ------------------------------------ | ---------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Passed format, lint, typecheck and 1,401 tests across 127 files. |
| `npm run e2e -w apps/demo`           | 209 passed.                                                      |
| `npm run e2e:shared -w apps/demo`    | 31 passed.                                                       |
| `npm run e2e:offline -w apps/demo`   | 4 passed.                                                        |

The phone collaboration benchmark selector now opens the existing Object list action from
the More sheet and waits for the **Sections** dialog. The performance workload was outside
this gate.

## Mutations

The layout suite failed against the base because the old rail exposed eight buttons where the
new dock expected seven on a blank local board. Each mutation ran in a disposable copy of the
candidate.

- Swapping Sticky note and Text failed the expected control sequence.
- Turning off tablet panel switching left one Sections dialog visible after Search opened. The
  assertion expected zero. Both final mutation runs exited 1 on port 4367.

## File list

- `.claude/feature-map.yaml`
- `apps/demo/e2e/assets.test.ts`
- `apps/demo/e2e/drag-alternatives.test.ts`
- `apps/demo/e2e/example-plugin-ui.test.ts`
- `apps/demo/e2e/files.test.ts`
- `apps/demo/e2e/header-rebuild.test.ts`
- `apps/demo/e2e/layout-guide.test.ts`
- `apps/demo/e2e/presence.test.ts`
- `apps/demo/e2e/search.test.ts`
- `apps/demo/e2e/sections.test.ts`
- `apps/demo/e2e/shared-activity.test.ts`
- `apps/demo/e2e/shared-comments.test.ts`
- `apps/demo/e2e/shared-server.test.ts`
- `apps/demo/e2e/shared-versions.test.ts`
- `apps/demo/e2e/split-views.test.ts`
- `apps/demo/e2e/stage.test.ts`
- `apps/demo/src/board-views.css`
- `apps/demo/src/example-view.tsx`
- `apps/demo/src/index.tsx`
- `apps/demo/src/shared-activity.tsx`
- `apps/demo/src/shared-board.css`
- `apps/demo/src/shared-board.tsx`
- `apps/demo/src/shared-comments.tsx`
- `apps/demo/src/shared-share.tsx`
- `apps/demo/src/style.css`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board.tsx`
- `packages/react/src/chrome-actions.ts`
- `packages/react/src/chrome-styles.ts`
- `packages/react/src/panels.tsx`
- `packages/react/src/ui/button.tsx`
- `packages/react/src/ui/menu.tsx`
- `packages/react/src/ui/styles.ts`
- `packages/react/src/ui/tooltip.tsx`
- `tools/perf/collaboration.perf.ts`
- `docs/tasks/reports/TASK-113-codex.md`

`packages/react/src/board.tsx` contains work from both tasks. TASK-113 adds the
`useBoardPanel` named import and the `usePanel` property in the `Board` type and object.
TASK-114 owns the `SelectionBar` import, the Canvas prop and the mount.
