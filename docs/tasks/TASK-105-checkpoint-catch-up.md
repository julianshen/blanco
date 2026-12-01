# TASK-105: checkpoint-aware catch-up for oversized normalized commits (R-11, TASK-103 follow-up)

TASK-103 (`8fd8e0a`) left one part of R-11 open (see its report, "Oversized recovery deferred",
and the order-key bullet in DISPOSITION "Parked with the backend"): the server refuses a
normalized commit over the 512 KiB frame limit, and an incremental reconnect across a commit
over the client's replay budget can receive the expanded commit first. TASK-104 (`0f09ee6`) has
landed, so `apps/server/src/ws.ts` is free. Build on your disposable-copy candidate.

## Work

1. Catch-up identifies commits beyond either replay budget (op count or frame bytes) after the
   client's watermark, fetches the verified checkpoint at or after the last such sequence, and
   sends `reset`, the remaining tail and `ready`.
2. The live publisher accepts over-limit normalized commits: the commit is one atomic durable
   step, live members get the checkpoint `reset` and `ready`, the submitter still gets its
   original `ack`.
3. Remove the `TOO_LARGE` refusal that stood in for this, and close the order-key bullet in
   DISPOSITION with evidence. R-11 stays `provisional`.
4. Keep the R-26 close-code behaviour from TASK-104 intact.

Write: `apps/server/src` (new tests named `order-key-catch-up*.test.ts`; extend
`order-key.test.ts` only where its `TOO_LARGE` expectation changes), `docs/reviews/DISPOSITION.md`
(the order-key bullet only). Never check out, restore or stash any file.

## Tests (cite R-11, arch p18)

- The 120-child and 3,200-child rebalance cases: one durable commit each; live peers get
  `reset` and `ready`; the submitter gets its `ack`; a reconnect from an older same-epoch
  watermark gets the checkpoint, the tail and `ready`, and never the oversized commit frame.
- A reconnect whose watermark is after the oversized commit gets ordinary incremental catch-up.
- Mutations: send the oversized commit as a frame on catch-up; pick a checkpoint before the
  oversized commit; drop the submitter's ack. Each must fail a test.

`VITEST_MAX_WORKERS=3 npm run check` and the shared browser suite (other ports, say so).

## Report

`docs/tasks/reports/TASK-105-codex.md`, Prettier-formatted.
