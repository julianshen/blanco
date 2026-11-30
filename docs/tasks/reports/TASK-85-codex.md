# TASK-85 section navigation and presentation

The desktop **Sections** button and phone **More → Object list** open the same grouped list. Its
section groups follow board position, ordered top to bottom, then left to right, then by ID. A node
belongs to its nearest section ancestor. A connector belongs to a section when both endpoints
resolve to that section. Objects outside a section have their own group. The rows announce name,
type, world position and the available action. Up and Down move between rows. Enter either
focuses an object or frames its section.

**Present** frames each section in list order. Previous and Next are available as buttons and on the
Left and Right arrow keys. If the current section disappears, playback advances to the next
surviving section or returns to the previous one when it reaches the end. The cursor is stored on
the editor view. Exit restores the earlier camera and live selection, and the demo restores its
earlier diagram where applicable. Stepping submits no scene transactions and records no camera
waypoints. View-only users can navigate and present.

The desktop Search popover now starts below the header and the board file controls. It moves
when the Export menu expands. Sections and Insert image sit beside each other on the desktop
canvas. The existing stage keyboard sequence is unchanged.

## Strings

| Surface         | Strings                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------- |
| Section list    | Sections, Objects, Object list, Present, Close, Close sections, Back to sections             |
| Groups and rows | Outside sections, Untitled section, No objects on this board., Section: {name}, X {x}, Y {y} |
| Row actions     | Jump to section, Focus object, Position unavailable                                          |
| Presentation    | Present sections, Presentation controls, Section {n} of {m}, Previous, Next, Exit            |

## Runtime evidence

The demo tests opened the Kanban example and created three portable sections and a child sticky
using the existing demo test interface. They checked world-space framing, the exact earlier camera,
selection and scene, focus and announcements, and axe WCAG 2.1 AA rules in desktop and phone
layouts. The phone run also checked a 44 × 44 CSS px Next target and restored the earlier object
sheet. The Search test checked header clearance before and after opening the Export menu.

Playwright captured these screenshots. Physical devices are not verified.

- [Desktop section list](/private/tmp/blanco-task85-evidence/desktop-sections.png)
- [Desktop presentation](/private/tmp/blanco-task85-evidence/desktop-present.png)
- [Phone section list](/private/tmp/blanco-task85-evidence/phone-sections.png)
- [Phone presentation](/private/tmp/blanco-task85-evidence/phone-present.png)
- [Desktop Search below Export and Import](/private/tmp/blanco-task85-evidence/desktop-search.png)

## Commands and outputs

```text
$ npm run test -- packages/editor/src/sections.test.ts
Before implementation: test import failed because the section projection did not exist.

$ npm run e2e -w apps/demo -- sections.test.ts --output /tmp/blanco-task85-red
Before implementation: 3 failed. Section navigation controls were absent.
Desktop Search started at y=72, above the bottom of the file tools at y=93.

$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  106 passed (106)
Tests       1274 passed (1274)
Duration    66.28s
exit 0

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task85-demo-layout
183 passed (2.4m)
exit 0

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task85-shared-layout
27 passed (2.1m)
exit 0

$ npx playwright test -c e2e/task85-smoke.config.mjs --output /tmp/blanco-task85-shared-smoke
1 passed (11.7s)
exit 0
```

The checkpoint message came from an expected recovery-test diagnostic. The disposable shared test
used a real reference server and a viewer account. The viewer jumped to a section, moved focus to
the canvas, presented the list, then skipped the active section when the owner deleted it. The
viewer sent no submit frames and the authoritative head stayed at 2 after the seed and owner
deletion.

The desktop screenshot also exposed Sections overlapping Insert image on the canvas. The added
regression test failed with Insert image starting at x=12 while Sections ended at x=98. The
navigation row then passed that test and the existing image insertion, export and import tests.

```text
$ npm run e2e -w apps/demo -- sections.test.ts assets.test.ts --output /tmp/blanco-task85-focused-final
5 passed (4.6s)
```

## Mutation evidence

All 31 mutations produced the targeted failure with exit 1. Each changed one behavior at a time in
a disposable copy. Targeted unit runs used
`npm run test -- packages/editor/src/sections.test.ts -t <case>`. Targeted browser runs used
`npm run e2e -w apps/demo -- sections.test.ts -g <case>` on a separate port.

| Mutation                                               | Assertion that failed                                          |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| Reverse section position order                         | The projected top-to-bottom list changed.                      |
| Reverse the ID tie-break                               | Co-located sections came out in the wrong order.               |
| Use the immediate parent for membership                | The nested object appeared outside its section.                |
| Drop the outside group                                 | The unsectioned object disappeared.                            |
| Use the first endpoint's section for a crossing link   | The crossing link appeared inside a section.                   |
| Omit the position from the announcement                | The focused row lost its X and Y summary.                      |
| Omit the action from the announcement                  | The row did not announce Focus object.                         |
| Use an object ID as its accessible name                | The sticky note row could no longer be found by name and type. |
| Keep keyboard focus on the current row                 | Down did not focus the next row.                               |
| Remove Enter activation                                | The object was never framed.                                   |
| Centre a section without fitting it                    | The section did not fill the expected part of the viewport.    |
| Frame without selecting                                | The earlier card stayed selected instead of the sticky note.   |
| Let Sections float independently of the navigation row | Its bounds intersected Insert image.                           |
| Start at the second section                            | The first section was skipped.                                 |
| Expose an active cursor to another view                | A second editor on the same session reported a cursor.         |
| Keep a deleted active ID                               | The cursor failed to advance to the surviving section.         |
| Select the first section after any reorder             | The cursor lost its still-present active section.              |
| Keep the cursor after the final deletion               | Playback did not exit to the earlier view.                     |
| Keep the last camera on Exit                           | The pre-presentation camera was lost.                          |
| Clear the selection on Exit                            | The pre-presentation selection was lost.                       |
| Submit a scene transaction on playback                 | The session recorded a submit.                                 |
| Store a previous-camera waypoint on start              | Previous view history became available.                        |
| Require write access for playback                      | The viewer could not start presenting.                         |
| Swap the playback arrow directions                     | Right did not move to Review.                                  |
| Wire phone Next to Previous                            | The Review section was not framed.                             |
| Wire phone Previous to Next                            | The Planning section was not framed again.                     |
| Shrink phone buttons                                   | Next failed the 44 px height minimum.                          |
| Omit the total from the playback status                | The status omitted the total section count.                    |
| Put a heading into the listbox options                 | Axe flagged the invalid child.                                 |
| Return to the fixed Search inset                       | The popover overlapped Export and Import.                      |
| Stop observing changes to the file controls            | Expanding Export put the controls behind Search.               |

The disposable copy was deleted. The screenshots were retained at the paths above.
