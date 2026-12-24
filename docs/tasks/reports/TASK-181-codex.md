# TASK-181 · Round 7 follow-ups

## A · Phone text actions

Phone text buttons in board sheets, menus, dialogs and forms use the new `button.phone` size. This includes Export actions and format buttons, Board actions entries and sheet form actions. The shared launch form already measured 16 px and now reads the button token. Gallery dialog actions use it too. Desktop controls, dock, selection and placement bars, connector and tool bars, icon tiles and captions keep their previous type sizes.

At 320, 360 and 390 × 844, Chromium measured the action text, touch targets, label wrapping and horizontal overflow. Base `3541729` measured 14 px on Export and Board actions. All three cases passed with the change. Screenshots of Export, Board actions and the shared form at each width are in the matching test directories under `/tmp/blanco-task181-evidence/base-ade/` and `green-ade/`. Physical phones and screen readers: not verified.

## B · Update in a board palette

The host already supplies the waiting worker's `applyUpdate` callback through the board menu. The palette now observes changes to those menu entries while it is open. On local, shared and split boards, searching for “update” showed one command when the worker began waiting. Activating it reloaded the requesting tab with the next worker in control. Disabled offline statuses remain absent from command results. Part C routes this action through the same durable-save check as Reload.

On base, all three open palettes still had zero Update options after Board actions received the waiting state. See `base-b.log` and `green-b.log` in the evidence directory, with before and after palette screenshots under `base-b/` and `green-b/`.

## D · Disabled phone tool names

Commit `42ad58b5` introduced the blank label with the intention of exposing the visible unavailability reason. On base, Chromium computed “Text Session is read-only” as the first disabled creation tool's name. The label now supplies the exact name and the visible reason remains associated through `aria-describedby`. Disabled tools retain their activation guard.

The shared viewer case checks the names and descriptions of disabled tiles and locates Undo and Redo by exact name. Unit coverage includes read-only creation tools, unavailable host tools, History, Fit and both zoom limits. The initial unit fixture treated the unknown plugin tool as available. The corrected fixture supplies the unavailable result explicitly. See `units.log`, `units2.log`, and the disabled-tools screenshots in the base and changed browser outputs.

## E · Connector selection inside a group

Pointer selection and the selection command use both bound endpoints to determine the deepest common entered container. A free or missing endpoint returns to the root. Five unit cases exercise two internal members, an external endpoint, a free endpoint, nested groups and a deleted endpoint. The desktop browser case clicks the painted line at 1440 × 900 and then clicks a member. Base selected the enclosing group on the second click. The changed version selected the member. Both screenshots show the intermediate connector selection.

The base browser run recorded five expected failures across A, D and E in `base-ade.log`. The corresponding five tests passed in `green-ade.log`. Changed-file lint initially flagged an optional-chain expression in the group helper. The final implementation uses the optional chain.

## C · Reload after a durable save

The 2026-12-24 owner decision applies to both Update and Reload. The tab stops accepting submissions before waiting. Local boards drain the write queue and ordered board metadata writes. A tab-only board cannot confirm persistence. A shared board waits for its IndexedDB outbox writes and propagates storage failure to the caller. It can finish while disconnected. Closing a session retains its previous contract.

| Event                                                                           | Visible state and action                                                                                               |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| First install and first controller claim                                        | Preparing offline use… becomes Ready offline. The tab stays open.                                                      |
| New worker waiting                                                              | Update in the start page, board menu or palette starts one save attempt.                                               |
| New controller installed by another tab                                         | Updated in another tab and Reload. The notice persists through further worker state changes.                           |
| A newer worker starts waiting while the notice is visible                       | Reload saves once, asks the latest waiting worker to activate, and navigates when that worker takes control.           |
| Update or Reload with text still being edited, including active IME composition | The page asks the user to finish editing and remains open.                                                             |
| Saving                                                                          | The workspace is inert. The session refuses new submissions. Repeat activation joins no new work.                      |
| Save succeeds                                                                   | The tab reloads. Another open tab continues running until its user chooses Reload.                                     |
| Requested worker becomes redundant                                              | The pending request is released. A later waiting worker can be applied.                                                |
| Storage fails or cannot be confirmed                                            | The page stays open with a storage error and next step. A previous unsuccessful board write prevents a success result. |
| Save or activation still pending after 15 seconds                               | The user sees a retry message, input is released, and a late completion cannot reload the tab.                         |

