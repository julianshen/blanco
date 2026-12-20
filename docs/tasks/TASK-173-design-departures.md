# TASK-173: Start page and shared-board form follow the design system (R5-M)

Found while redrawing the shipped demo in Figma (`docs/design/screens.md#figma`). Two places in
the demo don't use the design system. This task changes styling only, not behaviour.

- **Base:** `main` at `efc39e7`. **Branch:** `task/173`. **Report:** `docs/tasks/reports/TASK-173-<agent>.md`.

## What to do

1. **Start page heading.**
   - `apps/demo/src/start.css` sizes the "Start a board" `h1` as `calc(var(--gallery-heading) * 1.4)`, which renders 28 px bold. No type token has that size.
   - Add a `display` type token to `docs/design/tokens.json`: 28 px, weight 600, line height 36 px, `source: "proposed"`. Run `node tools/design/generate-theme.mjs`.
   - Add the token to the type table in `docs/design/design-system.md`, used for page titles on the start page and the shared-board page.
   - Use the token for the start page `h1`, through the existing `--gallery-*` variables in `start-page.tsx`, and remove the `* 1.4`.
2. **Shared-board create form** (`apps/demo/src/shared-board.tsx`, the `<form>` near line 116, at `?shared=1`).
   - It renders browser-default controls:
     - a native `select` and text `input` with a black 1 px border;
     - a grey disabled button;
     - an underlined default-blue "Your boards" link.
   - Style it like the start page, reusing the `.gallery` styles and variables where they fit rather than copying values:
     - the page title uses the new `display` token;
     - labels use `bodyStrong` or `label` as the start page does;
     - the select and input use `border.control`, `radius.md`, a 40 px height on desktop and 44 px on phone, and the `input.phone` type size on phone;
     - "Create shared board" is a primary button, with the primary disabled state the start page uses;
     - "Your boards" is a link in `text.link`, like the start page's shared-board link.
   - Keep all markup roles, labels and strings unchanged.

Out of scope: the solid red "Delete board" confirm button. The design system doesn't specify a danger button, so leave it as is.

## Evidence

- Screenshots at 1440 × 900 and 390 × 844:
  - the start page;
  - the shared-board form, both empty and with a title typed.
- Before and after screenshots for each.
- Contrast: `npm test` passes, including `tools/design/contrast.test.js`.
- The existing shared-board and start-page browser tests pass unchanged.

## Rules

- Colours and sizes come only from `@blanco/theme`. The hard rules in `CLAUDE.md` apply.
- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts. Inline lint and type overrides are switched off.
- **friday is gone. Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t173 -b task/173 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco` itself, which other agents share;
  - delete only your own worktree.
- **Full gate:** `npm run check` and all three browser suites, with no retries.
  - Run a browser suite only when port 4173 is free, because the gate runs one at a time on the Mac. Stop your own servers afterwards.
  - Put the tested SHA at the top of each log.
- Commit on `task/173` only, and never push.

Reply `DONE task/173 <sha>` or `PARTIAL task/173 <sha>`.
