# TASK-107 Radix and Lucide

Implemented R-27 B and D in `@blanco/react`. The Shapes chooser uses the Radix dropdown and keeps its named group of shape buttons. Search uses a board-positioned Radix popover so it can still move below the host's header controls when they expand. Sections and the phone action and inspector sheets use Radix Dialog. The desktop Sections panel and phone inspector allow canvas interaction while open. The phone action sheets and phone Sections trap focus. Search keeps Escape and IME handling inside its own panel.

The wrappers are internal to `packages/react/src/ui` and expose React and DOM types. Menu state is local to each mounted menu. Overlay content portals into the owning board. Phone sheets use its phone chrome container to inherit viewport and safe-area properties, and tooltips use the trigger's toolbar subtree to retain its accessible context. Radix handles interaction listeners and cleanup.

Button variants use theme colours, spacing and radii. Menus, tooltips and dialogs pair theme shadows with the subtle border ring. The toolbar uses Lucide at 20 px and 1.75 stroke. The Shapes chooser shows the labels next to its icons. Icon targets use 32 px for a fine pointer at 1024 px and up, with 44 px everywhere else.

| Dependency                      | Exact version |
| ------------------------------- | ------------: |
| `@radix-ui/react-dropdown-menu` |         2.2.1 |
| `@radix-ui/react-popover`       |         1.3.1 |
| `@radix-ui/react-tooltip`       |         1.4.1 |
| `@radix-ui/react-dialog`        |         1.3.1 |
| `lucide-react` (ISC)            |        1.85.0 |

The existing ESLint dependency policy allows these imports. The shared lockfile includes three concurrent TASK-108 font entries, with no overlap with the 48 TASK-107 entries. The gates and size comparison used an isolated overlay of TASK-107 onto `98eecf1`.

## Verification

- The permanent `apps/demo/e2e/ui-targets.test.ts` passed all three cases on port 4273. Removing `and (pointer: fine)` in the scratch copy failed the 1100 px coarse-pointer case because Select measured 32 × 32 instead of the required 44 × 44 CSS px.
- `VITEST_MAX_WORKERS=3 npm run check` passed formatting, lint, workspace type checking and all 1,388 tests in 123 files.
- `npm run e2e -w apps/demo` passed all 187 default tests in 2.4 minutes on port 4273. The port change was confined to the verification copy.
- `vitest run packages/react/src/{ui-primitives,chrome,phone,search}.test.tsx` passed 23 tests. The new tests cover Enter, Space and ArrowDown to open Shapes, ArrowDown navigation, Escape and focus return, dialog focus wrapping and return (Q-04), tooltip hover and focus with name and shortcut (R-27), and two mounted boards with independent Shapes and Search behaviour (hard rule 3). The pre-migration Shapes test failed for Enter, Space and arrow navigation. The first Popover integration also failed the two-board Search Escape test.
- The Chromium probe passed 3 tests. It measured Shapes at 32 × 32 CSS px on a fine pointer at 1024 px, and 44 × 44 at 1023 px with a fine pointer and 1100 px with a coarse pointer (Q-02, hard rule 12). It checked the rendered SVG width and stroke, tooltip hover and focus, menu keys and focus return, and Escape back to Insert on the emulated phone.
- The first default-suite run had 186 passes and one `ENOENT` for the generated `tools/perf/fixtures/board-39.blanco` fixture omitted by `git archive`. A second copy omitted nested AJV exports during setup and failed two tests that launch the server. The passing run used the generated fixture and complete workspace dependencies.

### Mutation results

| Mutation in a disposable copy                                  | Result                                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Cancel the Radix menu close autofocus                          | Exit 1. All three Shapes opening-key cases failed because Escape left focus on `body`.           |
| Replace per-menu open state with one module-level shared store | Exit 1. The two-board test could no longer find the open Shapes chooser in the initiating board. |

Commands for the two mutations were `vitest run packages/react/src/ui-primitives.test.tsx -t 'returns focus'` and `vitest run packages/react/src/ui-primitives.test.tsx -t 'other board'`.

### Browser captures

| View                   | Menu                                                              | Dialog                                                                            |
| ---------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Desktop, 1100 × 760    | [Shapes](/private/tmp/blanco-task107-evidence/desktop-shapes.png) | [Sections](/private/tmp/blanco-task107-evidence/desktop-sections.png)             |
| Touch phone, 390 × 844 | [Insert](/private/tmp/blanco-task107-evidence/phone-insert.png)   | [Sticky note inspector](/private/tmp/blanco-task107-evidence/phone-inspector.png) |

The browser probes ran on port 4275 using the demo's Playwright setup and a temporary test in the scratch copy. Physical devices were not verified. [Chromium probe source](/private/tmp/blanco-task107-evidence/task107-evidence.test.ts).

## Bundle size

`npm run build -w apps/demo` invokes Vite. Both builds used Vite 8.4.0 and the demo at `98eecf1`. Values are Vite's displayed minified and gzip sizes.

| JS chunk   | Before minified | After minified |     Change | Before gzip | After gzip |    Change |
| ---------- | --------------: | -------------: | ---------: | ----------: | ---------: | --------: |
| Main entry |     1,119.36 kB |    1,232.78 kB | +113.42 kB |   332.20 kB |  369.87 kB | +37.67 kB |
| Shared     |        26.20 kB |       26.20 kB |    0.00 kB |     8.67 kB |    8.67 kB |   0.00 kB |

The emitted CSS sizes were unchanged. Both builds emitted the existing large-chunk warning. The candidate build also reported that Rolldown may ignore Radix's module-level `"use client"` directives in the browser bundle.

## Shared Workshop gate follow-up

The phone Workshop Undo test now checks the More trigger's 44 × 44 CSS px minimum before opening its modal and checks Undo inside the open sheet before tapping it. The Radix modal continues to hide the background toolbar from role queries while the sheet is open.

- `npm run e2e:shared -w apps/demo` passed all 31 tests in 1.8 minutes in the disposable copy, including Workshop Undo on desktop and phone. The shared fixtures used dynamically assigned loopback ports.
- `npm run e2e:offline -w apps/demo -- --output offline-test-results` passed all 4 tests on port 4274 in the disposable copy.
- A grep for modal trigger names, dialog role lookups and `boundingBox()` calls across `apps/demo/e2e`, followed by reading the matching flows and helper functions, found no other trigger queried by role while its modal sheet remained open. The drag-alternatives helper measures before tapping, and the phone comments, activity and versions tests query the sheet's own actions after opening.
