# TASK-67: every drag has a tested non-drag alternative (hard rule 12, conformance rule 12)

Tests only. Write a new `apps/demo/e2e/drag-alternatives.test.ts` (and a page under
`apps/demo/e2e/` if needed). Do not edit production code: when a drag has no non-drag alternative,
keep that failing case out of the tree and report it as a finding with its reproduction. Do not
touch `apps/demo/src`, `apps/demo/e2e/shared-server*` or `vite.config.mjs` (TASK-65 is under
verification). Never check out, restore or stash any file.

Read: CLAUDE.md hard rule 12 ("Every drag has a non-drag alternative except freehand drawing, and
every phone target is at least 44 × 44 CSS px"); `docs/specs/product.md` Q-02 and Q-06;
`docs/specs/conformance.md` section 12 (what is covered and what is partial);
`apps/demo/e2e/plugin-phone-conformance.test.ts` (the pattern); every tool and drag interaction in
`packages/editor`, `packages/konva`, `packages/react` and the nine plugins.

## Behaviour to prove

Inventory every drag in the product (move, resize, rotate, marquee select, connector creation and
endpoint reattachment, port connection, reorder in lists, Kanban column moves, Rack placement,
Fab placement, Sequence lifelines and events, Flow lanes, Org reporting lines, Table field
reorder and port links, pan and zoom). For each, at 390 × 844 and on desktop: perform the
non-drag alternative (keyboard, form, menu, "Move to", tap-tap) and assert it lands on the same
committed result as the drag in one transaction, with every target used measured at 44 × 44 CSS px
on phone. Freehand drawing is exempt.

## Report

`docs/tasks/reports/TASK-67-codex.md`, Prettier-formatted: the inventory table (drag, alternative,
test name or finding), scoped done-check output, and findings.
