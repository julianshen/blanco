# TASK-76 verification (coordinator)

Verdict: verified after the C01 and amended C02 rulings. OpenCode was on TASK-78, so the
coordinator verified.

- Contract: `CommitFrame.assets` and the `commit` frame schema changed together, with a
  `verify.test.ts` case. The server stores the resolved metadata on the commit row, so catch-up
  replay carries it. The client refuses a commit whose `asset.attach` has neither frame metadata nor
  an existing scene asset, before applying any text.
- `getAsset` takes `variant=preview|original` from the operation table (generated `openapi.json`).
  Both variants serve the stored original and both pass the `image` export-policy check until a
  distinct preview rendition exists (C02 amended, after the security review).

Clean copy at `796044c` plus the TASK-76 files: `npm run check` (101 files, 1253 tests),
`npm run e2e:shared` (21 passed), `npm run e2e` (178 passed), `npm run e2e:offline` (3 passed), all
exit 0. The first gate run failed only on two TASK-77 crash tests timing out under a load average
of 27; they pass alone and were given an explicit budget in `796044c`.

| Mutation                                        | Result                                                   |
| ----------------------------------------------- | -------------------------------------------------------- |
| Server omits `assets` on catch-up commit frames | `TASK76-C01: a reconnecting peer ...` fails; live passes |
| Client ignores `commit.assets`                  | Both `TASK76-C01` browser cases fail                     |

Codex's report lists 15 further mutations for the asset port and policy. Physical devices not
verified.
