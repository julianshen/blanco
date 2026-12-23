# TASK-181 · Round 7 follow-ups

## A · Phone text actions

Phone text buttons in board sheets, menus, dialogs and forms use the new `button.phone` size. This includes Export actions and format buttons, Board actions entries and sheet form actions. The shared launch form already measured 16 px and now reads the button token. Gallery dialog actions use it too. Desktop controls, dock, selection and placement bars, connector and tool bars, icon tiles and captions keep their previous type sizes.

At 320, 360 and 390 × 844, Chromium measured the action text, touch targets, label wrapping and horizontal overflow. Base `3541729` measured 14 px on Export and Board actions. All three cases passed with the change. Screenshots of Export, Board actions and the shared form at each width are in the matching test directories under `/tmp/blanco-task181-evidence/base-ade/` and `green-ade/`. Physical phones and screen readers: not verified.

## Gate status

The owner is reviewing Part C. A shared edit can appear in the projected scene before its outbox write becomes durable. The full gate is on hold pending that decision.
