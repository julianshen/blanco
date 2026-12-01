# TASK-103: authority order-key normalization and rebalance (R-11, OC-03, arch p5, p18)

DISPOSITION "Parked with the backend" lists authority order-key normalization. R-11 in
`docs/specs/revisions.md` says what the authority does with `node.place.order` and
`node.place.between`; read the whole R-11 entry first. `packages/model/src/order.ts` has
`keyBetween`, `compareOrder` and `isOrderKey`. Today nothing on the server uses them: the
authority accepts any well-formed key.

The backend is demo-grade (R-22), but hard rule 10 (the server revalidates everything) applies.

## Work

1. In the authority's submit path (`apps/server/src/submit.ts`, or a new module it calls), for
   every `node.place` (and `node.add` if it carries an order the same way; check
   `packages/model/src/wire.ts`):
   - accept the proposed key when it is free in the target parent and lies between the named
     `between` neighbours;
   - otherwise choose a key with `keyBetween` from the neighbours;
   - if a named neighbour is gone or has left the parent, place the node at the end;
   - if the gap is empty or the chosen key would exceed 32 characters, rebalance that parent's
     children in the same commit, server-expanded and not bound by the 100-op client limit;
   - write the result into the normalized ops of the commit, so every client learns the outcome
     from the commit, not from the ack.
2. Oversized commits: if the normalized commit would exceed the 512 KiB frame limit, follow
   R-11 (checkpoint at that seq, `reset` and `ready` to every member, the submitter still gets
   its `ack`). If that path is too large for this task, stop after step 1 and report exactly
   what is left, rather than building half of it.
3. Equal keys stay legal and sort by id; do not "fix" equal keys that clients already hold.
4. DISPOSITION: narrow or close the order-key bullet with evidence. R-11 stays `provisional`;
   do not change its status.

Write: `apps/server/src` (new tests named `order-key*.test.ts`), `packages/model/src/order.ts`
only if a helper is missing (with its own unit test), `docs/reviews/DISPOSITION.md` (that bullet
only). Do not touch `packages/shared-client`, `packages/editor`, `apps/demo` or
`docs/specs/sync-and-server.md`; OpenCode works in those in parallel (TASK-104). Never check
out, restore or stash any file.

## Tests (cite R-11, OC-03)

- A free key between the named neighbours is kept unchanged.
- Two clients both proposing the same key between the same neighbours: the second commit carries
  a different key strictly between them, and every client converges on the same order.
- A neighbour removed or moved: the node lands at the end of the parent.
- An exhausted gap or a key over 32 characters triggers a rebalance whose ops appear in the
  commit, and the relative order of all siblings is preserved.
- A rebalance of more than 100 children is accepted.
- Mutations: accept the proposed key unconditionally; skip the rebalance; rebalance in an order
  that does not preserve siblings. Each must fail a test.

`VITEST_MAX_WORKERS=3 npm run check` and the shared browser suite (ports 4173 and 4174 are busy:
run it in a disposable copy on other ports and say so).

## Report

`docs/tasks/reports/TASK-103-codex.md`, Prettier-formatted: behaviour as built, tests, mutation
results, what is left if step 2 was deferred.
