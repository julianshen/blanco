# TASK-181 · Round 7 follow-ups

## A · Phone text actions

Phone text buttons in board sheets, menus, dialogs and forms use the new `button.phone` size. This includes Export actions and format buttons, Board actions entries and sheet form actions. The shared launch form already measured 16 px and now reads the button token. Gallery dialog actions use it too. Desktop controls, dock, selection and placement bars, connector and tool bars, icon tiles and captions keep their previous type sizes.

At 320, 360 and 390 × 844, Chromium measured the action text, touch targets, label wrapping and horizontal overflow. Base `3541729` measured 14 px on Export and Board actions. All three cases passed with the change. Screenshots of Export, Board actions and the shared form at each width are in the matching test directories under `/tmp/blanco-task181-evidence/base-ade/` and `green-ade/`. Physical phones and screen readers: not verified.

## Gate status

The owner is reviewing Part C. A shared edit can appear in the projected scene before its outbox write becomes durable. The full gate is on hold pending that decision.

## B · Update in a board palette

The host already supplies the waiting worker's `applyUpdate` callback through the board menu. The palette now observes changes to those menu entries while it is open. On local, shared and split boards, searching for “update” showed one command when the worker began waiting. Activating it reloaded the requesting tab with the next worker in control. Disabled offline statuses remain absent from command results. The shared session and offline reload handler are unchanged.

On base, all three open palettes still had zero Update options after Board actions received the waiting state. See `base-b.log` and `green-b.log` in the evidence directory, with before and after palette screenshots under `base-b/` and `green-b/`.
