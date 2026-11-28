# TASK-19 U-02 Brainstorming and dot voting (workshop) report

## Files

- `plugins/workshop/package.json`: workshop plugin workspace manifest (`@blanco/plugin-workshop`, `./rules` export).
- `plugins/workshop/tsconfig.json`: extends `../../tsconfig.dom.json`.
- `plugins/workshop/src/index.ts`: `export {}` placeholder.
- `plugins/workshop/src/rules/shapes.ts`: `blanco.workshop.theme`, `blanco.workshop.sticky`, `blanco.workshop.round`, `blanco.workshop.candidate` ShapeDefinitions (v1).
- `plugins/workshop/src/rules/rules.ts`: `createWorkshopRules()` DomainRules for `blanco.workshop.vote`.
- `plugins/workshop/src/rules/rules.test.ts`: U-02 rule assertions and hard-rule tests.
- `plugins/workshop/src/rules/index.ts`: exports shapes/rules/manifest.

## Exports

- `workshopShapes` (`plugins/workshop/src/rules/shapes.ts`): theme/sticky/round/candidate shapes. Candidate `votes` is actor->non-negative integer map and `command-only`; other fields writable `[draft]`.
- `createWorkshopRules()` (`plugins/workshop/src/rules/rules.ts`): `pluginId="blanco.workshop"`. `authorizeAndExpand` handles `blanco.workshop.vote` (delta +1/-1), validates round/candidate existence, rejects closed round and `context.now > deadline`, enforces per-actor budget shared across round candidates using `context.readPrivate`/`privateWrites` budget key `blanco.workshop.budget:${roundId}:${actorId}`. Local practice rounds (`localPractice=true`) do not emit private budget writes `[draft]`. `validateFinal` checks candidate round existence, non-negative vote counts, and aggregate budget not exceeded. `onTargetRemoved` returns `free-endpoint`.
- `WORKSHOP_MANIFEST` (`plugins/workshop/src/rules/index.ts`): workshop manifest including `sharedVoting` in optional capabilities.

## Commands

- `npm install` — PASS (linked plugin workspace; added 1 package, 0 vulnerabilities).
- `npx vitest run plugins/workshop/src` — PASS, 1 file / 5 tests.
- `npm run typecheck -w @blanco/plugin-workshop` — PASS.
- `npx eslint plugins/workshop/src --max-warnings 0` — PASS.
- `npx prettier --check plugins/workshop/src` — PASS (ran `npx prettier --write plugins/workshop/src` for formatting).

## Guesses

- `[draft]` Candidate identity is modeled as node with `roundId`+`ideaId` props; `blanco.workshop.vote` locates candidate by these props. A manifest/shape-level uniqueness invariant is not enforced beyond validation lookups.
- `[draft]` Budget ledger is room-private per `(roundId, actorId)` via `readPrivate`/`privateWrites`; when private state absent, rules fall back to computed spent votes from scene. Local practice rounds (`localPractice=true`) are expressible and emit no private budget writes.
- `[draft]` Public vote totals are represented by aggregate candidate `votes` map values; per-person ledger privacy relies on private budget key and command-only vote writes, not a separate public aggregate field.
- `[draft]` Resend same vote after budget consumed is rejected as budget exceeded (no vote added). Concurrent same-actor votes: first commits, second rejected when private budget/state indicates spent.
- `[draft]` Deadline uses server `context.now` milliseconds and rejects when `now > deadline`; equality at deadline is allowed.

## Contract problems

- U-02 requires “Results freeze per round” and anonymous-round system actor/random txnId/privacy behavior; pure rules can block vote mutation by closed/deadline and command-only votes, but commit metadata/anonymization/presence privacy are adapter/server/protocol responsibilities outside `DomainRules`.
- “Confirming votes needs a connection. The solo demo offers an explicitly local practice round.” is partly representable (`localPractice` + no private writes), but connection/offline UX enforcement is outside rules package.
- Restoring a version closing old vote/new round needed is an audit/version policy concern; not expressible in pure shape/rule validation here.

## Not verified

- Real shared adapter concurrency with two sessions/txns over network; tests simulate via sequential `runTransaction` calls and private budget state.
- Anonymous round privacy (public commits/activity/presence hiding vote targets).
- Offline draft/confirm connection behavior and UI flows.
- Full repo/workspace checks; only scoped plugin done-checks run.
