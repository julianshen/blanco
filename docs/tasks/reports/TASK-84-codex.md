# TASK-84 implementation report

Local and shared boards now have Search in the header immediately after the board title. The
local demo places Your boards first, in the same visual and keyboard order. The phone More
entry opens the same search sheet. Press `/` on a board outside a text editor to open search.
Arrow keys move through results while focus stays in the input. Enter selects the highlighted
result, and Escape closes the search form.

Search matches normalized text fields, trusted shape names, containing section names and stable
IDs. It ignores opaque plugin payloads and unsupported versions, while retaining ID lookup for
those objects. Explicit sections take precedence over named containers such as Kanban columns.
Results identify the object, its type and its section. Choosing a result selects it and centers
its world position in the canvas. The demo temporarily reveals the canvas for diagram examples.
Back restores the original camera, surviving selection and diagram mode. Search never submits
a scene change.

The result list follows session scene updates. The search input stays mounted and focused
during typing and composition. A read-only viewer received an owner's actual remote title
edit in a real-server browser probe without losing focus. The same search navigated to that
result and returned to the diagram.

## Interface strings

| Surface         | Strings                                               |
| --------------- | ----------------------------------------------------- |
| Header and More | Search, Search board (/)                              |
| Search form     | Search board, Close, Close search, Search results     |
| Result status   | 1 result, {n} results, Nothing on this board matches. |
| Focused result  | Search result, Section: {name}, No section, Back      |

## Browser evidence

- Desktop (1100 × 760) `/private/tmp/blanco-task84-evidence/desktop-search.png`
- Phone (390 × 844) `/private/tmp/blanco-task84-evidence/phone-search.png`

Both search panels passed axe. The phone case checked the 44 × 44 px result and Back targets,
the sheet placement, camera center and the restored prior object. Physical devices and their
on-screen keyboards were not verified.

## Verification

```text
$ npm run test -- packages/editor/src/search.test.ts
Before implementation: import failed because the search module did not exist.

$ npm run test -- packages/react/src/search.test.tsx
Before implementation: 1 failed; the Search control was absent.

$ npm run e2e -w apps/demo -- search.test.ts
Before implementation: 2 failed; the desktop and phone Search entries were absent.

$ npm run test -- packages/editor/src/search.test.ts packages/react/src/search.test.tsx
5 passed

$ npm run test -- tools/types/public-types.test.js
23 passed

$ npm run e2e -w apps/demo -- --grep 'TASK-84 E-06|TASK-67: Table Move up|TASK69-05|uses its plugin UI' --output /tmp/blanco-task84-final-browser
6 passed (5.7s)

$ npm run e2e:shared -w apps/demo -- shared-search-smoke.test.ts --output /tmp/blanco-task84-shared-smoke
1 passed (3.5s); temporary real-server test in a disposable copy
```

```text
$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  105 passed (105)
Tests       1270 passed (1270)
Duration    38.56s
exit 0

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task84-shared
27 passed (1.6m)

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task84-demo-final
1 failed, 179 passed (1.9m)
The existing D-05/C-04 keyboard test expected Export to have focus on the second Tab.

$ npm run e2e -w apps/demo -- stage.test.ts -g 'keyboard toolbar creates' --output /tmp/blanco-task84-tab-confirm
1 passed (1.2s) after inserting the approved Search stop.

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task84-demo-green
180 passed (1.7m)
```

The checkpoint diagnostic came from the recovery tests. The Search browser test confirms that
Your boards is the first Tab stop and that Search appears immediately after the title. With the
coordinator's approval, the existing stage test adds Search to the expected sequence between Your
boards and Export. All existing keyboard, create, undo and redo assertions remain in place.

The initial demo run caught phone table tap targets covered by the taller header. Keeping Search
alongside the title and reducing vertical spacing on phone kept all search controls at 44 px
and made the existing table taps reachable again.

## Mutation evidence

All 25 one-at-a-time mutations produced a targeted failure with exit 1 in a disposable copy.
Unit runs selected an individual editor or React search test with `npm run test -- <file> -t <case>`.
Browser runs used `npm run e2e -w apps/demo -- search.test.ts -g <case>` on a separate port.

| Mutation                                 | Observed failure                                       |
| ---------------------------------------- | ------------------------------------------------------ |
| Skip the object's text fields            | The duration text query returned no match.             |
| Skip the trusted shape name              | The Launch note query returned no match.               |
| Omit the containing section              | The card result lacked Café planning.                  |
| Skip stable IDs in matching              | The REF-46 query returned no match.                    |
| Preserve case during matching            | The uppercase text query returned no match.            |
| Preserve combining marks during matching | The accent-free query returned no match.               |
| Index missing-plugin text                | The private payload appeared in a match.               |
| Read a known shape's unsupported version | The future object appeared in a match.                 |
| Skip horizontal centering                | The card center differed from the canvas center.       |
| Clear selection on choose                | TR-46 was absent from the selection.                   |
| Keep the changed camera on Back          | The original camera offsets were lost.                 |
| Keep the focused selection on Back       | The original TR-41 selection was lost.                 |
| Ignore changed scene snapshots           | The remote title never appeared in results.            |
| Re-key the input on scene updates        | The DOM input was replaced during composition.         |
| Share search state across board views    | Opening search in one view stole focus into the other. |
| Handle Enter during composition          | Enter displaced focus from the composing input.        |
| Move the phone sheet to the top          | The bottom sheet position assertion failed.            |
| Shrink phone targets                     | Back fell below the 44 px minimum.                     |
| Replace the empty-state text             | The specified message was absent.                      |
| Disable the polite count                 | The count's live-region assertion failed.              |
| Replace listbox semantics                | Search results had no accessible listbox.              |
| Insert an image without alternative text | axe reported `image-alt`.                              |
| Unbind the slash shortcut                | The Search board input never opened.                   |
| Put Search before the title              | The header order assertion failed.                     |
| Drop keyboard option highlighting        | ArrowDown left the option unselected.                  |

The screenshots were retained and the disposable copies were deleted.
