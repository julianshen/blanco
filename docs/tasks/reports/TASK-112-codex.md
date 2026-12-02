# TASK-112 Whiteboard guide adoption

R-28 records the owner’s 2026-12-02 adoption of the Whiteboard UI Design Guide. R-27 A’s
desktop shell is superseded. Radix, Inter and Noto Sans TC, and Lucide remain under
R-27 B–D. The design system and screen states describe the floating workspace and dock,
tablet and phone layouts, selection style bar, retained right inspector and grid.
Search in Board outline and a board-actions menu from the pill are proposed placements
for existing actions. The [requirement index](../../specs/README.md) links the guide,
ruling and backlog.

Regenerated `packages/theme/src/tokens.ts` with `node tools/design/generate-theme.mjs`.
The desktop target is 40 px. The four guide type roles, grid dimensions and sticky defaults
are in the token source. Existing token names remain available. Grid dots reuse Blanco’s
`canvas.dot` and lines use the `border.subtle` neutral (`#e0dee9`). The grid marks are
decorative, so functional contrast pairs remain the same. The current backdrop still takes
its dimensions from the existing dot tokens until the grid work lands.

## Conflicts

The [guide backlog](../../specs/guide-backlog.md#conflicts-and-governing-rules) gives the source pages
and governing requirements for each item.

| Key  | Disposition                                                                                                                                        |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| K-01 | Keep Blanco’s palette and R-27 fonts. Use guide sizes and spacing.                                                                                 |
| K-02 | R-28 supersedes the desktop header. Product p7 retains the right card and plugin inspector alongside the selection bar.                            |
| K-03 | Keep source role, mode, save, member and document actions reachable. Preserve Q-03’s readable content view and Q-04’s focus order.                 |
| K-04 | Single-use Sticky keeps an explicit consecutive placement path under E-03. Pen can repeat strokes.                                                 |
| K-05 | Preserve IME ownership of Enter and Escape, stable input, field context and recoverable drafts. R-25 excludes shared standalone text undo.         |
| K-06 | Default to a neutral dotted canvas. Keep grid/snap personal, and Include grid explicit and policy-gated for PNG or SVG.                            |
| K-07 | The 40 px desktop default gives way to the 44 px minimum for phones. Retain the spec viewport matrix and add the guide’s widths.                   |
| K-08 | Preserve invite-only roles, server reauthorization and comment authorship rules if the invite and discussion UIs change.                           |
| K-09 | Save labels require confirmation. Undo offers use supported personal history and retain explanation of skips. R-25 defers shared deletion restore. |
| K-10 | Every drag except freehand retains an equivalent non-drag path. Previews stay out of history.                                                      |
| K-11 | Treat cursor, selection and remote caret as room-scoped presence. Keep preferences per person and respect reduced motion in Follow.                |
| K-12 | Preserve domain policy for endpoints, parents and styles, stable IDs and unknown plugin data.                                                      |
| K-13 | Keep world, object and part comment anchors, missing-target labels, private unread state and ordinary export exclusions.                           |
| K-14 | Keep “Add object” and “Choose example”. Add the first-sticky shortcut within the existing empty-state flow.                                        |

## Backlog size

| S   | M   | L   | Total |
| --- | --- | --- | ----- |
| 3   | 24  | 11  | 38    |

Each row cites guide pages, existing requirement IDs, affected packages and the expected
wire or storage impact. Existing capabilities are listed with evidence in a separate
section. The backlog IDs, conflict references and local links were checked.

## Verification

The isolated gate used `9c6d75e` plus the TASK-112 documentation and generated theme, with
the supplied guide present and the concurrent TASK-110 edits excluded. Running the theme
generator again produced the same bytes.

`VITEST_MAX_WORKERS=3 npm run check` exited 0. Formatting, lint and workspace type checks
passed. Vitest reported 124 files and 1,393 tests passed.

A Chromium run before the review follow-up passed both 44 × 44 cases in `ui-targets.test.ts`.
The 1100 px fine-pointer case measured 40 × 40 as specified by R-28 and failed its existing
32 × 32 assertion.

## Review follow-up

`apps/demo/e2e/ui-targets.test.ts` now imports `size` from the demo’s existing
`@blanco/theme` workspace dependency. The wide fine-pointer case uses `target.desktop`.
The narrow fine-pointer and wide coarse-pointer cases use `target.min`. The scan of
`apps/demo/e2e` and `packages/react/src` found no other literal 32 px target assertions.

`npm run e2e -w apps/demo -- ui-targets.test.ts` passed all three cases in 4.6 seconds
in a disposable copy on port 4292. ESLint passed for the edited file.
`VITEST_MAX_WORKERS=3 npm run check` also passed again with 1,393 tests across 124 files.

| Viewport | Pointer | Verified target |
| -------- | ------- | --------------- |
| 1100 px  | Fine    | 40 × 40 px      |
| 1023 px  | Fine    | 44 × 44 px      |
| 1100 px  | Coarse  | 44 × 44 px      |
