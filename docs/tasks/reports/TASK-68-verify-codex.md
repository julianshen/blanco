# TASK-68 verification

## Verdict

**Fail.** A request queued as an owner can still create an invite after demotion, and a
redemption queued before expiry can grant membership after expiry. Two receipt paths also
violate the drafted replay semantics. The existing 213 server and contract tests passed.

## Done-check output

Ran the tests against a snapshot of the uncommitted implementation in a temporary copy outside
the checkout. The probes and mutations were written only there.

```text
$ npx --no-install vitest run apps/server contracts-draft/verify.test.ts --no-color
Test Files  6 passed (6)
     Tests  213 passed (213)

$ npx --no-install vitest run apps/server/src/task68-probe.test.ts --no-color
Test Files  1 failed (1)
     Tests  4 failed | 1 passed (5)

$ npm run typecheck -w @blanco/server
> tsc --noEmit -p tsconfig.json
(exit 0)

$ npx --no-install eslint apps/server --max-warnings 0
(exit 0)

$ npx --no-install prettier --check apps/server contracts-draft/examples/scene.json
All matched files use Prettier code style!
```

## Invariant coverage

The names below are from `apps/server/src/invites.test.ts`. The independent probes drove the
real HTTP handler and PGlite storage. The two queue probes held the room through a test-side
storage subclass while the concurrent request arrived.

| Invariant                                                                        | Test and observation                                                                                                                                                                                                                                                                                                                                                                      | Can it fail?                                                                                                                 |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Owner-only invite operations and member visibility                               | “TASK-68: owner creates, lists and replays an invite without exposing its secret” (line 114), “TASK-68: revoking is owner-only and repeat revocations keep the original time” (308), and “TASK-68: listMembers requires membership and returns viewer-readable descriptions” (450).                                                                                                       | The list authorization mutant failed. The queued owner mutation remains a gap, TASK68-01.                                    |
| HMAC secret stays confined to the create response                                | “TASK-68: owner creates, lists and replays an invite without exposing its secret” (114) and “TASK-68: expired, revoked and exhausted invites are not redeemable” (224). The independent disk-backed probe checked the HMAC, stored SHA-256, receipt bodies, list/revoke/redeem and error responses, and stdout/stderr. It also confirmed the same secret after restart with the same key. | The listing leak and replay secret mutants failed. Replay after expiry remains a gap, TASK68-03.                             |
| Redemption validates limits under the room lock and increments ACL revision once | “TASK-68: redeeming grants the role, increments acl_rev and refuses a second membership” (176) and “TASK-68: expired, revoked and exhausted invites are not redeemable” (224). In the new probe, competing actors for the final use returned 200 and 404 with one ACL increment.                                                                                                          | Expiry, revocation, use-limit and ACL mutants failed. The stale-clock and changed-body probes found TASK68-02 and TASK68-04. |
| Keep at least one owner. Demotion and removal take effect on connected sockets.  | “TASK-68: member role changes notify open sockets and keep an owner” (355) uses real WebSockets. It checks last-owner demote/remove refusal, the live role notification, write denial, removal notification and close with 1008, and access denied after removal.                                                                                                                         | The last-owner, role-event and disconnect mutants failed.                                                                    |
| CORS allows the exact configured Origin and refuses others                       | “TASK-68: CORS answers allowed preflights and refuses others” (477). The independent probe also refused a same-prefix hostname, wrong port and `null` on both GET and OPTIONS. It checked permission for the configured origin to send the auth, content type, and idempotency headers.                                                                                                   | A wildcard preflight response failed the regression. Live browser coverage is recorded separately under TASK-65.             |
| TR-46 conforms to current Kanban rules                                           | “TASK-68: the TR-46 fixture uses the current Kanban fields and is accepted” (515) loads the actual JSON and submits its records through server rules. The contract suite passes. The fixture diff adds the current fields and preserves the IDs and texts.                                                                                                                                | Removing both fields failed the regression.                                                                                  |
| Startup requires the invite HMAC key                                             | “TASK-68: INVITE_SECRET_KEY is required at startup” (544).                                                                                                                                                                                                                                                                                                                                | It asserts the config failure occurs before traffic.                                                                         |

## Mutants

Ran `npx --no-install vitest run apps/server/src/invites.test.ts -t '<name prefix>' --no-color`
for each mutation alone in the copy.

