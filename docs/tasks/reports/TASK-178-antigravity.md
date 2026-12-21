# TASK-178 Report: Leave a Group on Outside Click & Round 6 Follow-Ups (R6-C)

- **Branch:** `task/178` (base `main` `9a847a4`)
- **Tested Code SHA:** `733c84e` (`f75fdeb`, `aa6b3d5`, `c175cd5`, `6af31b0`, `0a12fca`, `a3bc6c1`, `be292e4`, `6a00551`, `fc64afe`, `733c84e`)

## Part A: Leaving an Entered Group

- **Outside click / tap (`packages/editor/src/group-target.ts`, `packages/editor/src/select-transform.ts`, `packages/editor/src/commands.ts`):**
  - Added `exitPath(nodes, hit, entered)` in `packages/editor/src/group-target.ts`:
    - Empty canvas (`hit === undefined`) returns `[]` (root).
    - An object outside `entered` returns the longest prefix of `entered` whose IDs are ancestors of `hit`, with trailing `core.section` entries trimmed (`trimTrailingSections`).
  - Wired `exitPath` into `createSelectTransformTool` (`packages/editor/src/select-transform.ts`, only when `options.selectGroups !== false`) and `coreSelectTool` (`packages/editor/src/commands.ts`) before calling `groupTarget(scene.nodes, hit, nextGroupPath)`. Phone (`selectGroups: false` in `packages/react/src/phone-interaction.ts`) is unchanged.
  - Undo/redo selection restoration (`groupSelections` in `create-editor.ts`) is unchanged; `groupPath` stays in `viewState`, with no module-level state and no new history entries.
- **Section rule on Escape (`packages/editor/src/group-target.ts`, `packages/editor/src/commands.ts`):**
  - **Rule:** A `core.section` does **not** count as a group level. `enterPath` includes enclosing sections in `groupPath` only to preserve transform/parent ancestry while inside a group.
  - Added `exitGroupPath(nodes, entered)` and wired it into `core.group.exit` (`packages/editor/src/commands.ts`): popping one group level also pops any trailing `core.section` entries above it, so leaving a group inside a section takes one `Escape`.
- **`core.frame` decision:**
  - `core.frame` does **not** exist in `@blanco/rules` (`core.section` is the section/frame container type), so `enterPath` only needs to cross `core.section`.

## Part B: Tests and Docs from #60

1. Added `packages/editor/src/group-target.test.ts` (`5 tests`) covering nested groups, a group inside a section, a locked group, a stale `entered` path pointing at a deleted node, `exitPath`, and `exitGroupPath`.
2. Rewrote the typing-guard test in `apps/demo/e2e/desktop-group-task176.test.ts` to focus `.blanco-header-title button` -> `Board title` textbox (outside any `[role="dialog"]`) while two stickies remain selected, so only `isTextInput(target)` at `board-chrome.tsx:916` prevents `Ctrl+G` from grouping them.
3. Moved the TASK-176 supplemental checks into `apps/demo/e2e/desktop-group-task176.test.ts` (desktop shortcuts sheet listing `Group`/`Ungroup` with `Ctrl/Cmd+G`/`Ctrl/Cmd+Shift+G`, `defaultPrevented` on both, locked sticky leaving `Ctrl+G` unhandled, and phone `390 × 844` `Select multiple` → `Arrange` → `Group`), plus Part A browser tests at `1440 × 900` (outside click to empty canvas + sibling click; one `Escape` leaving a group inside a section).

## Part C: Tests and Docs from #61

1. **320 px dock overflow (`packages/react/src/phone-toolbar.tsx`, `packages/react/src/phone-styles.ts`):**
   - Wrapped `Undo` and `Redo` dock labels in `<span className="blanco-phone-dock-label">` (keeping `aria-label="Undo"` and `aria-label="Redo"` on `<PhoneActionButton>`).
   - Added `@media (max-width: 359px)` in `packages/react/src/phone-styles.ts` hiding `.blanco-phone-dock-label` (icon-only `Undo`/`Redo` with `>= 44 × 44` targets) and tightening dock inline padding to `size.space["1"]` (`4 px`) and gap to `size.space["1"] / 2` (`2 px`) so all 6 buttons (`Select`, `Sticky`, `Comment`, `More`, `Undo`, `Redo`) fit inside the `320 px` dock without overflow or truncating `"Comment"`. At `360 px` and above, `Undo` and `Redo` keep their visible text labels.
2. **Dock layout test (`apps/demo/e2e/phone-layout-guide.test.ts`):**
   - Updated N19 to loop over `[size["inspector.width"], ...breakpoint.phone.verifyAt, ...breakpoint.tablet.verifyAt]` (`320, 360, 390, 768`), checking both local and shared docks (with `Comment`) against each dock's inner edges (padding and border included) and `size["target.min"]` (`44 px`).
3. **Viewer test (`apps/demo/e2e/phone-layout-guide.test.ts`):**
   - Added assertions on the `viewer` read-only shared board at `390 × 844` verifying dock `Undo` and `Redo` match the `More tools` sheet (`aria-disabled="true"` and identical `title` reason).
4. **`run()` stale guard (`packages/react/src/phone-toolbar.tsx`):**
   - Replaced `latestHistory` with `latestRun` and incremented `latestRun.current` on every `run()` call so late `receipt.settled` responses from any dock or sheet command cannot overwrite newer command feedback or report stale errors.
