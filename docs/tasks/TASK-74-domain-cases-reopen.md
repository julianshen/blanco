# TASK-74: every domain case on desktop and phone, then reopened (A-07, D-01)

Found by the TASK-72 audit (gap 3): each U-01 to U-08 case has rule tests and a demo test, but none
checks that the case's outcome holds after the board is reopened, and phone runs are scattered.

Write directories: `apps/demo/e2e/` except `shared-server*.ts` (OpenCode is editing those for
TASK-73), plus `plugins/*/src` and `apps/demo/src` only to fix a defect one of the new tests finds.
Do not edit `packages/*` (OpenCode is in `packages/shared-client`); report package defects with
frames. Never check out, restore or stash any file. Delete scratch copies when done.

Read: `docs/specs/acceptance.md` A-07 and D-01; `docs/specs/domains.md` (each case's acceptance
line); `docs/tasks/reports/TASK-72-opencode.md` "Domain cases" (what exists today, with lines);
the existing per-plugin demo tests and `plugin-phone-conformance.test.ts`; `apps/demo/src/examples/`
(the example boards the cases start from). CLAUDE.md hard rules 6, 8, 12.

## Behaviour

For each of U-01 to U-08, one demo Playwright case, parameterised over a desktop and a phone
viewport (the phone project the suite already uses), that:

1. opens the plugin's example board from the start screen, as a user would;
2. performs the case's acceptance actions with the controls a user on that surface has (drag on
   desktop; on phone the non-drag alternative from hard rule 12);
3. asserts the acceptance outcome from `domains.md`, from the scene and from what is shown;
4. waits for "Saved" (hard rule 8), reloads the page, reopens the same board from Recent, and
   asserts the same outcome again.

Parts of a case that need two people or a server (concurrent votes, two-device claims) stay where
they are tested today; name them in the report instead of faking them in one page. Reuse existing
helpers; do not duplicate the existing single-surface tests, replace them where the new case covers
them.

## Report

`docs/tasks/reports/TASK-74-codex.md`, Prettier-formatted: a table of case by surface with the test
name, what was asserted before and after reopen, what stays covered elsewhere, defects found and
fixed (test first), and `npm run check` plus `npm run e2e -w apps/demo` output. One mutation that
breaks persistence of one case's outcome, shown to fail. State that physical devices are not
verified.
