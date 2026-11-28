# TASK-18: tab ownership with Web Locks, so a reload is not read-only

Write directories: `packages/local/src/` (not `store.ts`) and `apps/demo/src/` (remove the
lease-expiry workaround from TASK-16 and use the new option).

Problem (TASK-16 report, contract problem 2): on reload the new page opens before the old page's
asynchronous lease release has committed, finds an unexpired lease and opens read-only. D-03
("reopen") then fails for an ordinary reload.

Read: `docs/specs/architecture.md` "Local storage" (one writer tab, fencing tokens, takeover after
expiry, second tab read-only with "Create copy"); `packages/local/src/adapter.ts`, `backend.ts`,
`idb-backend.ts`; `docs/tasks/reports/TASK-16-codex.md`.

## Design (coordinator decision)

The browser's Web Locks API (`navigator.locks`) releases a lock when its page goes away, even on a
crash or a closed tab. Use it as proof that the previous writer is gone; keep the IndexedDB lease
and fencing token as the authority for writes (arch p12).

- New optional adapter option `ownership?: TabOwnership` `[draft]`:
  ```ts
  export interface TabOwnership {
    /** Resolves once this tab holds the board's lock, or null if another live tab holds it. */
    claim(boardId: Id, options: { readonly wait: boolean }): Promise<{ release(): void } | null>;
  }
  export function webLocksOwnership(locks: LockManager): TabOwnership;
  ```
- On open with `ownership`: try `claim` without waiting. If it succeeds, take the IndexedDB lease
  even if an unexpired one exists, with `token + 1` (the holder is gone, or it would still hold
  the lock). If it fails, another live tab is the writer: open read-only as now.
- A reload: the old page's lock is released as the page unloads, so the new page claims it. Allow
  `claim` to wait up to 2 seconds `[draft]` for exactly this case, then give up and open
  read-only.
- Without `ownership` (tests, other hosts) behaviour is unchanged.
- `close` and dispose release the lock. Fencing is unchanged: a stale writer still fails on its
  next write because the token moved.
- The demo passes `webLocksOwnership(navigator.locks)` when `navigator.locks` exists, and
  removes its workaround.

## Tests

- Unit (memory and fake IndexedDB backends with a fake `TabOwnership`): claim succeeds and the
  lease is unexpired → takeover with a higher token; claim fails → read-only; the old adapter's
  next write fails with `UNAVAILABLE` and rolls back (fencing still works).
- Playwright (`apps/demo/e2e/`): edit, `page.reload()`, the board opens writable and shows the
  edit (D-03); a second tab on the same board opens read-only while the first is open, and becomes
  writable after the first tab closes and the second reloads.
