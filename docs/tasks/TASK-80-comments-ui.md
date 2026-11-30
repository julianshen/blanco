# TASK-80: comment threads in the shared board UI (collab.comments, B-02, A-05)

The server serves threads and comments (TASK-79, `e6f4388`). This task gives users pins and a thread
panel on a shared board. Feature `collab.comments` in `.claude/feature-map.yaml`.

Write directories: `apps/demo/src/` and a new shared-server Playwright file
`apps/demo/e2e/shared-comments.test.ts` (use the shared-server config and fixture; do not edit
`shared-server.test.ts`). If the shared client's `ResourcePort` needs a change, it is
`packages/shared-client/src` only; do not change public `@blanco/session` types without reporting
first. OpenCode is in `tools/perf/`: stay out. Never check out, restore or stash any file. Delete
scratch copies when done.

Read: `docs/design/screens.md` `collab.comments`, the "Commenter role" row ("Comment only" chip;
editing tools exit, Comment stays) and the phone notes; `docs/design/design-system.md` (tokens from
`@blanco/theme`, Copy table); `docs/specs/product.md` "Roles" and the bullets under it; the TASK-79
bodies in `packages/model/src/http.ts` and `contracts-draft/schemas/http.schema.json`;
`packages/shared-client/src/shared-adapter.ts` `resources` (calls by operation id, `subscribe` for
`resource.changed`); the presence UI (TASK-45) for how overlays follow the camera. CLAUDE.md hard
rules 3, 4, 7, 12.

## Behaviour

- A Comment tool: click the canvas or an object (or a part) to place a pin and write the first
  comment. Pins are drawn over the canvas, follow their object as it moves and the camera as it
  pans, and are never part of an export (product p6).
- Thread panel: comments in order, a reply box, Resolve or Reopen shown only when the role allows
  (commenters: own threads), Edit and Delete in an overflow menu on the viewer's own comments only.
  Viewers read only. A thread whose target is gone stays listed, marked "Object deleted", at its
  last position.
- Refetch on `resource.changed` and after reconnect; no polling. Inputs keyed by thread and comment
  id, never remounted by a refetch while the user is typing (hard rule 7).
- Phone: Comment under More; tap to place; the thread opens in the bottom sheet with the reply box
  above the keyboard and Resolve or Reopen in the sheet header; 44 × 44 targets (hard rule 12).
  Accessible names start with the visible text.

## Tests

Shared-server Playwright, real server, desktop and phone viewports: Ian places a pin on a card and
Yuki sees it and replies live; the pin follows the card when Ian moves it; a commenter resolves
their own thread and has no Resolve on Ian's; a viewer sees threads with no reply box; deleting the
card leaves the thread marked "Object deleted"; an exported PNG or SVG contains no pin; axe passes
on the panel. Add the strings to the report. Runtime-verify with screenshots of desktop and phone.

## Report

`docs/tasks/reports/TASK-80-codex.md`, Prettier-formatted, with `npm run check`, the new suite's
output and screenshot paths. State that physical devices are not verified.
