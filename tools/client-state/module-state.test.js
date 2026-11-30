import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import { clientModuleState, moduleStateViolations } from "./module-state.js";

function check(source, extension = "ts") {
  const filename = `/fixture.${extension}`;
  const options = { target: ts.ScriptTarget.ES2023, types: [], allowJs: true };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile;
  host.getSourceFile = (file, ...args) =>
    file === filename
      ? ts.createSourceFile(file, source, args[0], true)
      : getSourceFile(file, ...args);
  const program = ts.createProgram([filename], options, host);
  return moduleStateViolations(program, program.getSourceFile(filename));
}

it("hard rule 3: detects module-scope bindings and editor-keyed collections", () => {
  const findings = check(`
    interface Editor { id: string }
    export let sequence = 0;
    var legacy = false;
    const editorViews = new Map<Editor, { camera: number }>();
    const listeners = new globalThis.Set<() => void>();
    const nested = { cache: new WeakMap<Editor, string>() };
    const weakSelection = Object.freeze(new WeakSet<Editor>());
    const buildCache = () => new Map<string, number>();
    const perModule = buildCache();
  `);
  expect(findings).toEqual([
    expect.stringContaining("sequence: writable module binding"),
    expect.stringContaining("legacy: writable module binding"),
    expect.stringContaining("editorViews: mutable module Map"),
    expect.stringContaining("listeners: mutable module Set"),
    expect.stringContaining("nested.cache: mutable module WeakMap"),
    expect.stringContaining("weakSelection: mutable module WeakSet"),
    expect.stringContaining("perModule: mutable module Map"),
  ]);
});

it("hard rule 3: allows immutable tables, type declarations and per-instance collections", () => {
  expect(
    check(`
    export const mode = "preview";
    export const columns = Object.freeze({ first: "a" });
    export const ids: ReadonlySet<string> = new Set(["move", "select"]);
    type State = Map<string, number>;
    declare let external: number;
    export function createView() {
      let next = 0;
      const items: State = new Map();
      return { items, next: () => ++next };
    }
    export class View {
      private items = new WeakMap<object, object>();
    }
  `),
  ).toEqual([]);
});

it("hard rule 3: client sources have no module-scope instance state", () => {
  expect(clientModuleState(path.resolve(import.meta.dirname, "../.."))).toEqual([]);
});

// Antigravity's script was deleted with its scratch checkout. These cases reconstruct
// its 32-probe matrix from the report, including each named edge case.
it.each([
  ["module let", "let x = 0; export function tick() { return ++x; }", /x: writable/],
  [
    "editor-keyed Map",
    "interface Editor {} const views = new Map<Editor, object>();",
    /views: mutable module Map/,
  ],
  [
    "lazy singleton",
    "let instance: object; export function get() { return instance ??= {}; }",
    /instance: writable/,
  ],
  ["IIFE Set", "const items = (() => new Set<string>())();", /items: mutable module Set/],
  ["frozen Map", "const items = Object.freeze(new Map());", /items: mutable module Map/],
  [
    "nested WeakMap",
    "const state = { cache: new WeakMap() };",
    /state\.cache: mutable module WeakMap/,
  ],
  ["destructured let", "export let [a, b] = [1, 2];", /writable module binding/],
  ["JavaScript let", "export let loaded = false;", /loaded: writable/, "js"],
  [
    "static counter",
    "export class Store { static count = 0; }",
    /Store\.count: writable static field/,
  ],
  [
    "static Map with a fixed binding",
    "export class Store { static readonly items = new Map(); }",
    /Store\.items: mutable module Map/,
  ],
  [
    "listener array push",
    "const listeners: Array<() => void> = []; export function subscribe(l: () => void) { listeners.push(l); }",
    /listeners: module state mutated/,
  ],
  [
    "object compound assignment",
    "export const state = { camera: 0 }; export function move() { state.camera += 1; }",
    /state: module state mutated/,
  ],
  [
    "dictionary index assignment",
    "const cache: Record<string, number> = {}; export function put(k: string) { cache[k] = 1; }",
    /cache: module state mutated/,
  ],
  [
    "null-prototype cache deletion",
    "const cache = Object.create(null); export function clear(k: string) { delete cache[k]; }",
    /cache: module state mutated/,
  ],
  [
    "Map subclass",
    "class Registry extends Map<string, number> {} export const cache = new Registry();",
    /cache: mutable module Map/,
  ],
  [
    "singleton holding a collection",
    "class Bus { private listeners = new Map(); } export const bus = new Bus();",
    /bus\.listeners: mutable module Map/,
  ],
  [
    "typed array mutation",
    "const bytes = new Uint8Array(4); export function mark() { bytes.set([5], 0); }",
    /bytes: module state mutated/,
  ],
  [
    "runtime namespace",
    "export namespace Bus { const listeners: string[] = []; export function add() { listeners.push('new'); } }",
    /listeners: module state mutated/,
  ],
  ["default-exported object", "export default { count: 0 };", /default: mutable default export/],
  [
    "globalThis assignment",
    "export function update() { globalThis.x = 1; }",
    /globalThis\.x: global state write/,
  ],
  [
    "module window listener",
    "window.addEventListener('resize', () => undefined);",
    /window\.addEventListener: module global listener/,
  ],
  ["frozen table", "export const table = Object.freeze({ one: 1 });", null],
  ["as const table", "export const table = [{ label: 'test' }] as const;", null],
  [
    "constants",
    "export const first = 1; const table = { display: 'test' }; export const label = table.display;",
    null,
  ],
  ["readonly map", "export const lookup: ReadonlyMap<string, number> = new Map([['a', 1]]);", null],
  [
    "readonly lookup type",
    "type Lookup = ReadonlySet<string>; export const keys: Lookup = new Set(['a']);",
    null,
  ],
  [
    "type-only and ambient declarations",
    "type Cache = Map<string, number>; interface Ref { table: Cache } declare let host: Ref; declare const mode: number;",
    null,
  ],
  [
    "factory and per-instance fields",
    "export function create() { let id = 0; return { entries: new Map(), next: () => ++id }; } export class View { private items = new WeakSet(); }",
    null,
  ],
  [
    "static frozen table",
    "export class Table { static readonly values = Object.freeze({ first: 1 }); }",
    null,
  ],
  ["top-level loop variable", "for (let index = 0; index < 3; ++index) Math.abs(index);", null],
  [
    "block and try variables",
    "{ let a = 0; a++; } try { let x = 1; x++; } catch { let y = 0; y++; }",
    null,
  ],
  [
    "Object.assign",
    "const state = { camera: 0 }; export function move() { Object.assign(state, { camera: 1 }); }",
    /state: module state mutated/,
  ],
])("TASK52-10..12: %s", (_name, source, diagnostic, extension) => {
  const findings = check(source, extension);
  if (diagnostic)
    expect(findings).toEqual(expect.arrayContaining([expect.stringMatching(diagnostic)]));
  else expect(findings).toEqual([]);
});

