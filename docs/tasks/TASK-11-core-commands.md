# TASK-11: core object commands in `packages/editor`

Write directory: `packages/editor/src/` (not `contracts.ts`). Starts after TASK-07 is accepted.

Read: `docs/specs/contracts.md` "Commands and the operations they produce" (the table of record
for this task); `docs/specs/product.md` "Editing" E-02 to E-06 and C-04; `docs/specs/architecture.md`
"Document model" (transforms, reparenting) and "Commands"; `packages/editor/src/contracts.ts`
including the coordinator's new `[draft]` additions listed below; `packages/rules/src/core/` and
`removal.ts`; `packages/geometry/src/index.ts`; `packages/model/src/order.ts`.

## Contract additions you implement (coordinator-written, already in the declarations)

- `CreateEditor` options gain `newId: () => Id`. The host supplies globally unique ids; the
  editor never generates its own. Update `createEditor` and every existing test.
- `CommandContext.newId()`.
- `CommandOutcome.batch?: readonly Receipt[]`: every receipt when a command split into several
  transactions; `receipt` is the last one.
- `CommandDefinition.estimate?(context, input)`: `{ transactions, operations }`, for previewing an
  oversized action (arch p24 "preview the batch count and undo scope").
- `SubmitOptions.undoGroup?: string` in `@blanco/session`: transactions with one group id are
  undone together.

## Commands

Implement every row of the contracts.md table from `core.node.create` to
`core.template.insert`, except `core.asset.insert` and `core.text.edit` (later tasks) and
`core.history.*`. Built-ins register through the same registry as plugins (product p11).
Each write command: validate input (`VALIDATION`), check `availability`, build ops, call
`session.submit` once with a readable `description` (P-03), and return the receipt and affected
ids. Order keys come from `keyBetween` (R-11).

Rules the table leaves open, decided here (`[draft]` unless cited):

- **create:** uses the shape's `defaults()` merged with the input; the new node goes last among
  its siblings in the current group (`groupPath`), and becomes the selection.
- **move:** `delta` is in world units. For a node under a rotated parent, convert the delta to the
  parent's local frame (arch p5). Locked nodes are skipped and named in the outcome; if all are
  locked the command is unavailable with a reason (E-02 "Locked objects can be inspected").
- **delete:** `removalOps` order, descendants included. Edge dispositions are left to the
  pipeline. Removes the ids from the selection.
- **duplicate:** new ids for every copied node and edge; internal references remapped; an edge
  endpoint bound outside the copied set becomes a point endpoint at its fallback (E-06); offset
  by 16 world units; the copies become the selection.
- **group.create:** a `core.group` whose pose is the union of the children's world bounds;
  children are reparented preserving world placement (geometry `reparentPose`) and keep their
  relative order. Unavailable for fewer than two ids, or for ids with different parents.
- **group.dissolve:** children move to the group's parent preserving world placement and take
  the group's place in the order; the group is removed.
- **arrange.align / distribute:** modes `left | center | right | top | middle | bottom` and
  `horizontal | vertical`, on world bounds.
- **arrange.order:** `front | back | forward | backward` among siblings, by new order keys.
- **lock.set**, **edge.connect** (default type `core.connector`, `route: "straight"`),
  **edge.delete**, **field.set / unset** as in the table.
- **paste.stickies:** one `core.sticky` per non-empty line (E-03 "One sticky per line"), laid out
  in a grid. **template.insert:** input is a scene fragment `{ nodes, edges }`; ids remapped as in
  duplicate; placed with its bounds' top-left at `position`.
- **Oversized actions (arch p24):** when a command would produce more than
  `LIMITS.opsPerTransaction` operations, it splits into several transactions of at most that
  many, each `dependsOn` the previous, all with one `undoGroup`, and returns `batch`. Parents are
  always added before children and edges after their targets. `estimate` returns the counts
  without submitting.

## Invariants and tests

Run commands against a fake session that applies ops through `runTransaction` with
`coreShapes` and `coreRules`, so every test also proves the server would accept the result.

- One command is one transaction (C-04), except an oversized one, which is a batch in one undo
  group whose transactions each stay within the limit.
- arch p5: group then dissolve leaves every child's four world corners within 1e-9 of the start,
  including inside a rotated parent.
- E-06: duplicating two connected nodes plus an edge to a third node yields one internal edge
  bound to the copies and one free endpoint.
- hard rule 5: no command identifies anything by array position; reordering the input ids does
  not change the resulting scene (except order keys where order is the point).
- E-02: move skips locked nodes and names them; a delta under a rotated parent lands at the right
  world position.
- R-11: order commands produce keys that sort as intended with `compareOrder`.
- Every write command is unavailable for a viewer, with a reason.
- `estimate` of a 250-line paste reports 3 transactions; executing it gives 3 receipts with one
  `undoGroup`.

## Review ruling (coordinator)

From `reports/TASK-11-codex.md`, contract problems 1 to 5. New declarations:
`CommandOutcome.skipped`, `CommandOutcome.incomplete` and `Editor.estimate`.

1. Report skipped ids in `skipped`; drop `ObjectCommandOutcome`.
2. Implement `Editor.estimate` for any registered command; keep `createObjectCommands` internal
   unless the editor index needs it.
3. A batch that fails after some transactions were accepted returns `ok: true` with those
   receipts in `batch` and the failure in `incomplete`.
4. Rejecting an action that cannot be split validly, before submitting anything: accepted
   (arch p24 "Reject an oversized all-or-nothing ... action").
5. Accepted.
