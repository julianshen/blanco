# TASK-89 Workshop vote compensation

Workshop history now uses the accepted vote or retraction effect. The rule checks that the
public contribution and the private budget move by the same delta. The authority keeps the
intent and the per-round, per-candidate, per-actor writer in the existing restricted
`plugin_private_state` table, scoped by board and epoch. The intent records the Workshop
rules version. No schema, HTTP, or wire changes were needed.

Undo and Redo run the inverse command through the normal transaction pipeline under the room
lock. The current rules, role, epoch, deadline, contribution writer, and budget apply.
The public vote map and private budget commit together with the receipt and history heads.
A missing or rebound candidate, superseded contribution, closed or expired round, or exhausted
budget produces a public skip reason and no vote or budget change.

An all-vote batch is compensated in reverse order as one transaction. A mixed private-writing
transaction keeps the existing history policy and clears Redo without entering Undo. Its
Workshop contributions still update their writers so older targets stay protected. Intent
records follow the current Undo and Redo stack retention. A named restore starts with empty
heads and private state in the new epoch and leaves the restored round closed.

## Verification

- R-25, U-02, R-19, and C-04 cover the last-point round trip, retractions, independent
  contributions, same-account tab races, and the current budget and deadline.
- The recovery cases check closure in both directions, candidate removal and rebinding,
  live demotion, named restore, and the unchanged policy for unrelated private commands.
- Both process-kill tests exercise Undo before or after persistence. They inspect the durable
  vote map, ledger, receipt and history heads before restart and after replaying the same ID.
- The public-output test reads the HTTP board, history, checkpoint and activity responses and
  scans live and catch-up socket frames for the ledger key, unique budget values and stored
  intent. Public ops retain the normal Workshop vote map.

The first test failed before implementation because the vote left the previous edit as
the Undo target. The closed-round rule test also failed before the shared round transition
guard because an ordinary field change could reopen a closed round.

### Mutations

Each change was applied alone in a disposable copy. All four targeted tests passed with
the guards in place. Each mutation produced one assertion failure and exit code 1.

| Mutation                                             | Targeted test selector for `npm run test -- apps/server/src/recovery.test.ts -t` | Expected failure                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Bypass the closed-round check in the Workshop rule   | `closed round skips both directions`                                             | Undo applies instead of reporting the closed-round skip.             |
| Ignore a mismatched contribution writer              | `rejects a newer writer`                                                         | Undo applies over a newer vote instead of skipping.                  |
| Publish the private writes as the commit description | `metadata and ledger are absent`                                                 | The serialized public output contains the budget ledger key.         |
| Ignore the stored Workshop rules version             | `older rules version`                                                            | Undo applies instead of reporting “The vote could not be reapplied”. |

The R-25/R-19 rules-version regression commits a vote, then restarts the authority on the
same database with Workshop version `2.0.0`. Only the Workshop version changes. With the
guard in place, Undo returns `noop` with “The vote could not be reapplied”, preserving the
public tally and private budget. The same test failed after removing only
`rulesVersion !== intent.rulesVersion ||` in the disposable copy. The mutated authority
acknowledged Undo as `applied` and returned no skipped fields.

```text
$ npm run test -- apps/server/src/recovery.test.ts -t 'older rules version'
Unmodified: 1 passed | 35 skipped (36)
Mutated:    1 failed | 35 skipped (36), exit code 1

$ VITEST_MAX_WORKERS=3 npm run test -- apps/server/src plugins/workshop
Test Files  14 passed (14)
     Tests  157 passed (157)
```

### Browser fixture

The shared browser fixture uses the real Workshop surface, phone tools, shared adapter and
authority. It supplies the existing optional voting capability to the Workshop view because
the stock demo host does not expose shared Workshop rounds. The browser's requests, receipts,
history and rules run through the normal service.

The desktop journey spent the last point, undid the vote, spent the point on another idea and
showed “Nothing was undone. Vote · Voting round is closed” after the facilitator closed the
round. The phone journey used More → Undo and displayed the same reason in the existing
feedback toast. It verified the authoritative `noop` ack and that the closed round kept its
vote and spent point.

At `b8f43ee`, before TASK-89, desktop Board Chrome already formatted acknowledged no-op and
partial undo or redo outcomes. The phone More menu only surfaced rejected receipts. The
approved React follow-up shares the desktop formatter with the phone and renders acknowledged
skips in the existing themed toast. More and Undo use the existing `@blanco/theme` touch
target, and the browser test checked that both buttons measure at least 44 × 44 CSS px.
The new React regression checks a no-op Undo and a partial Redo, then verifies that an
applied Undo clears the toast.

Chromium evidence covers vote Undo and the closed-round skip on desktop and emulated phone.
Physical devices were not verified.

- `/private/tmp/blanco-task89-evidence/workshop-desktop-vote-undo.png`
- `/private/tmp/blanco-task89-evidence/workshop-desktop-closed-skip.png`
- `/private/tmp/blanco-task89-evidence/workshop-phone-vote-undo.png`
- `/private/tmp/blanco-task89-evidence/workshop-phone-closed-skip.png`

