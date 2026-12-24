# TASK-183 · Photo recovery and reload barrier tests

## Part A

On base `b198826`, one failed local photo produced two notices and two reload blockers after opening split view. Both Fab tests passed on the same base. The shared queue now routes each operation to its originating editor. If the originating pane closes, one remaining pane on the same board takes over. Queue registration is scoped to its asset port. Standalone inspectors retain local recovery.

Evidence in `/tmp/blanco-task183-evidence/`: `red.log` contains the two-versus-one assertion; `green.log` records the focused verification. Both screenshot directories include split view at 1440 × 900 and Fab recovery at 390 × 844 and 1440 × 900. Physical phones and screen readers: not verified.

## Rack mount correction

The failing browser case in `b-rack.log` typed Start U 31, dragged the spare switch to U20 and observed a navigation on Update. Only the form Mount button now records its submitted parameters after a successful command. The same browser case passed in `b-rack-green.log`.

## Shared submit-handler audit

Fab placement had the same defect. Confirming a rotation changed the angle but also reset a pending X value from 410 to 400. A rotation or canvas placement now keeps unapplied form values and advances their baseline only when it matches the pose the operation changed. Applying the form clears its draft. The regression failed in `fab-red.log` and all seven Fab UI tests passed in `fab-green.log`.

The sweep covered the Rack equipment inspector and position editor, the Architecture, Flow, Kanban, Org, Sequence, Table and Workshop inspectors, and the SDK position, endpoint, Move by, colour, link, title and scalar fields. I found no other case where a separate drag or command marks unapplied form values as submitted.