| Change                                                     | Outcome                                                                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Drop the owner check from `listInvites`.                   | Killed. Editor list expected 403 and received 200.                                                           |
| Include the derived secret in the invite list projection.  | Killed. The body contained the test secret, omitted here.                                                    |
| Derive the create response secret from a new ID each time. | Killed. Replay returned a different synthetic secret.                                                        |
| Drop the expiry check in the redemption transaction.       | Killed. Expired redemption expected 404 and received 200.                                                    |
| Drop the revoked check.                                    | Killed. Revoked invite expected 404 and received 200.                                                        |
| Drop the max-uses check.                                   | Killed. Exhausted invite expected 404 and received 503 because the storage constraint refused the increment. |
| Drop the ACL increment from redemption.                    | Killed. ACL revision expected 2 and stayed at 1.                                                             |
| Drop the last-owner guard from removal.                    | Killed. Removing the only owner expected 422 and received 200.                                               |
| Drop the role-change publication.                          | Killed. The test waited for `role.changed` and timed out after 5000 ms.                                      |
| Drop the socket close on member removal.                   | Killed. The test received the removal notification but timed out waiting for the disconnect.                 |
| Return `*` on preflight.                                   | Killed. Expected `http://allowed.example` and received `*`.                                                  |
| Strip `deadline` and `checklist` from the fixture.         | Killed. The fixture assertion found the missing deadline field.                                              |

## Defects

### TASK68-01 · High · Queued owner mutation survives demotion

`apps/server/src/http.ts:827` authorizes invite creation before taking the room lock at
line 867. The same pre-lock authorization pattern exists for invite revocation
(line 925), role change (1063), and membership removal (1147).

Create a two-owner board. Hold Ian's PATCH demoting Yuki to viewer at the storage call while the
room lock is held. Submit a create-invite POST as Yuki and wait for its preliminary
membership lookup. Release the PATCH, then await both requests. The demotion returns 200 and
Yuki's POST returns 201 with an invite. The expected response is 403 with no invite created.

Recheck the current owner's membership inside each mutation's room lock, including before an
idempotent replay. Add a queued-demotion regression to the HTTP suite.

### TASK68-02 · High · Redemption uses a timestamp sampled before the room lock

`apps/server/src/http.ts:984` captures the time before entering the lock. Storage compares
expiry with that value in `apps/server/src/storage.ts:921`.

Create a short-lived invite with the manual test clock. Hold the lock with a role change,
start a redemption, and advance the clock to the exact expiry after its secret lookup and
before releasing the lock. The new redemption returns 200 and grants membership. The expected
response is 404 with no use consumed or membership created.

Read the clock inside the lock on the new-redemption path and pass it to the storage transaction.

### TASK68-03 · Medium · Accepted create cannot replay after expiry

`apps/server/src/http.ts:854` validates future expiry before checking for an existing receipt
at line 868. A successful first create returns 201. Advancing to expiry and repeating the same
body with the same actor and key returns 400 instead of 201 with the original secret. No
redemption is involved.

After checking current owner authorization, resolve any matching receipt first. Apply the
future-expiry rule when creating a new invite. A matching receipt should replay the response
without extending expiry or creating another invite.

### TASK68-04 · Medium · Changed redemption body can bypass ID_REUSE

`apps/server/src/http.ts:976` looks up the submitted secret before checking the actor's
redemption receipt at line 986. Redeem a valid invite successfully, then repeat using the same
actor and key with a different well-formed secret that identifies no invite. The handler returns 404. The drafted operation requires 409 `ID_REUSE` when the key was used with a different body.

Check the receipt digest for the authenticated actor before looking up the submitted secret.
Keep the in-lock check for concurrent new attempts, and preserve the existing replay
authorization and no-second-use guarantees.

## Rule violations

The four behavioral violations above are the findings. The changed implementation files are
within the brief's scope. There are no dependency, public package declaration or frame schema
changes attributable to TASK-68. The ACL bus is instance-owned production wiring, and the
probe's storage decorators stayed in the copy.

## Not checked

Production HTTPS/WSS, HMAC key rotation, simultaneous service processes against one database
and external infrastructure logs were outside this verification.

## Re-verify (coordinator)

Codex's re-verify session was stopped by its model's content filter, so the coordinator re-verified
the four fixes as a non-author. In a clean copy of the working tree, each fix in
`apps/server/src/http.ts` was reverted alone and its regression run:

| Finding   | Revert                                                       | Result                                                       |
| --------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| TASK68-01 | Skip the in-lock `authorizeOwner` on create-invite           | `TASK68-01: a queued create-invite rechecks…` fails          |
| TASK68-02 | Read the redemption clock before the room lock               | `TASK68-02: a redemption queued across expiry…` fails        |
| TASK68-03 | Ignore a matching create receipt once the invite has expired | `TASK68-03: a matching create receipt replays…` fails        |
| TASK68-04 | Skip the receipt check before the secret lookup              | `TASK68-04: a changed redeem body under the same key…` fails |

With the file restored, `apps/server/src/invites.test.ts` passes 13 of 13 and repository lint is
clean. **Verdict: fixed.**