5. **Docs (`docs/design/screens.md`, `docs/design/design-system.md`, `docs/tasks/reports/TASK-177-opencode.md`, `.claude/feature-map.yaml`):**
   - Updated `board.toolbar` Phone bullet in `docs/design/screens.md` and the `< 600 CSS px` row in `docs/design/design-system.md` to the shipped dock (`Select`, `Sticky`, `Comment`, `More`, `Undo`, `Redo`, with `Comment` on signed-in shared boards and icon-only `Undo`/`Redo` below `360 CSS px`).
   - Updated the stale `PARTIAL` status header in `docs/tasks/reports/TASK-177-opencode.md` to `DONE (merged in PR #61 at 9a847a4; browser suites verified before merge).`
   - Updated `canvas.desktop-groups` in `.claude/feature-map.yaml` to mention leaving on outside click or `Escape`.

## Part D: Flaky Sheet Scroll Test (`apps/demo/e2e/phone-polish-editor.test.ts`)

- **Cause:** Line 81 (`const before = await done.boundingBox()`) ran immediately after `visualArea(page, 300)` before the sheet finished resizing to `height: 300` (matching the `y=607` vs `y=247` mismatch seen in TASK-176).
- **Fix:** Added `await expect.poll(async () => (await sheet.boundingBox())?.height).toBe(300);` (same pattern as line 68) before measuring `done.boundingBox()`, with no arbitrary waits or retries.

## Verification & Environment Limitation

- **`npm run check`** (`NODE_OPTIONS="--max-old-space-size=8192" VITEST_MAX_WORKERS=3`, `/tmp/t178-evidence/check.log`, `SHA=733c84e`): **passed** (`prettier --check .`, `eslint . --max-warnings 0`, `tsc --noEmit` across all workspaces, `Test Files  200 passed (200)`, `Tests  1803 passed (1803)`).
- **Chromium / Browser Suites Limitation:** Headless Chromium cannot launch in this shell (`FATAL:base/apple/mach_port_rendezvous_mac.cc:159] Check failed: kr == KERN_SUCCESS. bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer: unknown error code (141)`). Consequently, the browser suites (`e2e`, `e2e:shared`, `e2e:offline`), browser-level typing-guard mutation run, `--repeat-each=12` scroll runs, and screenshots could not be executed in this shell and await the coordinator's separate browser run.
- A **real phone is not verified**.

## Fix round (Codex)

Rebased the branch on `fd9db20` (main including #63). The rebase preserved the connector Line style controls and phone sheet styles. Part D's sheet-scroll test is unchanged in this round.

- **Escape and section navigation.** When an entered group has a selected member, desktop Escape exits the group and clears the selection. An open text editor or a different active tool retains its existing Escape priority. Each editor records the depth at which a container was entered. One exit returns to that depth, including when a double-click implicitly crossed a section. Explicit keyboard navigation from inner to outer section preserves the outer insertion parent. Neither operation writes a history transaction.
- **Desktop and phone Group tests.** The Escape fixture now checks the group and member parent IDs, then creates a sticky after Escape and checks its parent. The keyboard case checks the selected inner section and the next insertion parent after exiting it. The lock case verifies that the node actually became locked. The phone grouping fixture uses two on-screen stickies, checks both tap coordinates against the stage, and opens Arrange on the multiple-selection toolbar.
- **Viewer and feedback.** A separate 390 × 844 viewer test compares effective disabled state and the “Session is read-only” reason for Undo and Redo in both locations. A late successful receipt must pass the same invocation check before emitting its toast as a rejected receipt does before reporting an error. The unit case settles Delete before an earlier Duplicate, then verifies the older confirmation never appears.
- **Dock sizing.** Phone verification widths are 320, 360 and 390 in the theme. The compact dock uses the phone layout threshold and the tablet test still runs at 768. Visible history labels inherit the dock font. The shared-form test retains its original 390 px viewport.
- **Follow-up.** Disabled History tiles inside More still have an empty accessible name, as do other disabled tools using the shared component. The viewer case scopes its sheet queries to the History group and visible button text. A broader accessible-name change needs coverage across those tools.

Evidence is under `/tmp/blanco-task178-fix-evidence/`. On rebased pre-fix product `d8a4cd2`, the updated Escape, keyboard section exit and font-size assertions failed (`red-browser.log`). The delayed Duplicate unexpectedly appeared after Delete (`red-feedback.log`). The previous cross-review’s `e2e.log` also records the original lock and viewer selector failures.

Four isolated mutations on `6f0d310` each failed at the intended assertion. Restoring the unsupported lock command left `locked` undefined; restoring desktop positions projected a phone tap to x=583.33 outside the 390 px stage. Enabling the viewer’s dock Undo failed the semantic disabled check. Restoring a literal 359 px CSS cutoff while varying the theme cutoff to 390 left Undo’s label visible at 360 when the layout token required it hidden. See `mut-lock.log`, `mut-phone.log`, `mut-viewer.log` and `mut-compact.log`. All five focused browser journeys passed on the corrected product. The out-of-order unit case passed with the notification guard in place.

**Release verification.** At `d20ca723cca364a5d8e69949d690f4a6c055387a`, `npm run check` passed all 1,818 tests in 200 files. The default, shared and offline suites passed 658, 38 and 11 tests respectively, serially, with zero retries and port 4173 free before each suite. The SHA is the first line of `check.log`, `e2e.log`, `e2e:shared.log` and `e2e:offline.log`. An earlier check on this same SHA observed the existing export-dialog scroll assertion before the effect fired (`check-export-failure.log`); the unchanged test passed in isolation and in the fresh full check. Physical-device behavior was not verified.
