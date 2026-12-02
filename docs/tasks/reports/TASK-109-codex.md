# TASK-109 Header rebuild

The demo composes its desktop header in a single 48 px row. The left side contains the board link, name, title and applicable role chip. The right side contains the save state, avatars, Search, Comments where available, More and the primary Share or Export action. The desktop rail floats at the left centre, and Undo, Redo and Fit use the bottom-left pill. At 390 px the phone header keeps the logo, ellipsized title, save chip and Share where available on one row. Search, Comments and Board links open from the existing phone More sheet. The phone avatar stack remains available on the canvas below the header.

More now opens the existing Sections, Versions, Activity and export surfaces from their new entry points. Board links and Import .blanco have their own panels. Split view controls are local to each board's More menu on desktop. The shared editable-file entry checks the existing export policy. Local rename uses the open tab's existing lease and serializes the catalog write with scene writes. Enter saves and Escape cancels. The shared demo has no implemented board-rename endpoint, so its title remains read-only.

The save chip shows **Pending sync · 1 change** or **Pending sync · n changes** while transactions are pending and prefixes that copy with **Offline ·** when disconnected. It says **Syncing** when sending without pending transactions and **Synced** when confirmed. Losing write access shows a dismissible canvas notice.

The existing `board.header` table in `docs/design/screens.md` still describes the count in a pending list. The implementation follows the review's explicit copy and displays the count directly in the chip.

The desktop rail opens **Insert → Insert image** after a divider. Phones use **Insert → Insert image** in the existing sheet. Both open the same native file input, and image upload and retry feedback remains available after closing the menu.

## Board.Header props

| Prop                                          | Use                                                                    |
| --------------------------------------------- | ---------------------------------------------------------------------- |
| `title`, `onRename`                           | Optional host title and asynchronous save callback returning a Result. |
| `actions`                                     | Optional desktop actions rendered before More.                         |
| `comments`                                    | Optional Comments action with its expanded state.                      |
| `moreEntries`                                 | Host entries with a label, callback and optional disabled state.       |
| `moreTriggerRef`                              | Optional ref for returning focus from a panel opened by More.          |
| `primaryAction`                               | The host's filled Share or Export action.                              |
| `className`, `leading`, `pendingTransactions` | Existing class, leading content and transaction-count override.        |

The public type walker now checks for Radix declaration leaks alongside Konva and Yjs. The desktop toolbar also accepts the host’s `insertImage` callback. Its `insertOnly` option lets the diagram expose the same Insert menu without adding canvas tools.

## Browser evidence

| Demo   | 1100 px desktop with More                                                | 1440 px desktop with More                                                | 390 px phone                                                        |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Local  | [Local 1100](/private/tmp/blanco-task109-evidence/local-1100-more.png)   | [Local 1440](/private/tmp/blanco-task109-evidence/local-1440-more.png)   | [Local phone](/private/tmp/blanco-task109-evidence/local-390.png)   |
| Shared | [Shared 1100](/private/tmp/blanco-task109-evidence/shared-1100-more.png) | [Shared 1440](/private/tmp/blanco-task109-evidence/shared-1440-more.png) | [Shared phone](/private/tmp/blanco-task109-evidence/shared-390.png) |

The R-27, product p7, Q-02 and Q-04 cases check row height, visual Tab order, menu activation and focus return, panel entry points, isolated menus in split view, local rename and save, shared pending state, and banner dismissal. At 390 px they also check the single row, 44 px targets, Search, Comments and Board links in More, and the native image chooser from the Insert sheet. The desktop asset journey checks keyboard access to the same chooser from the rail. Physical devices were not verified.

## Mutations

The shared-header browser case passed on the unmutated candidate. Both mutations ran in disposable copies.

- Moving Versions beside More exposed one Versions button in the header. The assertion requires zero outside More.
- Adding a second **Syncing** status beside the correct **Pending sync · 1 change** chip made the header status count rise from one to two. The assertion failed on port 4298.

## Performance readiness

Asset recovery and collaboration now wait for **Save state**. Both expect **Synced** at startup. After reconnecting, asset recovery accepts **Synced**, **Syncing**, or **Pending sync · …** so it can measure the remaining upload work.

The collaboration test reached the **Object list** action and then timed out after 10 s waiting for the **Object list** dialog on both the candidate and unmodified `7845349`. The failure occurred before the 20-member workload started.

## Gates

The gate copied `7845349` into disposable directories and overlaid only the TASK-109 paths and the TASK-109 hunk in `drag-alternatives.test.ts`. All TASK-110 changes were excluded. The default suite used port 4293, offline used 4284, and shared allocated ports dynamically. Perf used 4286 for the local board workload and 4287 for the shared workload.

| Command                                                                                             | Result                                                                                 |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                                                                | Passed, 1393 tests across 124 files. The original save-state assertions ran unchanged. |
| `npm run e2e -w apps/demo -- --output test-results/default`                                         | 196 passed                                                                             |
| `npm run e2e:shared -w apps/demo -- --output test-results/shared`                                   | 31 passed                                                                              |
| `npm run e2e:offline -w apps/demo -- --output test-results/offline`                                 | 4 passed                                                                               |
| `node_modules/.bin/playwright test -c tools/perf/playwright.config.ts input open pan`               | 4 passed                                                                               |
| `node_modules/.bin/playwright test -c tools/perf/playwright.config.ts asset-recovery collaboration` | Asset recovery passed. Collaboration reproduced the baseline dialog timeout.           |
