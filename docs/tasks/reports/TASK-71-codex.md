# TASK-71 · Demo invite links

B-01 is implemented in the shared demo. The owner can create a role-bound, single-use link with an
expiry, copy it, share its QR code, and revoke an active link. Recipients choose a demo identity
before redemption. The server assigns the role and the board opens through the existing shared
session. Only the invite fragment and the redemption request body carry the secret. The join screen
clears the fragment from history, and the Share dialog discards its generated link when it closes.

The Share dialog loads members and active link metadata on open. Role changes and removals use the
server's confirmed response to update the list. An open recipient session handles demotion and
removal through the existing WebSocket role events. Demotion removes editing controls and removal
replaces the board with an access-change message and a route back to documents.

## Files

- `apps/demo/src/index.tsx` routes invite URLs to the shared join screen.
- `apps/demo/src/shared-board.tsx` opens Share, observes the current session role, and handles a closed session.
- `apps/demo/src/shared-board.css` styles the responsive modal, controls, and focus states using demo theme values.
- `apps/demo/src/shared-server-api.ts` adds invite link helpers and PATCH and DELETE support to the scoped HTTP client.
- `apps/demo/src/shared-identity.tsx` reuses one demo identity chooser and redeems the link.
- `apps/demo/src/shared-share.tsx` creates, copies, and revokes invites and manages memberships.
- `apps/demo/src/invite-qr.ts` encodes the invite URL locally as a QR Model 2 symbol.
- `apps/demo/e2e/shared-server.test.ts` adds five Playwright cases to the real-server suite.
- `apps/demo/package.json` declares test-only dependencies on `jsqr`, `pngjs`, and `@types/pngjs`.
- `package-lock.json` pins the demo's test dependencies for workspace installs.
- `docs/tasks/reports/TASK-71-codex.md` records the implementation and verification.

## Exports

| Export                             | Invariant                                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------- |
| `demoIdentities`, `isDemoIdentity` | The chooser and route validator use the same supported demo identity IDs.           |
| `inviteLink`, `inviteSecret`       | The link round-trips the secret through the fragment and carries no recipient role. |
| `IdentityChooser`, `InviteJoin`    | The recipient picks an identity before the server grants membership.                |
| `ShareDialog`                      | The link lives in the modal, and only owners see management actions.                |
| `inviteQr`                         | The symbol encodes the exact copied URL with a four-module quiet zone.              |

The QR layout constants were cross-checked against the Model 2 tables in a reference implementation.
The demo generates the symbol without an external request or a runtime dependency. [QR Code Generator reference](https://github.com/nayuki/QR-Code-generator/blob/master/typescript-javascript/qrcodegen.ts).

## Commands

| Command                                                                                                          | Result                                                      |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `npm run e2e:shared -w @blanco/demo -- --grep TASK-71 --output /private/tmp/blanco-task71-red-output`            | Red, 5 failed on the missing Share button or join screen.   |
| `npm run e2e:shared -w @blanco/demo -- --grep 'expired, revoked' --output /private/tmp/blanco-task71-red-revoke` | Red after adding the UI revocation step, 1 failed at Share. |
| `npx vitest run apps/demo`                                                                                       | 3 test files passed, 3 tests passed.                        |
| `npm run typecheck -w @blanco/demo`                                                                              | `tsc --noEmit -p tsconfig.json` exited 0.                   |
| `npx eslint apps/demo --max-warnings 0`                                                                          | Exited 0.                                                   |
| `npx prettier --check apps/demo`                                                                                 | All matched files use Prettier code style.                  |
| `git diff --check`                                                                                               | Exited 0.                                                   |
| `npm run e2e:shared -w @blanco/demo -- --output /private/tmp/blanco-task71-jsqr`                                 | 14 passed in 41.4 seconds with the JavaScript decoder.      |

The red run used local Chromium after the standard macOS sandbox denied Chromium's Mach port.
The final suite includes the existing nine scenarios and five new scenarios. It verifies that an
invited editor makes a durable edit and that the owner receives it, viewer and commenter grants
prevent board edits, demotion changes the open session without a reload, and removal disconnects
the session. It also exercises expiry, owner revocation, and exhausted links against the real
service.

At 390 × 844 the dialog fits, its controls measure at least 44 × 44 CSS px, its axe scan reports zero
violations, Copy writes the exact URL to the clipboard, and Escape restores focus to Share. The
test captures `share-at-390px.png` with the URL and QR code masked. I inspected the captured layout
and kept the redacted image at `/private/tmp/blanco-task71-share-at-390px.png`. The QR test reads
each rendered PNG screenshot into RGBA pixels with pngjs and compares the jsQR output with the
exact invite URL for both the same-origin proxy and the explicit server origin. The screenshot
stays in memory and the test runs without a platform skip.
[pngjs documentation](https://github.com/pngjs/pngjs), [jsQR documentation](https://github.com/cozmo/jsQR).

## Guesses

- The brief leaves the expiry choices open. The demo offers 1 hour, 24 hours, and 7 days, with
  24 hours preselected. It uses the server's default of one redemption per link.
- The demo uses `join=1` with the secret in `#invite=…`. The join route is distinct from the
  shared launch page so following a link from that page triggers navigation.
- Member names match the four demo identities. Refreshing the owner’s view of members or active
  invites uses reopening Share. The server sends live access changes to the affected member.

## New strings

- Join flow — “Join shared board”, “Choose an identity”, “Join board”, “Joining…”, “Vera”, and
  “Cora”.
- Join messages — “This link no longer works. Ask the board owner for a new link.”, “This identity
  already has access. Choose another identity or open the board from its board link.”, and “Could
  not join the board. You can try again.”
- Access message — “Your access changed. Ask the board owner if you still need access.”
- Share controls — “Share”, “Close”, “Invite role”, “Link expiry”, “1 hour”, “24 hours”, “7 days”,
  “Create invite link”, “Invite link”, “Copy”, “Link copied”, “Invite QR code”, “Active invite
  links”, “Revoke link”, “Members”, “Role for {name}”, “Save role”, “Save role for {name}”,
  “Remove”, “Remove {name}”, “Your role”, “Owner”, “Editor”, “Commenter”, “Viewer”, and “Working…”.
  Revoke buttons include the role and expiry in their accessible names.
- Share messages — “Could not load members. Reopen Share to try again.”, “Could not load active
  links. Reopen Share to try again.”, “Could not open Share. Reopen it to try again.”, “Could not
  create the invite link. Try again.”, “Could not copy automatically. Select the invite link and
  copy it.”, “The link is too long for a QR code. Copy the link to share it.”, “Could not revoke
  the invite link. Reopen Share to check its status.”, “The board needs at least one owner. Make
  another member an owner first.”, “Could not change the role. Reopen Share to check the member’s
  role.”, and “Could not remove the member. Reopen Share to check their access.”

## Contract problems

No server or contract changes were needed. The reference endpoint deliberately returns the same
failure for all unusable invites. The request is an authenticated
`POST /api/v1/invites/redeem` with an `Idempotency-Key` and `{"secret":"<redacted>"}`.
Expired, revoked, and exhausted links return HTTP 404 with `code: "NOT_FOUND"` and
`message: "Invite not found"`. The demo shows the shared recovery message above.

## Not verified

Physical-device QR scanning, phone keyboard behavior, safe-area behavior, and touch were not
verified. The JavaScript decoder was exercised in the local macOS Playwright run. Linux CI was
not run in this follow-up. Runtime evidence
comes from the scoped Playwright suite. The repository feature map is outside the permitted write
scope.

No scratch checkout was created. Temporary Playwright output directories were removed after
verification.
