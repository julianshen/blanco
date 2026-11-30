# TASK-75 verification (coordinator)

Verdict: verified. The generator uses the real `.blanco` writer and is deterministic; the browser
case checks the imported scene canonically, the image by the pixel drawn at its centre, the unknown
`vendor.mystery` node and scene-level extra fields byte for byte, and the asset bytes by digest
after export and a second-profile import (hard rule 11).

Clean copy at `f737186` plus the six TASK-75 files: `npm run check` (100 files, 1237 tests),
`npm run e2e -w apps/demo` (178 passed, including the new case), `npm run e2e:offline` (3 passed),
all exit 0.

| Mutation                                                       | Result                                      |
| -------------------------------------------------------------- | ------------------------------------------- |
| Generator writes a different note text (committed file drifts) | `tools/fixtures/native-image.test.js` fails |
| Demo export drops the unknown plugin node                      | `native-image-fixture.test.ts` fails        |

Physical devices not verified.
