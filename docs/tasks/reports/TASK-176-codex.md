# TASK-176 — Desktop Group and Ungroup (B06, E-02)

On the base (`5deec4e`), the editor already grouped siblings, dissolved groups, and supported keyboard entry and exit. The phone exposed Group under Arrange. Desktop pointer hits still selected individual members. A double-click on a sticky could open its editor while its group was closed.

## Desktop behavior

- Group and Ungroup appear in Selection actions, Canvas actions and the command palette. The same availability check drives all three and the two shortcuts. Unavailable commands are hidden, matching the palette and context menu. The check includes write access, sibling membership and locks.
- Ctrl/Cmd+G groups and Ctrl/Cmd+Shift+G ungroups. Both appear in the desktop shortcuts sheet. The handler cancels the browser default when it executes a command and leaves text inputs to handle their own keys.
- Clicking a member selects its outermost closed group. Double-clicking enters one level through the same command as Ctrl/Cmd+Shift+Down and selects the member under the pointer. Once that member is a sticky or text, another double-click opens its editor. A group inside a section keeps its section ancestry when entered. The phone keeps its existing Arrange and touch behavior.
- Group and Ungroup use the existing atomic history commands. The editor records the selected IDs on each side of the transaction. After an applied undo or redo, it restores the surviving IDs if the user has kept the same selection while the command was settling.

## Verification

Evidence directory: `/tmp/blanco-task176-evidence/`. The base run used the new browser cases with the original product code. All five failed. All five passed on `d83478d` (`base-final.log`, `targeted.log`).

| Mutation                         | Failing observation                                         | Log                |
| -------------------------------- | ----------------------------------------------------------- | ------------------ |
| Disable the Group shortcut match | Ctrl+G leaves zero groups instead of one                    | `mut-shortcut.log` |
| Bypass double-click entry        | The outer group remains selected instead of its child group | `mut-enter.log`    |

The `before/` and `after/` directories each contain three 1440 × 900 captures from the browser tests: `Selection actions.png`, `Canvas actions.png`, and `selected-group.png`. The selected-group captures use the existing editor command to create an identical starting selection on both revisions.

## Mac gate

`npm run check` passed format, lint, typecheck and all 1,797 tests in 199 files (`check.log`). Playwright ran each suite serially, with the default zero retries, after port 4173 was free.

The first default suite had 641 passes and one failure in the existing phone sheet scrolling test (`default.log`). Its first Done measurement was y=607 and the post-scroll measurement was y=247. With the same test and unmodified base product code, 3 of 12 independent runs failed with the same coordinates (`scroll-base.log`). The test changes the visual viewport immediately before its first measurement. TASK-176 leaves that test and the sheet geometry unchanged.

| Final suite                       | Passed | Log                 |
| --------------------------------- | -----: | ------------------- |
| Default, complete independent run |    642 | `default-final.log` |
| Shared                            |     37 | `shared.log`        |
| Offline                           |     11 | `offline.log`       |

Two supplemental browser probes passed (`extra-final.log`). The desktop probe found both chords in the shortcuts sheet, observed browser default cancellation on Group and Ungroup, and observed that locking a selected sticky left Ctrl+G unhandled. At 390 × 844, Select multiple → Arrange → Group created one group. The probe is in the evidence directory.
