# TASK-172 · Round 5 follow-ups

## Search and Pen style

1. At 1440 × 900, the desktop Pen style trigger now references the open dialog using a per-instance ID. When search is active, the first Escape closes Pen style and returns focus to its trigger. The second ends search. The panel's geometry and appearance are unchanged. Evidence: `desktop-pen-search.png` and `focused.log`.
2. The search unit case focuses an expanded dialog trigger without `aria-controls` and verifies that it does not intercept Escape from search. Rendering is unchanged. See `units.log`.

## Export and offline updates

3. Export uses the browser's `scrollIntoView` on its alert. The Export unit suite supplies jsdom's missing method and checks the nearest-edge scroll argument. The board.export feature-map entry records this behaviour. Rendering is unchanged. See `units.log` and `focused.log`.
4. The worker state listener releases the outstanding update request when its worker becomes redundant, then re-evaluates the current registration. The fake-registration test verifies duplicate clicks send one request, the status returns to Ready offline, and a click on the next update sends SKIP_WAITING to the replacement. Rendering is unchanged. See `units.log`.
5. The split board's right pane now lists offline availability before its view control, matching the other views. On the start page the Update button uses the status caption's font size and theme spacing. The production-preview test uses a real waiting worker and checks the font and gap. See `start-update-1440.png` (1440 × 900), `start-update-390.png` (390 × 844) and `offline-focus.log`.
6. The shared offline test acquires the server through a test-scoped Playwright fixture. Its teardown closes the server when the test passes, fails or times out. Rendering is unchanged. See `offline-focus.log`.

## Focus and height coverage

7. The desktop test finds X within the Position and size dialog without expanding the inspector. On phone, opening Size focuses the heading, exposes the dialog's accessible name and leaves W editable by touch. Rendering is unchanged. See `focused.log`.
8. The phone-height test documents the status/canvas overlap assertion as the effective Chromium regression guard. The original height collapse required WebKit, the iPhone profile and the /blanco/ base path. The height assertions remain. Rendering is unchanged. See `offline-focus.log`.

## Verification

Both behaviour tests failed on `a226cef` and under isolated reversions on `81bd7d3`. Reverting the desktop Pen link left one dialog after the first Escape (expected zero). Removing the redundant-worker guard left the replacement worker with zero messages (expected SKIP_WAITING). See `red-pen.log`, `mutant-pen.log`, `red-worker.log` and `mutant-worker.log`.

Friday gate on `81bd7d3af4075060200ab51c979e929d7affc480`, with zero retries: `npm run check` passed formatting, lint, typechecking and 1,797 unit tests. Playwright passed 634 default, 37 shared and 11 offline cases. Focused runs passed 7 unit, 10 desktop/phone and 11 offline cases. The SHA-tagged logs and screenshots are in `/tmp/blanco-task172-evidence/`.
