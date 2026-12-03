# Blanco

An embeddable infinite-canvas SDK (React and Konva), a local-first single-user demo, a reference
collaboration backend, and eight domain plugins. Nothing is implemented yet: six packages hold draft
type declarations and no behaviour, and the rest are empty.

## Read before writing code

1. `docs/specs/README.md`: requirement index by ID and by package, plus vocabulary.
2. The spec file for the package you are touching (the index says which).
3. `docs/specs/contracts.md` and `docs/specs/acceptance.md`: the draft contracts and the test plan
   for every acceptance ID.
4. `docs/specs/revisions.md`: where the working draft departs from the source (`R-xx`), and how
   far each entry can be relied on.
5. `docs/review.md`: the findings behind those revisions and what is still open (`F-xx`, `OD-xx`).
6. For UI work, `docs/design/design-system.md`, `docs/design/screens.md` and
   `docs/design/tokens.json`.

The PDFs in `docs/source/` govern, except where an `accepted` revision overrides a named passage.
`proposed` and `provisional` revisions are working defaults: keep any code that depends on one in a
single place. The other files in `docs/specs/` are condensed digests with page citations. If a digest is unclear, read the cited page in `docs/source/text/<pdf-name>.txt` (search
for `===== PAGE n =====`). Never guess a requirement. Figures and UI mockups are not in the text:
rendered pages are in `docs/design/`, and `tools/spec/extract_pages.py render` produces more.

`contracts/` is reserved for the original engineering package, which was not supplied
(`docs/review.md` F-01). A stand-in was written from the prose (R-17, guide in
`docs/specs/contracts.md`). Its type declarations are in the packages, in each `src/contracts.ts`
and in `packages/model/src` (R-23). Its schemas, fixtures, SQL and OpenAPI document are in
`contracts-draft/`, with `verify.test.ts` checking the declarations against the schemas. Every
name tagged `[draft]` may change, and a change to a declaration needs the matching schema change
in the same commit. Do not add files to `contracts/`, do not import `@blanco/contracts-draft` from
a package, and do not present any of this as the original.

## Commands

| Command             | Does                                                                      |
| ------------------- | ------------------------------------------------------------------------- |
| `npm run check`     | Format check, lint, typecheck, tests. Run before saying anything is done. |
| `npm run lint`      | ESLint with zero warnings allowed                                         |
| `npm run typecheck` | `tsc --noEmit` in every workspace                                         |
| `npm test`          | Vitest, including the lint-policy self-tests                              |
| `npm run format`    | Prettier write                                                            |

Package manager is npm workspaces. Node version is in `.nvmrc`.

### Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to `main` and every pull request. It runs the same gate as `npm run check` (`check` job) followed by the three browser suites (`npm run e2e -w apps/demo`, `npm run e2e:shared -w apps/demo`, and `npm run e2e:offline -w apps/demo` in the `browser` job).

## Layout

```
packages/model          Scene, wire and HTTP types, pure functions     no DOM, no deps
packages/geometry       transforms, bounds, ports, hit math            model
packages/theme          design tokens generated from tokens.json       no deps (OD-12)
packages/rules          rule and shape contracts, validation           model, geometry
packages/session        Adapter, Session, Receipt contracts            model
packages/editor         camera, selection, tools, commands             model, geometry, rules, session
packages/konva          stage, layers, spatial index, hit testing      model, geometry, editor, theme
packages/export         SVG and PNG export                             model, geometry, editor, theme
packages/react          BoardProvider, hooks, Board.* components       model, geometry, editor, session, konva, theme
packages/local          IndexedDB adapter                              model, geometry, rules, session
packages/shared-client  WebSocket adapter, pending queue, text         model, geometry, rules, session
plugins/<name>          UI in src/, pure domain rules in src/rules/    model, geometry, rules, editor, react, theme
apps/demo               static single-user site                        public packages and plugins
apps/server             reference service, demo-grade (R-22)           model, geometry, rules, plugin ./rules
apps/worker             outbox, snapshots, asset GC, demo-grade (R-22) model, geometry, rules, plugin ./rules
contracts-draft         draft schemas, fixtures, SQL, OpenAPI          never imported by packages
```

The right-hand column is enforced by the `blanco/boundaries` ESLint rule. The table of record is
`tools/eslint/policy.js`. To change a boundary, change that file and its tests in
`tools/eslint/boundaries.test.js` together, and say why in the commit.

## Hard rules

Each of these comes from the spec and is easy to get wrong.

1. **Structure goes through ordered transactions, not a CRDT document.** Yjs merges one named text
   field at a time and nothing else. The server's commit sequence is the authority (ADR-01,
   ADR-03). Do not model the scene as a `Y.Doc`.
2. **Public types never mention Konva or Yjs.** `model`, `session`, `editor` and `react` exports
   must be expressible without them (arch p26).
3. **No module-level mutable state in client packages.** Two editors can be mounted on one page
   and must not share selection, camera, shortcuts or listeners (arch p4, D-05).
4. **Every `subscribe` and every `register*` returns a cleanup function.** `dispose` and `close`
   are safe to call twice (arch p4, p10).
5. **Identity is a stable ID, never an array index.** This covers nodes, parts, ports and edges
   (arch p5).
6. **Drag previews never enter history.** One gesture is one transaction, committed on release
   (arch p7).
7. **Unconfirmed IME composition stays local.** A remote update must not remount a focused input.
   Key inputs by object ID and field (arch p7, p16).
8. **"Saved" and "Synced" mean durable.** Show them only after the write is confirmed by
   IndexedDB or by a server `ack` (arch p12, product p10).
9. **A transaction retried with the same ID has one effect.** Deduplicate on `(boardId, txnId)`
   and compare the payload digest (arch p14).
   The backend is for demonstration (R-22), which removes scaling, migrations and backup from
   scope. It does not relax this rule or the next one.
10. **The server revalidates everything.** A raw `field.set` cannot bypass a domain rule. A client
    receipt is never confirmation (arch p10, p11).
11. **Unknown plugin data is preserved untouched** through load, save, copy and export (P-05).
12. **Every drag has a non-drag alternative** except freehand drawing, and every phone target is
    at least 44 × 44 CSS px (Q-02, Q-06).

## Working method

- Cite the requirement ID in tests and commit messages: `it("C-05: deletion wins over a
concurrent move")`.
- Write the test first. Pure packages (`model`, `geometry`, `rules`, plugin `src/rules`) need no
  DOM and should have fast unit tests for every invariant.
- Add a dependency to the importing package's own `package.json`. The boundary rule rejects
  imports that are not declared there.
- When the user corrects how code is written, turn the correction into a check with the
  `correction-to-check` skill. Do not add a note here instead.
- Inline overrides of lint and type checks are switched off in `eslint.config.js`, so they have no
  effect. Fix the cause.
- A user-facing change is not done until the `runtime-verify` skill has evidence. Pull requests go
  through the `evidence-pr` skill.
- UI work follows `docs/design/`. The owner accepted its values as working values (R-14,
  2026-11-29): read them from `@blanco/theme`, never copy a colour or size into a component. After
  editing `docs/design/tokens.json`, run `node tools/design/generate-theme.mjs`; a test fails until
  you do (OD-12). Strings the
  spec gives literally are listed in the Copy table of `docs/design/design-system.md`.
- Refer to app features by their ID in `.claude/feature-map.yaml`. Add an entry when you ship a
  feature.
- IME, on-screen keyboard, safe-area and touch behaviour can only be confirmed on physical
  devices. State that plainly as "not verified" when you have only run a desktop browser.
