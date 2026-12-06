# CI phone tap after a canvas drag

Patch base `b78f7fc`. CI run `47594696541` on `5aa936f` timed out waiting for Pan. Its snapshot still contained the open More tools dialog and Hand. The artifact contains no input trace. On friday, I reproduced the same failure on the original base and captured the following sequence on the TASK-132 tree.

1. The last canvas move and immediate release produced a Chromium fling at approximately (+337, −577) px/s.
2. The next contact hit Hand throughout. Its touchstart and touchend timestamps were 0.1 ms apart. The window capture log recorded both pointer events and both touch events. It recorded no compatibility mouse events or click for Hand.
3. About 236 ms after the fling started, Chromium traced the fling cancellation and `FilterTapSuppression`. In passing cycles it delivered the tap to Blink and the button received a trusted click. The CI snapshot fits this mechanism. The browser trace comes from the Linux reproduction.

**Correction.** The journey now exercises an empty-canvas pan before opening More, uses touch for More, Hand, Pan and Edit, and retains the camera, selection and edit assertions. A shared test helper keeps the finger stationary for 100 ms before sending touchend. The pen journey uses the same release before tapping Done. The wait is part of the input gesture. There is no wait between release and the next control, mouse substitution, or action retry. Chromium clears release velocity at 80 ms of stationary contact. [Chromium velocity tracker](https://chromium.googlesource.com/chromium/src/+/9d52191cb6730215bebb9e7063f0072ee24e103f/ui/events/velocity_tracker/velocity_tracker.cc)

**Reproduction.** The diagnostic gave the same 14 px by 24 px drag a 16 ms movement interval and lifted at 20 ms. With the CI sequence (mouse opens More, touch selects Hand), 28/28 failed waiting for Pan. With touch also opening More, the next tap was consumed one step earlier in 14/14 full journeys. A control using Chromium's separate touch-scroll synthesis path, with flinging enabled, passed 28/28 on the unmodified product. This evidence supports a test-harness change. Physical phones were not tested.

The scripts, original CI snapshot, browser trace and logs are in `/tmp/blanco-ci-flake-evidence/`. All browser runs used Chromium on friday and zero retries.

The full corrected journey passed **300/300** in 5.3 minutes. The browser ran every drag, tap, mode transition, edit, connection and size assertion in each repetition. The three edited test sources matched the Linux run byte for byte.

```sh
npm run e2e -w apps/demo -- e2e/phone.test.ts -g 'phone pans' --workers=14 --repeat-each=300 --retries=0 --reporter=line
```

The focused CI sequence also passed **300/300** with 14 workers and zero retries (3.8 minutes, `hand300.log`). A plain HTML button following a drag on an inert `touch-action: none` surface reproduced the loss with no Blanco, React or sheet code loaded. Immediate release failed 14/14 and stationary release passed 14/14. All nine phone layout cases passed, including Pen → Done. The demo typecheck, scoped ESLint and Prettier checks passed.
