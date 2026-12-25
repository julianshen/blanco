# TASK-187 · Update message follow-ups

## Part A

**Observed.** On base `b8215c4`, dropping the shared connection after the 15 s deadline removed the named alert. The insertion still awaited a receipt. Commit `edd9020` keeps the pending row mounted with its name and receipt identity. It hides the row while offline and excludes it from the upload wait for a new Update. The existing offline durability test still passes. After a timeout, the alert can follow that same row through reconnect, confirmation or refusal.

**Observed.** Insert, photo and upload refusals all outlived their failed rows. Commit `95f24bf` makes the reload notice follow those failures until they clear or another insertion starts waiting. A failed insertion retried with a pending receipt now shows the waiting file name. Dismissing the last failed insertion clears the alert. Temporary-board refusals, storage errors and editing warnings retain their own handling.

**Observed regression evidence.** `a1-red.log` contains the disconnect failure on base. `a2-red.log` contains five failures with only A1 applied: local and shared Dismiss, photo refusal before and after timeout, and a failed upload whose retry marker clears. `exact-base.log` reproduces all six plus the reconnect/refusal/retry case on exact base product code with the new tests. The repaired focused tests passed (`a1-green.log`, `a2-green.log`, `units.log`).

## Part B · facts and owner options

**Observed**, before and after Part A, with two distinct file names and an independently controlled receipt and upload (`base-observations.log`, `part-b.log`, `browser3.log`):

- For a retryable failure of the second upload, the notice says “An image upload failed. Keep this tab open and retry the upload.” This held when the failure preceded the first receipt and when it followed that receipt. Chromium also showed Retry reservation. If the second upload was permanently refused, the picker showed “Store refused file”, but the reload alert said “The image was added. Try again.” Only the first file had been added.
- While the second reservation remained open, confirmation of the first insertion changed the alert to “Still waiting for a save or image upload. Keep this tab open and try again.” Closing the picker then produced “The image was added. Try again.” In Chromium, revoking board access unmounted the picker while the reload provider stayed mounted. The second request was still held when the success alert appeared. In a separate run, closing the picker before the first receipt cleared the alert and did not claim success. These probes did not request a second reload or demonstrate lost work.

**Options for the owner.** Name the confirmed file, for example “{name} was added. Try again.” Alternatively, when another file’s outcome is unknown, clear the general success alert. If its failure is known, say “{first} was added. {second} could not be uploaded.” Neither option is implemented. The two failing ambiguity tests are saved in [second-file.patch](TASK-187-deferred/second-file.patch); `deferred-red.log` records both failures. The observational probe source is under the evidence directory.

**Observed, offline confirmation.** On base, hiding the waiting row cleared the alert. Resolving the receipt while offline produced no new alert, including after reconnect. With A1, the row is hidden from the accessibility tree, but the existing reload alert still names the waiting file. The receipt changes that alert immediately to “The image was added. Try again.” Reconnecting leaves the text alone. These were DOM observations with a controlled receipt, not measurements of spoken output. **Inferred:** a screen reader can announce the changed alert while offline. The owner could retain that timing and copy, or defer the announcement until reconnection and use “{name} was added while you were offline.”

## Part C · verification

**Observed.** The dedicated single-insertion test fails when the “added” branch is removed (`added-mutation.log`). The two-file unit probes document message behaviour. The new shared-board Chromium test interrupts the socket before forwarding the insertion, holds the replacement connection, then lets the board process the resubmission. The waiting row disappears offline and returns on reconnect. The success alert follows the server’s acknowledgement. No sleep is used; the Playwright clock advances only the specified reload deadline.

**Observed.** The Dismiss journey checks that the Update alert disappears and captures it immediately before and after dismissal. The 390 × 844 and 1440 × 900 pairs are `dismiss-before-390.png`, `dismiss-after-390.png`, `dismiss-before-1440.png` and `dismiss-after-1440.png` under `/tmp/blanco-task187-evidence/`. The separate browser probes covered all three TASK-186 cases: an offline row, an unmounted picker and an unfinished second upload.

**Self-review (inferred from the diff).** The success branch still reads the positive receipt marker on the tracked row. A disconnect, access loss or dismissal cannot confirm an insertion. Only pending online uploads block the upload wait; an offline outbox edit still goes through the durability fence. Only errors raised by the upload check enter failed-row tracking. Part B made no product changes.

**Other runs observed.** One sandboxed probe setup could not write Vite’s temporary config (EPERM); it ran in the assigned worktree with permission. One sandboxed formatting command also could not write its source file; it was rerun with permission. The first browser invocation could not start Chromium’s Mach port and failed both cases before assertions (`browser.log`); the host runner passed both (`browser2.log`). Initial focused lint found a numeric interpolation and two unawaited socket closes. A second lint run found an empty mock callback. All were corrected; `lint-clean.log` is the clean run. Local demo typecheck passed. Intentional base, mutation and deferred failures are named above.

**Not verified:** physical phones, real IME and screen readers. Phone captures use Chromium viewport emulation.

## Full gate

**Observed.** The clean committed tree at `acf343ad83931456c35f73e31f071e8d25921729` passed all four gates on their first run. With the CI lint heap of 6144 MB, `npm run check` passed 1,916 tests in 203 files. The default browser suite passed 662/662, shared passed 40/40 and offline passed 37/37. The suites ran serially, with port 4173 free before each and zero retries. Each log starts with the tested SHA. Only the report was committed afterwards.
