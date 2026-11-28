# TASK-31: "Ready offline" and offline reopen (D-03)

Write directory: `apps/demo/` only. Coordinator decision (OD-09): `vite-plugin-pwa` with Workbox
`generateSW`, precaching the built app; add it as a dev dependency of `apps/demo`.

Read: `docs/specs/product.md` D-03 and save-state wording; `docs/specs/architecture.md` "Local
storage" (First load and recovery, items 1 to 3: versioned cache manifest, "Ready offline" only when
the full manifest, required plugins and preloaded fonts are ready, keep caches older tabs still
use); `docs/design/design-system.md` Copy table; `docs/design/screens.md` `collab.sync-status` or
the header section for where the indicator goes.

- Register the service worker only in production builds. Show "Ready offline" (exact Copy-table
  wording) only after the service worker reports the precache complete, including plugin chunks
  and any preloaded fonts.
- A new version waits until older tabs close (no `skipWaiting` that would pull assets from under an
  open tab); show an "Update available" notice `[draft]` instead.
- Boards and images already live in IndexedDB (TASK-10, TASK-30), so offline reopen needs only the
  app shell.

Tests (Playwright against `vite build` + `vite preview`): first load until "Ready offline" shows,
then `context.setOffline(true)`, create a sticky, close the page, open a new page offline at the
same URL: the app and the sticky load (D-03). Also: "Ready offline" is not shown before the
precache completes.