The production-preview cases use two tabs. They check that a controller change alone leaves the first tab running, that a local sticky survives a delayed write, and that a shared sticky survives the outbox delay. The shared test blocks outgoing messages from the original socket before the edit. After navigation, the new socket can sync the saved edit. Another case aborts the actual IndexedDB insertion and checks the page stays open. Unit tests cover an offline outbox, unfinished text and composition, duplicate activation, replacement, failure and timeout.

On base all three notice cases failed. Removing the shared adapter's durability wait made navigation occur before the test released the outbox. See `c-base.log` and `c-no-wait.log`. Before and after notice screenshots at both sizes are under `c-base/` and `c-focused4/`. The first focused run exposed a newer waiting worker masking the notice. A later run used the wrong Outline locator and an ambiguous alert locator. The corrected checks read the sticky's accessible button name and the specific storage alert. Initial type and lint runs also caught an unreachable test branch, unsafe method extraction and a redundant selection check.

**Known limits.** A plain browser refresh or tab close can still interrupt an outstanding write. The save barrier covers the explicit application actions. Physical phones and screen readers were not verified.

**Full gate.** In `/tmp/blanco-task181-evidence/`, `check.log`, `default.log`, `shared.log` and `offline.log` identify the tested commit on line one. The four commands run serially, with each browser suite using its default zero retries.

## B · Inline host menu regression

A host that reads board panel state and passes an inline array reproduced the render loop. Publishing the array as BoardRoot state caused the host to render and publish another array. Header now publishes to a per-board store. Only the open palette subscribes. The regression test exercises the context consumer and the production-preview tests check that worker state still updates an already-open palette. See `inline-red.log` for the failing render-count guard.

The first full default-suite run at `a38e6b5` found two label-content-name mismatches in the open More sheet. Although aria-describedby supplied the correct description, the visible explanation was still inside the button. Disabled tiles now put the explanation beside the button and reference it by ID. The run was interrupted after the finding. See `a11y-red.md` and `default-first.log`.

The focused axe and tile checks passed after separating the explanation. The next check caught a nullable description ID in the viewer test (`d-description-lint.log`). The test now fails explicitly if that reference is absent.

## Coordinator review at 93b226e

**Phone controls.** Both Export switches painted a 44 × 44 circle at 320, 360 and 390 px. The switch now paints a 36 × 24 track inside the focusable control's transparent touch target. The phone test measures the track and the target independently and taps outside the track. The phone text-action rule applies to plain text buttons and explicitly labelled composite actions. The 276-button source inventory in `button-audit.txt` covers React, demo and plugin code. I checked switch rows, colour and placement swatches, pen samples, More tiles, insert image, nudge arrows, sheet handles, search navigation, panel close buttons, link, quick-add and tidy controls, gallery thumbnails, comment pins, plugin diagram controls and plugin inspector text actions.

I compared 46 paired portrait screenshots in `sheet-comparison-1.jpg` through `sheet-comparison-6.jpg`. Export shows two separate horizontal tracks at all three widths. The screenshots also cover More, Move by, Position and size, selection actions, pen and line styles, custom colour, the palette, Search, Sections, Present, shapes, links, the sticky inspector, Activity, comments, Share and Versions. The text and icons remain inside their rows. The first changed screenshot run missed one Saved locally assertion during setup (95/96). The separate Export run captured all three widths. The shared screenshot runs passed 4/4 each. See `review-red-switch.log` and `review-final-switch.log` for the failing and passing geometry checks.

**Reload and mounted fields.** On the reviewed commit the inspector body stayed registered after committing. The shared reply box also stayed registered after posting or clearing a reply. Each prevented a waiting worker from taking control. See `review-red-draft.log` for the inspector and `comment-red.log` for the two replies. Bound fields now expose whether an edit is pending, and the composer exposes its actual reply state. The reload guard reads that state at activation and also checks active composition. A still-mounted committed inspector, posted reply and emptied reply all allow Update. A nonempty unposted reply, unfinished input or active composition keeps the tab open. The three production-preview cases passed in `review-verify-draft.log`; the focused unit cases passed in `review-units.log`.

**Local write failure.** The failure flag intentionally stays set for that session. A later successful write cannot establish that the earlier failed edit was recovered. The error now asks the user to keep the tab open and copy or export work before closing. Copy any unsaved text separately, export the available board and check the backup before reopening and reapplying missing edits. Freeing storage alone does not clear the flag. Plain browser refresh remains outside the save barrier.

The review gate logs in `/tmp/blanco-task181-evidence/` are `review-check.log`, `review-default.log`, `review-shared.log` and `review-offline.log`. Their first line identifies the tested commit.

The first review gate caught direct property access on the DOM dataset index signature. The corrected access passed the demo typecheck. See `review-type-red.log`.
