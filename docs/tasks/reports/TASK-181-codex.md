# TASK-181 · Round 7 follow-ups

## A · Phone text actions

Phone text buttons in board sheets, menus, dialogs and forms use the new `button.phone` size. This includes Export actions and format buttons, Board actions entries and sheet form actions. The shared launch form already measured 16 px and now reads the button token. Gallery dialog actions use it too. Desktop controls, dock, selection and placement bars, connector and tool bars, icon tiles and captions keep their previous type sizes.

At 320, 360 and 390 × 844, Chromium measured the action text, touch targets, label wrapping and horizontal overflow. Base `3541729` measured 14 px on Export and Board actions. All three cases passed with the change. Screenshots of Export, Board actions and the shared form at each width are in the matching test directories under `/tmp/blanco-task181-evidence/base-ade/` and `green-ade/`. Physical phones and screen readers: not verified.

## Gate status

The owner is reviewing Part C. A shared edit can appear in the projected scene before its outbox write becomes durable. The full gate is on hold pending that decision.

## B · Update in a board palette

The host already supplies the waiting worker's `applyUpdate` callback through the board menu. The palette now observes changes to those menu entries while it is open. On local, shared and split boards, searching for “update” showed one command when the worker began waiting. Activating it reloaded the requesting tab with the next worker in control. Disabled offline statuses remain absent from command results. The shared session and offline reload handler are unchanged.

On base, all three open palettes still had zero Update options after Board actions received the waiting state. See `base-b.log` and `green-b.log` in the evidence directory, with before and after palette screenshots under `base-b/` and `green-b/`.

## D · Disabled phone tool names

Commit `42ad58b5` introduced the blank label with the intention of exposing the visible unavailability reason. On base, Chromium computed “Text Session is read-only” as the first disabled creation tool's name. The label now supplies the exact name and the visible reason remains associated through `aria-describedby`. Disabled tools retain their activation guard.

The shared viewer case checks the names and descriptions of disabled tiles and locates Undo and Redo by exact name. Unit coverage includes read-only creation tools, unavailable host tools, History, Fit and both zoom limits. The initial unit fixture treated the unknown plugin tool as available. The corrected fixture supplies the unavailable result explicitly. See `units.log`, `units2.log`, and the disabled-tools screenshots in the base and changed browser outputs.

## E · Connector selection inside a group

Pointer selection and the selection command use both bound endpoints to determine the deepest common entered container. A free or missing endpoint returns to the root. Five unit cases exercise two internal members, an external endpoint, a free endpoint, nested groups and a deleted endpoint. The desktop browser case clicks the painted line at 1440 × 900 and then clicks a member. Base selected the enclosing group on the second click. The changed version selected the member. Both screenshots show the intermediate connector selection.

The base browser run recorded five expected failures across A, D and E in `base-ade.log`. The corresponding five tests passed in `green-ade.log`. Changed-file lint initially flagged an optional-chain expression in the group helper. The final implementation uses the optional chain.