it.each([
  [
    "nested alias",
    "const root = { peers: [] as string[] }; export function open() { const peers = root.peers; peers.splice(0, 0, 'peer'); }",
    /root: module state mutated/,
  ],
  [
    "array index write",
    "const list = [0]; export function replace() { list[0] = 1; }",
    /list: module state mutated/,
  ],
  [
    "hoisted var",
    "if (Math.random() > 0.5) { var shared = 1; }",
    /shared: writable module binding/,
  ],
  [
    "static block",
    "class Cache { static readonly data = { save: true }; static { delete this.data.save; } }",
    /Cache\.data: module state mutated/,
  ],
  [
    "mutable singleton array",
    "class Bus { private stack = [0]; } export const bus = new Bus();",
    /bus\.stack: mutable module Array/,
  ],
  [
    "default singleton with a collection",
    "class Bus { private readonly queue = new Map(); } export default new Bus();",
    /default\.queue: mutable module Map/,
  ],
  [
    "block-local array assembly",
    "{ const parts = []; for (let i = 0; i < 3; i++) parts.push(i); }",
    null,
  ],
  [
    "global alias",
    "const host = window; export function clear() { Reflect.deleteProperty(host, 'scratch'); }",
    /window: global state write/,
  ],
  [
    "global IIFE listener",
    "(() => { globalThis.addEventListener('resize', () => undefined); })();",
    /globalThis\.addEventListener: module global listener/,
  ],
  [
    "instance listener and a shadowed name",
    "export function mount() { const update = () => undefined; window.addEventListener('resize', update); return () => window.removeEventListener('resize', update); } export function shadow(window: { local: number }) { window.local++; }",
    null,
  ],
])("TASK52-10..12: %s", (_name, source, diagnostic) => {
  const findings = check(source);
  if (diagnostic)
    expect(findings).toEqual(expect.arrayContaining([expect.stringMatching(diagnostic)]));
  else expect(findings).toEqual([]);
});

