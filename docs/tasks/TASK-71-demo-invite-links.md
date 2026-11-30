# TASK-71: share a shared board by role link or QR code from the demo (B-01)

Write directories: `apps/demo/src/` and `apps/demo/e2e/` (the shared-server suite). Do not edit
`apps/server` or `packages/*`; report a server or contract gap with the exact request and response.
Delete your scratch copy when the report is written. Never check out, restore or stash any file.
OpenCode is editing `apps/server` for S4.

Read: `docs/specs/acceptance.md` B-01 ("create a room and a role link, open it on a phone by URL or
QR code ... The phone joins with the role of the link"); `docs/specs/product.md` roles and sharing;
`packages/model/src/http.ts` invite and member operations and bodies (TASK-66), and
`apps/server/README.md`; `apps/demo/src/shared-board.tsx` and `shared-server-api.ts` (TASK-65);
`docs/design/design-system.md` and `screens.md` for share dialogs, the Copy table and copy rules.

## Behaviour

- An owner of a shared board opens "Share": choose a role (editor, commenter, viewer) and an expiry,
  create the invite, and see a link and a QR code for it, with Copy. The secret is only in that
  link, never logged or stored by the demo beyond the dialog.
- Opening the link signs in (demo identity chooser), redeems the invite, and opens the board with
  the granted role. An expired, revoked or used-up link shows a clear message, not a blank page.
- The owner sees the members list with roles, can change a role or remove a member, and the
  affected member's view updates at once (read-only, or closed for removal).
- Phone layout at 390 × 844, 44 × 44 targets, accessible names starting with visible text.

## Tests

Shared-server Playwright with the real server: owner creates an editor link, a second browser opens
it and edits; a viewer link cannot edit; demoting the editor turns their view read-only without a
reload; removing them closes their session; an expired link shows its message. QR content equals
the link. Axe scan of the Share dialog. List new strings.

## Report

`docs/tasks/reports/TASK-71-codex.md`, Prettier-formatted, with scoped done-check output and the
shared-server suite result. Physical-device QR scanning is not verified.