### Gate output

```text
$ VITEST_MAX_WORKERS=3 npm run check
Prettier, ESLint and workspace typecheck passed.
Test Files  106 passed (106)
     Tests  1298 passed (1298)

$ npm run test -- apps/server/src/crash.test.ts -t 'keeps vote compensation'
Tests  2 passed | 4 skipped (6)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task89-shared-results
28 passed, 1 failed (2.3m)

$ npm run e2e:shared -w apps/demo -- -g 'TASK-89 R-25' --output /tmp/blanco-task89-browser-proof
1 failed. Phone closed-round ack assertion passed. The skip text was absent.

$ npm run test -- packages/react/src/phone.test.tsx -t 'announce skipped fields'
Before phone feedback: 1 failed. The phone feedback status was absent.

$ npm run test -- packages/react/src/phone.test.tsx packages/react/src/chrome.test.tsx
After phone feedback: 14 passed.

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task89-default-results
183 passed (2.0m)

$ npm run e2e:offline -w apps/demo -- --output /tmp/blanco-task89-offline-results
3 passed (3.6s)
```

Ports 4173 and 4174 were occupied. The default and offline suites used ports 4203 and 4204
in the disposable copy, with the port substitutions limited to that copy's Playwright configs.

### Gate output after the phone fix

```text
$ VITEST_MAX_WORKERS=3 npm run check
Prettier, ESLint and workspace typecheck passed.
Test Files  106 passed (106)
     Tests  1299 passed (1299)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task89-phone-shared-results
29 passed (2.1m)

$ npm run e2e:shared -w apps/demo -- -g 'TASK-89 R-25' --output /tmp/blanco-task89-phone-proof-results
1 passed (8.6s), including both 44px tap-target checks and the phone screenshot.

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task89-phone-default-results
183 passed (2.0m)

$ npm run e2e:offline -w apps/demo -- --output /tmp/blanco-task89-phone-offline-results
3 passed (4.7s)
```

## Review rework

1. **U-02 closure.** A closed round stays closed in either practice mode. The authority test
   repeats the review's three field changes: set `localPractice` true, try to reopen, then set
   `localPractice` false. The reopen is rejected and the subsequent vote is refused with
   “Voting round is closed”. Rule tests also check a mode change and reopen in one transaction
   from both kinds of closed round.
2. **R-25 and R-19 local practice.** The accepted effect records a contribution delta with zero
   budget writes. Local-practice budget checks use the current public tally. The server test
   verifies that vote, Undo, and Redo update the tally through compensation and leave the budget
   ledger absent. A Workshop vote cannot enter generic history through its raw public inverse.
3. **U-02 closure and history.** An accepted close clears Redo and stays out of Undo. The
   regression creates a Redo target before closing and checks that `GET /history/me`
   still offers the previous Undo target and reports empty Redo.
4. **R-25 mixed write.** The test votes for A, undoes A, then votes for B in a transaction
   with a structural edit. Redo empties and the private contribution writer points to the
   mixed B transaction.
5. **R-25 retention.** The first intent still exists at 100 entries and disappears when a
   later edit pushes it out. A separate intent on Redo disappears when a later edit clears Redo.
   Both assertions read the persisted private state through the storage port.

The first authority run produced three failures and two passes. The final vote in case 1 was
accepted, practice Undo in case 2 returned `noop`, and case 3 advertised the close as Undo.
Cases 4 and 5 already passed. They required test coverage.

The two closing mutations ran one at a time in a disposable copy. Both targeted tests passed
with the guards intact. Restoring the previous local-practice exemption made case 1 accept
the final vote. Removing the close eligibility guard made case 3 advertise
`irreversible-close` as the Undo target. Each mutation exited with one assertion failure.

```text
$ npm run test -- apps/server/src/recovery.test.ts -t 'TASK89 review'
Before the fixes: 3 failed | 2 passed | 36 skipped (41)

$ npm run test -- apps/server/src/recovery.test.ts plugins/workshop/src/rules/rules.test.ts -t 'TASK89 review|changing practice mode|local practice uses'
After the fixes: 8 passed | 46 skipped (54)

$ npm run test -- apps/server/src/recovery.test.ts -t 'TASK89 review 1|TASK89 review 3'
Unmodified: 2 passed | 39 skipped (41)

$ npm run test -- apps/server/src/recovery.test.ts -t 'TASK89 review 1'
Reopen mutation: 1 failed | 40 skipped (41), exit code 1

$ npm run test -- apps/server/src/recovery.test.ts -t 'TASK89 review 3'
Close history mutation: 1 failed | 40 skipped (41), exit code 1

$ VITEST_MAX_WORKERS=3 npm run check
Prettier, ESLint and workspace typecheck passed.
Test Files  106 passed (106)
     Tests  1306 passed (1306)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task89-rework-shared-results
29 passed (2.1m)
```

This rework changed server code, Workshop rules, their tests, and this report. The default
and offline browser results above are from the earlier phone follow-up.
