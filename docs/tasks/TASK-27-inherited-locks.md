# TASK-27: inherited locks and `core.node.setPose`

Write directories: `packages/model/src/` (apply), `packages/editor/src/` (not `contracts.ts`).

Read: `docs/specs/revisions.md` R-24, new bullet "Locks are inherited"; `packages/model/src/apply.ts`
and its tests; `packages/editor/src` object commands (move skips locked nodes).

1. **Model:** implement the R-24 bullet in `applyOps`: a node is locked if it or any ancestor is
   locked, judged on the scene as it stands before each operation. Reject changes to such a node,
   adding a child under it, and moving a node into or out of it, all with `RULE_VIOLATION`;
   `node.lock` on the node itself stays allowed. Update the TASK-03 test that allowed adding a child
   to a locked parent. Keep the inverse property test passing.
2. **Editor:** commands treat a node with a locked ancestor as locked (move skips and names it,
   availability explains). Add `core.node.setPose` `{ id, pose }` `[draft]`: one `node.place` keeping
   parent and order, unavailable for locked nodes and read-only views, `VALIDATION` for non-finite
   or non-positive sizes. Hosts such as the inspector use it for numeric x, y, w, h and rotation.

Tests: the verifier's RV25-04 reproduction through the real local adapter is rejected; a child
of a locked section cannot be moved, edited, removed or given a new child, and the section can
still be unlocked; setPose on an unlocked node is one transaction.
