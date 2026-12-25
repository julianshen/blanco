# TASK-190 · Dismiss a failed shared photo

## Owner decision

**Observed.** On 2026-12-25 the owner chose client-only dismissal. On 2026-12-26 the owner included the lost insertion reproduced on `aa90e50`. The reproduction is committed separately at `6b65a46`. On base, simultaneous staging of one file issued two PUTs. The first stored readable bytes. The second returned a permanent refusal. The client reported failure, no image node, no outbox transaction and no draft, and allowed reload. See `concurrent-pick.log`.

## Asset ownership and recovery

**Observed in code and tests.** The shared port registers one reservation promise before asynchronous preview preparation. Concurrent picks share that preparation and PUT, and a subsequent pick reuses the ready result. The unchanged reproduction and two new client tests passed after `c836f27`. Both client tests failed beforehand in `red-sharing.log` (two reservations, and failed instead of ready).

**Inferred from the production server.** Yes, a second PUT can receive a permanent refusal after the first succeeds. In `apps/server/src/http.ts`, `putAssetContent` authenticates the request, looks up the board, and checks the current role before checking for already stored bytes. Demotion to viewer between requests can therefore return `PERMISSION_DENIED`. If authorization still holds and the content matches, repeating the PUT returns 204. The test injected the second response in the transport. It did not demote a user on a live server.

**Observed.** The local port counts staging owners and protects assets in the scene. The shared port now counts claims per session and asset ID and checks confirmed assets and pending or finalizing transactions before eviction. Last-owner dismissal removes the client upload record holding the original, preview, retry state and reload-barrier entry. An offline dismissal uses no transport call. A late PUT completion cannot publish readiness for an evicted record. Server-side reservations and stored bytes remain for server cleanup. The existing optional method signature and server contracts are unchanged.

**Observed.** A re-pick into one shared image insertion row releases the redundant staging claim. Dismiss insertion releases the row’s claim. Another ready notification after dismissal did not execute a second insertion. The shared-client test staged the same file concurrently for two consumers, dismissed one, retried using the remaining claim, then dismissed the last one. Removing the owner, outbox or attached check broke its respective test (`mutation-other-consumer.log`, `mutation-outbox.log`, `mutation-attached.log`). Removing the image re-pick release broke `mutation-repick-claim.log`.

**Observed.** The existing React recovery UI offered Retry photo and Dismiss photo when the port supported discard. Dismissing a retryable upload failure cleared the row and pending marker without executing an attachment. Removing the discard call failed `mutation-photo-release.log`. The five discard cases failed on the pre-Dismiss product in `red-dismiss-2.log`; the first red run (`red-dismiss.log`) also included fixture errors from resolving PUTs before their start, corrected before the second run.

## Browser evidence

**Observed.** In production preview, Rack and Fab each received two 503 responses on the shared photo PUT. Both actions were visible. Dismiss removed the row and Update reloaded the board, returning to Synced without another PUT. At 390 × 844 the test checked the Dismiss button was at least 44 × 44 CSS px. Desktop was 1440 × 900. The fixture opened the file chooser on desktop and set the test viewport before retry and dismissal. Each case saved `failed.png` and `dismissed.png` under `/tmp/blanco-task190-evidence/browser/`.

**Observed.** The first focused browser run passed both desktop cases. Both phone cases timed out during chooser setup after outline navigation (`browser1.log`). All four passed with the revised setup (`browser2.log`). The initial focused lint reported an unbound method assertion. An existence check resolved it (`focused-lint.log`, `lint2.log`). The final focused unit run passed 130 tests (`focused-final.log`).

## Release verification

**Observed.** The committed tree at `cade8c8168c4b74a18d11000abae68bb9b435f90` passed the following gates in order. Each log starts with that SHA. Each browser suite started after port 4173 became free and ran with zero retries.

| Gate            | Result                                                          | Log               |
| --------------- | --------------------------------------------------------------- | ----------------- |
| `npm run check` | Format, lint, typecheck and 1,942 unit tests passed (203 files) | `check.log`       |
| Default browser | 663 passed                                                      | `e2e.log`         |
| Shared browser  | 40 passed                                                       | `e2e:shared.log`  |
| Offline browser | 43 passed                                                       | `e2e:offline.log` |

**Not verified:** physical phones, real IME and screen readers. Evidence directory: `/tmp/blanco-task190-evidence/`.