it.each([
  [
    "imported array",
    {
      "a.ts": "export const listeners = [];",
      "b.ts":
        'import { listeners } from "./a";\nexport function subscribe(listener: () => void) {\n  listeners.push(listener);\n}',
    },
    ["packages/react/src/b.ts:3:3: listeners: module state mutated"],
  ],
  [
    "renamed re-export through a local alias",
    {
      "a.ts": "export const listeners: Array<() => void> = [];",
      "barrel.ts": 'export { listeners as subscribers } from "./a";',
      "b.ts":
        'import { subscribers } from "./barrel";\nexport function subscribe() {\n  const alias = subscribers;\n  alias.push(() => undefined);\n}',
    },
    ["packages/react/src/b.ts:4:3: listeners: module state mutated"],
  ],
  [
    "property assignment through a namespace import",
    {
      "a.ts": "export const state = { count: 0 };",
      "b.ts": 'import * as shared from "./a";\nshared.state.count = 1;',
    },
    ["packages/react/src/b.ts:2:1: state: module state mutated"],
  ],
  [
    "reading and copying an imported array",
    {
      "a.ts": 'export const labels = ["first"];',
      "b.ts":
        'import { labels } from "./a";\nexport function addLabel() { const copy = [...labels]; copy.push("second"); return copy; }',
    },
    [],
  ],
])("TASK53-01: %s", (_name, modules, expected) => {
  expect(checkModules(modules)).toEqual(expected);
});

it.each([
  [
    "a module object and array captured through a handler-local alias",
    `const box = { count: 0 };
     const listeners: Array<() => void> = [];
     export function subscribe(listener: () => void) {
       return () => { const list = listeners; list.push(listener); box.count++; };
     }`,
    [
      "/fixture.ts:4:47: listeners: module state mutated",
      "/fixture.ts:4:68: box: module state mutated",
    ],
  ],
  [
    "an IIFE returning a closure that mutates its private listener array",
    `export const listen = (() => {
       const listeners: Array<() => void> = [];
       return (listener: () => void) => { listeners.push(listener); };
     })();`,
    ["/fixture.ts:3:43: listeners: module state mutated"],
  ],
  [
    "an IIFE returning a named closure over a writable local",
    `export const next = (function () {
       let count = 0;
       function step() { return ++count; }
       return step;
     })();`,
    ["/fixture.ts:3:33: count: module state mutated"],
  ],
  [
    "a module-initialized factory retaining object state in an exported method",
    `function create() {
       const state = { count: 0 };
       return { increment() { state.count += 1; } };
     }
     export const singleton = create();`,
    ["/fixture.ts:3:31: state: module state mutated"],
  ],
  [
    "a parameter retained by a module-initialized callback",
    `const listeners: Array<() => void> = [];
     export default ((list: Array<() => void>) => {
       return (listener: () => void) => { list.push(listener); };
     })(listeners);`,
    ["/fixture.ts:3:43: list: module state mutated"],
  ],
  [
    "an escaped closure calling a named helper that writes captured state",
    `export const next = (() => {
       let count = 0;
       const increment = () => { count += 1; };
       return () => { increment(); return count; };
     })();`,
    [expect.stringMatching(/count: module state mutated$/)],
  ],
  [
    "a factory returning a per-instance closure",
    `export function create() {
       let count = 0;
       const listeners: Array<() => void> = [];
       return (listener: () => void) => { listeners.push(listener); return ++count; };
     }`,
    [],
  ],
  [
    "an IIFE inside a factory creating per-instance state",
    `export const create = () => (() => {
       let count = 0;
       return () => ++count;
     })();`,
    [],
  ],
  [
    "a module IIFE creating only the factory, with per-instance state inside it",
    `export const create = (() => {
       const initial = 0;
       return () => {
         let count = initial;
         const state = { count: initial };
         return () => { state.count++; return ++count; };
       };
     })();`,
    [],
  ],
  [
    "writes that only assemble initialization state before the reader escapes",
    `export const read = (() => {
       let count = 0;
       const entries: number[] = [];
       [1, 2].forEach((item) => { entries.push(item); count++; });
       return () => count + entries.length;
     })();`,
    [],
  ],
])("closure capture: %s", (_name, source, expected) => {
  expect(check(source)).toEqual(expected);
});

function checkModules(modules) {
  const root = mkdtempSync(path.join(tmpdir(), "blanco-client-state-"));
  try {
    const source = path.join(root, "packages", "react", "src");
    mkdirSync(source, { recursive: true });
    for (const [filename, contents] of Object.entries(modules)) {
      writeFileSync(path.join(source, filename), contents);
    }
    return clientModuleState(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

it.each([
  [
    "a retained factory call through a re-export",
    'import { makeCounter } from "./barrel"; export const count = makeCounter();',
    ["packages/react/src/factory.ts:2:16: count: module state mutated"],
  ],
  [
    "an imported factory called only per instance",
    'import { makeCounter } from "./barrel"; export const create = () => makeCounter();',
    [],
  ],
])("closure capture: %s", (_name, consumer, expected) => {
  expect(
    checkModules({
      "factory.ts": "export function create() { let count = 0;\n  return () => ++count; }",
      "barrel.ts": 'export { create as makeCounter } from "./factory";',
      "consumer.ts": consumer,
    }),
  ).toEqual(expected);
});
