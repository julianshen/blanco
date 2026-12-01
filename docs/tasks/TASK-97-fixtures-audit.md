# TASK-97: shared fixtures exist; verify and record them (acceptance.md, DISPOSITION)

`docs/specs/acceptance.md` "Shared fixtures" still says the native file with one image and the ER
table board are "to be created", and DISPOSITION lists "Fixtures other than TR-46" as open. Most
appear to exist: `apps/demo/e2e/fixtures/one-image.blanco`, the table plugin's example in
`apps/demo/src/examples/index.ts`, the demo example boards, and `tools/perf/generate-board.mjs`.

Write: `docs/specs/acceptance.md` (the Shared fixtures table only), the "Fixtures other than
TR-46" bullet in `docs/reviews/DISPOSITION.md` (Codex is editing the rest of that file in
TASK-98: change only that bullet), and new tests named `fixtures-*.test.ts` where a fixture's
stated property has no check. Never check out, restore or stash any file.

## Work

For each fixture row, find what exists and check it against the stated property, citing the
source page where the row has one:

1. Native file with one image: written by the `.blanco` writer, opens, and the image survives
   (A-01, D-02, T-01).
2. ER table board: built with the reference table plugin (arch p10), used by A-06, A-10, P-01 to
   P-05.
3. Eight example boards, one per plugin, shipped with the demo (D-01). Count them against the eight
   plugins named in the spec; say which plugin, if any, has none.
4. 10,000-object board: generated, 300 visible at the start position (A-09). Check both numbers.
5. Demo identities Ian, Yuki, a viewer and a commenter in the service seed (B-01).

Where a property has no direct check, add one (unit or browser) and show it fails when broken.
Where a fixture is genuinely missing, say so and stop; do not build it in this task.

## Report

`docs/tasks/reports/TASK-97-opencode.md`, Prettier-formatted: per fixture the location, the check
and its mutation result; the updated table; `npm run check` and any browser suite touched.
