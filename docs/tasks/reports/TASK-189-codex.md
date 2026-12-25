# TASK-189 · Update message placement

## Part A · Placement decision

**Observed on a704e9d.** Chromium rendered the board with an access-change notice and image insertion feedback, and the start page with a refused Update. The probe retained the original alert, then measured the same element displaying existing one- and two-line messages. At desktop width the two-line case used a long filename. All captures precede any product change.

| Viewport   | Board, one line                 | Board, two lines                                             | Start page                                                 |
| ---------- | ------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- |
| 320 × 844  | Board actions and access notice | Board outline, Board actions, Share and notice               | One line crosses Update. Two cross Update and the heading. |
| 360 × 844  | Board actions and access notice | Same as 320                                                  | Same as 320                                                |
| 390 × 844  | Board actions and access notice | Same as 320                                                  | Same as 320                                                |
| 1440 × 900 | Header and notice clear         | Header actions including Search and Share, and access notice | One line clear. Two cross Update and the heading.          |

**Observed.** None of these board captures showed the alert intersecting image feedback, the dock or Fit. The defect is visible even though the alert lets pointer events through. Screenshots and element rectangles are in `/tmp/blanco-task189-evidence/before/`. The `crowded/` directory adds the open More sheet and scrolled start page.

**Observed stop case.** At 320 × 844 with the example gallery scrolled into view, the example buttons occupy x = 16–154 and 166–304. Visible rows run through y = 0–266, 278–538, 550–830 and 842–844. The horizontal and vertical gutters are 12 px and the side margins are 16 px. The shortest measured alert is 46 px high, the two-line alert 66 px. The viewport contains no empty rectangle that fits either message. See `crowded/offline-R7-B-start-page-Up-46230-s-every-This-tab-only-board/start-scrolled-320-actual.png` and the adjacent JSON.

**Decision required, inferred from those bounds.** Part A step 4 applies. I recommend reserving a strip only while the alert is present, keeping it visible and reducing the area available to the scrolling content. This requires permission to move or resize other elements. Alternatively, permit overlap on a fully occupied viewport and use the nearest clear position wherever one exists. This relaxes the visibility guarantee for controls. Moving the alert alone cannot satisfy both requirements in the gallery.

## Part B · Repeated shared photo failure

**Observed in shared Rack.** Two successive PUT refusals left the row showing “rack-photo.png · Photo storage unavailable” and “Retry photo”. There was no Dismiss action. Update reported “An image upload failed. Keep this tab open and retry the upload.” Allowing the next retry to succeed let the photo attach and Update proceed. See `/tmp/blanco-task189-evidence/rack.log` and `browser-probes.patch`. Fab uses the same photo attachment component. Its behaviour here is inferred from that code.

**Observed in code.** The attachment component holds the file, target and failed row. The shared asset queue independently retains the file, preview and upload progress for retry. Its reload barrier still sees the failed retryable upload if the row disappears. The optional session method `discardStaged?(assetId: Id): void` exists for staged bytes. SharedAssets does not implement it, and the component consequently hides Dismiss for upload failures. A server reservation already exists when a PUT fails. The original or preview may already have reached storage. A picker dismissal alone establishes neither exclusive ownership nor that those bytes are unreachable.

**Options for owner decision (proposals).**

1. Implement the existing optional `discardStaged?(assetId: Id): void` for shared, documenting client-only abandonment of a failed upload. On “Dismiss photo”, release the attachment and its ownership of the retry queue, retained file and preview. Remove the barrier entry when the last consumer abandons it. Keep the server reservation and any stored bytes available for reuse. This needs no wire schema or server endpoint change in `contracts-draft/`. Reclamation of unreachable data is a separate server concern. I favour this option if retaining an unused reservation is acceptable: dismissal can finish offline and cannot delete another attachment’s bytes.
2. Add an optional `abandonUpload?(assetId: Id): Promise<Result<void>>` and an authenticated, idempotent reservation-release operation. “Dismiss photo” requests release. Keep the failure row actionable if the request fails. Specify its request, success and failure responses in the HTTP contract and regenerate the draft OpenAPI document. The server must verify board access and ownership, retain reservations or bytes still used by another upload, board or history entry, and reclaim only unreachable data. This adds server coordination and needs a decision about offline dismissal.

## Verification boundary

Observed: the focused offline placement probes and shared Rack probe passed on the base product. The first placement run captured images but did not persist the rectangle JSON, so I repeated it with disk output. Probe sources are saved outside the checkout. The Part A stop precedes implementation, after screenshots and the release gate. No product or test files changed. Physical phones, safe-area insets, real IME and screen readers: not verified.

## Owner decision

On 2026-12-25 the owner approved reserving space on the start page and floating the board alert below the header and notices. The board root and canvas must keep their full height. Moving board elements remains outside the decision.

**Observed after implementation.** The strip occupies its own row above the independently scrolling gallery only while the alert exists. At 320, 360, 390 and 1440 px the one-line and two-line start-page captures cleared the header. At 320 px the strip also stayed above the gallery scrollport with the examples scrolled. On the board with a draft rejection showing, both lengths cleared the header, access notice, image feedback, dock and Fit at all four widths. The 320 and 390 px tests verify the board still occupies all 844 px. Desktop empty-board choices also clear the alert. The original strings and alert role are retained. All post-change measurements and PNGs are in `/tmp/blanco-task189-evidence/after-final/`.

**Remaining board conflict (observed).** At all three phone widths the open More sheet occupied the full width at y = 64–764. The dock occupied y = 772–836, and the visible access-change notice extended to y = 197. A 46 or 66 px alert below the notice cannot fit outside both sheet and dock. The 8 px gaps above and below the dock are too short. In the captured command palette the dialog started at y = 169, also above the bottom of the notice. The current fallback stays below the notice and intersects the sheet. These cases are incomplete. A separate selected-sticky probe measured the alert at y = 64–150 and the selection bar at y = 712–764 at all three widths (selection.log and selection-*.png). The first probe remained in the sticky editor and found no selection bar; pressing Done before measuring corrected the setup. No board element was moved. The owner could allow the open sheet to reserve a message row, or allow deferring the visual alert until the sheet closes. Part B remains report-only.

**Verification history.** In `decision-red.log` the start-page assertion failed on base product code, while the board probe used the wrong notice selector. After correcting the selector, both geometry assertions failed in `decision-red2.log` and both passed in `decision-green.log`. The first post-change desktop capture showed overlap with empty-board choices. The final capture clears those choices. Initial gate formatting failed on the existing task report; the default suite was interrupted to restart the gate with the formatted report. See `first-gate/`.

**Gate at 1b31d5c.** Check passed (1,923 unit tests), default passed (662), shared passed (40). Offline passed 35 and failed two. The Rack and Fab photo tests at 390 px required the feedback row to start below the alert. Updated those assertions to require vertical separation in either order, keeping the action size assertions. The logs are in `second-gate/`.

**Final gate, observed on committed tree `231b388`.** Check passed with 1,923 unit tests. The browser suites ran serially without retries: default 662 passed, shared 40 passed, offline 37 passed. Logs are in `/tmp/blanco-task189-evidence/`, each starting with the tested SHA. The only subsequent change records these results.
