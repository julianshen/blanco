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
when the Export menu expands. The existing stage keyboard sequence is unchanged.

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

$ npx playwright test -c e2e/task85-smoke.config.mjs --output /tmp/blanco-task85-shared-smoke
1 passed (2.7s)
```

The disposable shared test used a real reference server and a viewer account. The viewer jumped to
a section, presented the list, then skipped the active section when the owner deleted it. The
viewer sent no submit frames and the authoritative head stayed at 2 after the seed and owner
deletion.
