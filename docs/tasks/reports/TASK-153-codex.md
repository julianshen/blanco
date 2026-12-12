# TASK-153 — round 3 follow-ups

The product base was `79bc488`. The brief and accepted owner decisions were committed in `c60a3ea`. Tests ran in Chromium on Linux on 2026-12-12. Phone checks used a 390 × 844 touch viewport. Physical-device behaviour is not verified.

| Item | Commit    | Change and verification                                                                                                                                                                                                                                                                                                                         |
| ---- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `991c344` | The phone button reads **Pen style** visually and by accessible name. The browser test opens it and checks the width and colour controls, with presets still in the row.                                                                                                                                                                        |
| 2    | `0ad14e4` | The v1 freehand allowlist contains points, width, stroke and highlighter. Rules reject an unknown key. The stored-node schema accepts a known-key marker and rejects an unknown key, in the same commit.                                                                                                                                        |
| 3    | `1005277` | Link targets start outside the projected top-right corner of the object's axis-aligned bounds, including rotated ancestors. At 25% zoom a linked sticky and small rectangle each keep a 24 px desktop or 44 px phone target with a 16 px glyph. Clicking either object still selects it. The selection action remains available.                |
| 4    | `adbd4f7` | A local or shared board reads the personal wheel mode when its preference store opens. In the absence of a global value, the first valid stored board choice becomes the global choice. Already-mounted editors retain their own options. Unit coverage exercises migration and independent editors. Chromium covers a second board and reload. |
| 5    | `14b9cae` | Palette rows use stable IDs. Host insert and phone tool contributions share an ID when they represent the same action. A desktop host can offer just a phone tool. Browser cases cover the Fab board and an SDK host without insert entries. Palette placement tokens cite X-02.                                                                |
| 6    | `6b192db` | The palette, context menu and selection menu can open a destination-only Move to frame picker. Selecting the command in an open actions menu changes its contents in place. The test selects a destination and checks the resulting parent.                                                                                                     |
| 7    | `1c6f6b9` | Unit cases exercise the Copy as PNG command's callback with export and clipboard problems. The existing denied-write browser journey also checks the exact `PERMISSION_DENIED` code on board feedback.                                                                                                                                          |
| 8    | `b191640` | Keyboard navigation caches plain and spatial order separately. A scene-change subscription invalidates the cache, including optimistic changes and corrections. The unit case uses freshly wrapped snapshots and checks both cache reuse and invalidation.                                                                                      |
| 9    | `2ca5021` | Floating controls avoid the minimap's measured rectangle. A low selected rectangle on the left has space below it while the minimap is open on the right.                                                                                                                                                                                       |
| 10   | `5cd1270` | The draft viewport API lets Fit use temporary workspace dimensions. The subscriber sees the actual 1200 × 900 viewport once. The unit test previously observed an intermediate 1200 × 820 notification.                                                                                                                                         |
| 11   | `6f07241` | Placement colour limits come from generated theme tokens. Marker choices pair each token with its Copy-table name. Guide line width and preview outline cite their design requirements.                                                                                                                                                         |
| 12   | `a769655` | A pointer-selected shape leaves Tab available for its adjacent quick-add controls and keeps its selection. Two pointer-drag journeys check live section and text-box dimensions, then release.                                                                                                                                                  |

## Exact-base failures and mutations

The eight behavioural cases in the new browser file failed on `79bc488`. Only test code and port configuration were overlaid. The two dimension cases cover existing behaviour and were excluded from that comparison.

| Item                 | Failure on the base                                                                    |
| -------------------- | -------------------------------------------------------------------------------------- |
| 1                    | No button matched Pen style.                                                           |
| 3, desktop and phone | At 25% zoom the object's link target was absent.                                       |
| 4                    | Mouse was unchecked on the second board.                                               |
| 5, Fab               | The placement option had no command ID.                                                |
| 5, host-only tool    | The desktop palette omitted Host placement.                                            |
| 6                    | The palette opened Selection actions. The named frame picker was absent.               |
| 9                    | The selection bar began at y = 635. The lower edge of the selected object was y = 731. |

