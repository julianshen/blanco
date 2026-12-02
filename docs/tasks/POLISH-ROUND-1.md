# Polish round 1: apply Design guideline v2 (R-29)

Starts after bug round 1 passes its hands-on re-review (`docs/tasks/BUG-ROUND-1.md`). The
source of truth is `docs/design/proposals/guideline-v2-merged.md` (accepted 2026-12-03, R-29,
including its three section-9 relaxations). Follow its section 8 implementation order and its
acceptance gates; each step is one task, one commit, with desktop and phone screenshots and a
browser test that drives real input.

| Task     | Guideline sections                                                                                                                                                                                                                                   | Replaces  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| TASK-130 | §2 tokens and contrast pairs into `tokens.json` and `design-system.md`, regression checks (font weight cap, raw form-control ban, contrast pair per new colour)                                                                                      | —         |
| TASK-131 | §3 canvas objects: paper stickies with shadows gated to full detail, selection halo, flanks and handles, frames with outside titles and `border.strong`, connectors and pen hit bands, grid major/minor with thinning, 10,000-object frame-time gate | TASK-125  |
| TASK-132 | §4 chrome: zones and placement order, board pill, dock with underline, selection bar, colour picker grid, inspector (cards only, Details, stays closed), outline, dark toasts, empty state, export dialog, shortcut sheet, 36 px desktop menu rows   | TASK-124b |
| TASK-133 | §5 phone and tablet, §6 motion with reduced motion, presence colours from `presence.2`                                                                                                                                                               | —         |
| Review   | A fresh hands-on reviewer re-scores against Miro and FigJam                                                                                                                                                                                          | —         |
