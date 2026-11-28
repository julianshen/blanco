# TASK-19: domain plugin rules (U-01, U-02, U-04 to U-08), pure part

One brief for seven plugins. Each assignment names one plugin; do only that one. TASK-17 (Kanban,
`plugins/kanban/src/rules/`) is the worked example: read it first and follow its structure.

| Plugin | Directory               | Package name                  | Command (R-10)                |
| ------ | ----------------------- | ----------------------------- | ----------------------------- |
| U-01   | `plugins/org/`          | `@blanco/plugin-org`          | `blanco.org.reparent`         |
| U-02   | `plugins/workshop/`     | `@blanco/plugin-workshop`     | `blanco.workshop.vote`        |
| U-04   | `plugins/architecture/` | `@blanco/plugin-architecture` | `blanco.architecture.connect` |
| U-05   | `plugins/flow/`         | `@blanco/plugin-flow`         | `blanco.flow.insertStep`      |
| U-06   | `plugins/sequence/`     | `@blanco/plugin-sequence`     | `blanco.sequence.reorder`     |
| U-07   | `plugins/rack/`         | `@blanco/plugin-rack`         | `blanco.rack.mount`           |
| U-08   | `plugins/fab/`          | `@blanco/plugin-fab`          | `blanco.fab.placeEquipment`   |

## Write scope

- Create the plugin workspace by copying the shape of `plugins/kanban/`: `package.json` (same
  dependencies and the `"./rules"` export), `tsconfig.json`, `src/index.ts` exporting nothing yet
  but `export {};`, and `src/rules/`. Run `npm install` once to link it. Change no other package.
- Everything else goes in `src/rules/`, which may import only `@blanco/model`, `@blanco/geometry`
  and `@blanco/rules` (it runs on the server; the boundary rule enforces this).
- Report: `docs/tasks/reports/TASK-19-<plugin>-<agent>.md`.

## Read

`docs/specs/domains.md` for your plugin (the source of truth; cite the page in tests);
`docs/specs/acceptance.md` for your U-row; `contracts-draft/src/domains.ts` and
`schemas/domains.schema.json` for the command input; `docs/specs/revisions.md` R-10, R-11, R-24;
`packages/rules/src/contracts.ts` (including `FieldIssue.severity` for warnings);
`CLAUDE.md` hard rules 5, 10, 11.

## Build

- Shapes for every object type the plugin spec names, `v: 1`, with parts keyed by stable id
  (never arrays, hard rule 5) and ports with stable ids where relationships attach.
- `DomainRules` (via a `create<Name>Rules(options?)` factory when the spec lets a host choose a
  behaviour) with the command's `authorizeAndExpand`, `validateFinal` for every invariant the
  spec states, `onTargetRemoved` as the spec says (default `free-endpoint`), and `fieldAccess`
  marking `command-only` every field the spec says only the command may change.
- A manifest constant like `KANBAN_MANIFEST`.
- Anything the spec does not settle: the narrowest choice, tagged `[draft]`, listed under Guesses.

## Tests

- Every acceptance assertion of your U-row in `acceptance.md` that is about rules, as a named test.
- hard rule 10: every invariant also holds against raw operations (`node.place`, `field.set`,
  `edge.put`) submitted without the command. Try to break each one with raw ops.
- Concurrency: where the spec names a race (two users, one slot or one point), apply both orders
  through `runTransaction` and check the one outcome the spec requires.
- hard rule 11: unknown props survive the command.

## Rule for every plugin (added after the U-04 re-verification)

- `validateFinal` rejects any node or edge whose type is in the plugin's namespace but is not one
  the plugin defines. (R-24 makes an edge type known when its namespace has rules, so without this
  an invented `blanco.architecture.whatever` edge would pass unchecked.)
- Changing an object's type with `edge.put` (or remove and re-add) is checked like a creation of
  the new type and a removal of the old: the invariants of both must hold.
- Test both against your plugin.

## Authorization in every plugin (added after security review)

`authorizeAndExpand` authorizes, even though the shared pipeline already rejects viewers and
commenters: a host's own service may call a plugin's rules without that pipeline (arch p11). Every
plugin returns `PERMISSION_DENIED` for `viewer` and `commenter` at the top of `authorizeAndExpand`,
before any command dispatch, with a test.
