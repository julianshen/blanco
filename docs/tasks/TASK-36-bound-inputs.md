# TASK-36: shared bound inputs and confirmations for plugin UIs

Three plugin UIs (org, workshop, architecture) failed verification on the same class of defect.
This task makes the correct behaviour the easy path, then moves every plugin UI onto it.

Write directories: `packages/react/src/` (not `contracts.ts`; new exports may be added to its
index), `plugins/*/src/` outside `src/rules/`, and the plugins' `apps/demo/e2e/` pages.

Read: `docs/tasks/reports/TASK-34-*-verify-codex.md` (all three), `docs/tasks/reports/TASK-34-org-fixes-codex.md`,
`TASK-34-workshop-fixes-codex.md`; `packages/react/src/text-input.ts` and the inspector panels
(TASK-22, TASK-25); `CLAUDE.md` hard rules 6 and 7.

## Primitives `[draft]`, exported from `@blanco/react`

- `useBoundField({ target, path })`: binds to one object id and field. Writes only when the user
  edited it (an untouched blur never writes); compares against the value when editing began and
  shows a conflict instead of overwriting a newer remote value; keyed by object id and field so a
  selection change never moves a draft or an IME composition to another object (hard rule 7).
- `useBoundText(address)`: the same for text fields, built on the TASK-22 text input pattern.
- `useBoundConfirmation(id)`: captures the object id and its current revision when a dialog opens;
  confirming acts only on that id and only if it still exists and is unchanged, otherwise it shows
  why and does nothing.
- `useGesture()`: a drag helper that commits once on release, clears the preview on cancel, lost
  pointer capture and unmount, and computes the commit from the current scene, never a pose captured
  at drag start (hard rule 6).
- Connect helpers resolve the target once and fail visibly if it is gone; they never fall back to a
  different object.

## Then

Move kanban, org, workshop, architecture and flow onto these primitives, and fix
RV34-ARCH-01 to 06 through them. Each primitive has unit tests covering every failure mode in the
three reports; each plugin keeps its e2e passing.