The four isolated reversions are recorded as `mutation-N.patch` and `mutation-N.log` in the evidence directory. Mutation 2 restores unrestricted freehand keys and fails **freehand v1 accepts stored marker properties and rejects unknown keys**. Mutation 3 restores inside positioning and small-object hiding, failing **both linked objects retain separate outside targets at 25% zoom** on desktop and phone. Mutation 4 restores board-specific wheel storage, failing **a second board and its reload inherit the personal Mouse choice**. Mutation 9 reinstates the full-width minimap exclusion and fails **a low selection on the left keeps its bar below beside an open minimap**.

## Visual evidence

The matching PNG files are under `before/` and `after/` in the [evidence directory](/tmp/blanco-task153-evidence/). Desktop captures use 1440 × 900 and phone captures use 390 × 844.

| Capture                              | Visible state                                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `desktop-link.png`, `phone-link.png` | A sticky and a small rectangle at 25% zoom. The branch shows each link outside its object.           |
| `frame-picker.png`                   | Opening Move to frame from the palette with one destination available.                               |
| `minimap-beside-selection.png`       | Selection bar placement with a neighbour above the selected object and an open minimap to the right. |
| `phone-pen-style.png`                | The pen preset row and the button that opens its width and colour controls.                          |

## Final verification

All final logs begin with `6a3a23dc56127b6574ed2cfe63de0e7ab3f45b0e`. Browser suites used the configured workers and zero retries.

| Command                                                | Result                                                                   | Log                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------ | ------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                   | Format, lint and typecheck passed. 1,754 unit tests passed in 194 files. | `check-final.log`   |
| `npm run e2e -w apps/demo -- round3-followups-task153` | 10 passed                                                                | `focused-final.log` |
| `npm run e2e -w apps/demo`                             | 556 passed                                                               | `e2e.log`           |
| `npm run e2e:shared -w apps/demo`                      | 36 passed                                                                | `e2e-shared.log`    |
| `npm run e2e:offline -w apps/demo`                     | 4 passed                                                                 | `e2e-offline.log`   |

The four mutation logs identify their tested revision, `99252fc`. On that revision, the first default run passed 555 cases and exposed one toolbar overlap after Undo and Redo restored a selected sticky’s link. The pointer could see the link icon but could not hover it. The toolbar now reserves the selected link’s hit rectangle. The existing URL-link journey passed with its original pointer input on the final revision (`affected.log`). The first failure is preserved in `default-interception.log`.

## Review fixes

| Commit    | Change and regression coverage                                                                                                                                                                                                                                                                                               |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `88ce9ea` | The export dialog forwards the original SVG, PNG and editable-file problems to the board’s `onProblem` callback. A real empty-selection SVG export displayed its notice before the fix but never called the callback. The test now receives the original `VALIDATION` code, request ID, message and retry flag.              |
| `7559218` | The Fab palette browser test checks the exact command ID `blanco.fab.placement`. In the host-only fixture the test activates Pan, chooses Host placement and verifies the active tool changed from `blanco.chrome.pan` to `blanco.fab.placement`.                                                                            |
| `4a2f6b8` | The default Selection actions menu offers Move to frame… and displays destinations only after that command opens the picker. The regression found Destination beside Duplicate before the fix. Existing move journeys now click the picker command before selecting the same destination and retain their result assertions. |
| `b49a86f` | The bar clears its open menu when the selected object IDs change. The regression deletes the selected object while its actions are open, selects another rectangle and checks that its trigger is collapsed. Before the fix the trigger reported `aria-expanded="true"`.                                                     |
| `c39b352` | Header and Insert menu entries use their stable IDs as React keys. The pen options suite declares its jsdom environment before all imports. The Copy table includes the region name “Pen style options”.                                                                                                                     |

The final Linux runs used the configured workers and zero retries. Each log starts with the tested SHA `c39b352717773479d0d6fbf5df02b1332c01c865`. Logs are in [the review evidence directory](/tmp/blanco-task153-evidence/review/).

| Command                              | Result                                                      | Log               |
| ------------------------------------ | ----------------------------------------------------------- | ----------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Format, lint and typecheck passed. 1,755 unit tests passed. | `check.log`       |
| `npm run e2e -w apps/demo`           | 557 passed                                                  | `e2e.log`         |
| `npm run e2e:shared -w apps/demo`    | 36 passed                                                   | `e2e-shared.log`  |
| `npm run e2e:offline -w apps/demo`   | 4 passed                                                    | `e2e-offline.log` |
