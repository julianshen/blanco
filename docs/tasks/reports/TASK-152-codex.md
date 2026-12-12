# TASK-152 · Shapes, lines and object links

Implementation started from `6c90d3b` with brief `43d78fe`. The desktop and touch browser tests use mouse, keyboard and touchscreen input on the rendered board.

| Item                   | Implementation and coverage                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X-08 shapes            | Triangle, five-point star, rounded callout and right-pointing block arrow share their geometry between picking, connector ports, label layout, Konva and export. The desktop case places every shape by click and drag, edits its label, misses the triangle’s empty corner and attaches a connector to the star’s north tip. The phone case measures all four rows and places a star. The fidelity case decodes downloaded SVG and PNG and samples a filled and empty pixel on each shape. |
| X-08 lines             | Line, Arrow and Elbow arrow reuse `core.edge.connect`. The browser case draws consecutive bound and free connectors with each tool and checks both ends, route and arrowheads. Unit tests also cover phone touch input and switching back to the original C connector.                                                                                                                                                                                                                      |
| X-09 links             | The existing `core.field.set` and `core.field.unset` commands make each change one history entry. The shared rules validate object type, URL and same-board target. A later deletion leaves the stored target ID, allowing Open link to explain what happened. Desktop and phone offer keyboard-accessible controls. Object links preserve zoom when revealing the target.                                                                                                                  |
| X-09 copies and export | Duplicate, paste and template insertion remap copied internal targets. An external target survives only with matching source board identity and an existing destination. Legacy fragments have no source board identity. SVG retains a validated, XML-escaped URL link. PNG contains only pixels. Unknown unrelated props are retained.                                                                                                                                                     |

The new shortcut is Ctrl+Alt+K on Windows/Linux and Cmd+Option+K on macOS. The Linux Chromium browser case exercises the shortcut. Chrome’s published shortcut list omits the chord on these platforms. Firefox on macOS reserves Cmd+Option+K for its Web Console. Link… remains available from the selection bar, context menu and command palette. Windows and macOS behavior was checked against documentation. [Chrome shortcuts](https://support.google.com/chrome/answer/157179) · [Mozilla Web Console instructions](https://firefox-source-docs.mozilla.org/networking/submitting_networking_bugs.html)

Two existing browser files gained cases: `export-fidelity.test.ts` compares the four new outlines in both download formats, and `shared-server.test.ts` checks a second client's committed link and direct server rejection. The full-suite run exposed an exact menu-order expectation in `palette-menu-task149.test.ts`. Its expected list gained the required Link… entry after Export selection…. Every previous row, clipboard check and gesture remains.

## Regression evidence

The exact-base logs run the committed browser tests against `6c90d3b`. Their expected failures are grouped below.

| Browser case on base       | Observable failure                                                             |
| -------------------------- | ------------------------------------------------------------------------------ |
| Four desktop shapes        | Triangle is absent from Shapes.                                                |
| Four phone shapes          | The Triangle touch row is absent.                                              |
| SVG and PNG shape fidelity | The download never starts with the four unregistered types.                    |
| Three line presets         | The Line menu item is absent.                                                  |
| URL and exported link      | The shortcut does not open a URL field.                                        |
| Keyboard object picker     | The Link to object… button is absent.                                          |
| Phone Open link            | The phone selection actions do not offer Link….                                |
| Shared object link         | The writer cannot open the URL field, before any link edit can reach the peer. |

## Screenshots

Paired files live in `/tmp/blanco-task152-evidence/before/` and `after/`. The baseline photographs the corresponding board or menu before the feature existed.

| Viewport            | Files                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop, 1440 × 900 | `shapes-menu.png`, `shapes.png`, `lines.png`, `link-url.png`, `link-object.png`, `link-hover.png`, `selection-link.png`, `linked-export.png` |
| Phone, 390 × 844    | `phone-shapes.png`, `phone-link.png`                                                                                                         |

## Verification

The three item commits are `d67509c` (closed shapes), `1a3a4d1` (line presets) and `9675c1d` (object links, including the menu-order expectation). The test logs start with the complete SHA. On the Linux machine `friday`, `VITEST_MAX_WORKERS=3 npm run check` passed formatting, linting, typechecking and all 1,740 tests in 191 files, including contract verification.

| Command on `9675c1d9e78a0b4a137654bf34936c0000de8c48` | Result                        | Log in `/tmp/blanco-task152-evidence/` |
| ----------------------------------------------------- | ----------------------------- | -------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                  | 191 files, 1,740 tests passed | `check.log`                            |
| `npm run e2e -w apps/demo`                            | 543 passed, 22.6 min          | `default.log`                          |
| `npm run e2e:shared -w apps/demo`                     | 36 passed, 7.1 min            | `shared.log`                           |
| `npm run e2e:offline -w apps/demo`                    | 4 passed, 12.7 s              | `offline.log`                          |

The browser suites used their configured workers and zero retries. An earlier default run found the exact menu-order mismatch. One subsequent launch found port 4550 still held by that cancelled run’s Vite process and executed zero tests. After stopping that process, the complete default suite passed. Its startup diagnostic is in `port-busy.log`.

| Isolated mutation on the gated SHA                            | Failure                                                                          | Patch and log under `mutations/` |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------- |
| Restore the Shapes list to its three original entries         | The desktop click-and-drag case cannot choose Triangle.                          | `shapes.patch`, `shapes.log`     |
| Omit the selected preset when constructing connector props    | The bound Line assertion receives the default end arrow.                         | `lines.patch`, `lines.log`       |
| Return the rendered node without wrapping it in an SVG anchor | The URL link journey opens the downloaded SVG and cannot find the expected href. | `links.patch`, `links.log`       |

The shared test checks both validation layers. A direct write of a complete unsafe URL link is rejected by the frame schema. A nested write to the existing link’s href passes frame validation and receives a transaction rejection from the server rules. The peer receives the earlier valid edit.
