import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { findEngineTypes, workspacePublicTypes } from "./public-types.js";

const entry = { name: "@example/public", fileName: "/fixture/index.ts" };

function fixture(source) {
  const files = new Map([
    [entry.fileName, source],
    [
      "/fixture/node_modules/konva/index.d.ts",
      "export interface Node { id: string }; export type Handle = string; export const engineKey: unique symbol;",
    ],
    [
      "/fixture/node_modules/@radix-ui/react-dropdown-menu/index.d.ts",
      "export interface TriggerProps { open: boolean }",
    ],
    ["/fixture/node_modules/react-konva/index.d.ts", "export interface Shape { kind: string }"],
    ["/fixture/node_modules/yjs/index.d.ts", "export class Doc { title: string }"],
    ["/fixture/node_modules/lib0/index.d.ts", "export interface Decoder { offset: number }"],
    ["/fixture/node_modules/y-protocols/index.d.ts", "export interface Awareness { id: number }"],
    [
      "/fixture/node_modules/bridge/index.d.ts",
      'export { Node as NativeNode } from "konva"; export interface Binding { stage: import("konva").Node }',
    ],
  ]);
  const directories = new Set(
    [...files.keys()].flatMap((file) => {
      const directories = [];
      for (let dir = path.posix.dirname(file); dir !== "/"; dir = path.posix.dirname(dir)) {
        directories.push(dir);
      }
      return directories;
    }),
  );
  const options = { strict: true, types: [], target: ts.ScriptTarget.ES2023 };
  const host = ts.createCompilerHost(options);
  const { readFile, fileExists, directoryExists, getSourceFile } = host;
  host.readFile = (file) => files.get(file) ?? readFile(file);
  host.fileExists = (file) => files.has(file) || fileExists(file);
  host.directoryExists = (dir) => directories.has(dir) || directoryExists(dir);
  host.getSourceFile = (file, ...args) =>
    files.has(file)
      ? ts.createSourceFile(file, files.get(file), args[0], true)
      : getSourceFile(file, ...args);
  return ts.createProgram([entry.fileName], options, host);
}

describe("hard rule 2: public type walker", () => {
  const program = fixture(`
    import { engineKey, type Node, type Handle } from "konva";
    import type { Shape } from "react-konva";
    import type { Decoder } from "lib0";
    import { Doc } from "yjs";
    import type { TriggerProps } from "@radix-ui/react-dropdown-menu";
    import type { Awareness } from "y-protocols";
    export { NativeNode as ReExport } from "bridge";
    export * as Native from "bridge";
    export interface HeaderLeak { more: TriggerProps }
    export interface Direct { node: Node }
    export interface Indirect { binding: import("bridge").Binding }
    export const inferred = () => ({ doc: new Doc() });
    export interface MapLeak { nodes: ReadonlyMap<string, Node> }
    declare const native: Node;
    export const inferredMap = () => new Map([["a", native]]);
    export interface Callable { (shape: Shape): void }
    export interface Constructable { new (): Decoder }
    export interface Derived extends Awareness {}
    export type Alias = Handle;
    export type Indexed = Node["id"];
    export interface KeyLeak { [engineKey]: string }
    export interface Generic<T extends Node = Node> { value?: T }
    export type Conditional<T> = T extends string ? Node : number;
    declare function generic<T>(): Conditional<T>;
    export const genericResult = <T>() => generic<T>();
    interface Loop<T> { next?: Loop<Loop<T>>; value: T }
    type AliasLoop<T> = { next?: AliasLoop<AliasLoop<T>>; value: T };
    export interface Safe {
      loop: Loop<string>;
      aliasLoop: AliasLoop<string>;
      transform(value: Map<string, number>): Date;
    }
    export const implementationOnly = (): string => new Doc().title;
    export class SafeClass {
      #document = new Doc();
      private internal = new Doc();
      title = this.#document.title + this.internal.title;
    }
    export function overloaded(): string;
    export function overloaded(): string | Doc { return "safe"; }
    export class SetterLeak {
      get value(): string { return ""; }
      set value(input: string | Doc) { void input; }
    }
    export class ProtectedLeak {
      protected document = new Doc();
    }
  `);
  const problems = () => findEngineTypes(program, [entry]);

  it.each([
    ["Direct", /node.*konva/],
    ["HeaderLeak", /more.*@radix-ui/],
    ["Indirect", /binding.*stage.*konva/],
    ["inferred", /return.*doc.*yjs/],
    ["MapLeak", /nodes.*type argument.*konva/],
    ["inferredMap", /return.*type argument.*konva/],
    ["Callable", /shape.*react-konva/],
    ["Constructable", /construct.*return.*lib0/],
    ["Derived", /extends.*y-protocols/],
    ["ReExport", /konva/],
    ["Native", /NativeNode.*konva/],
    ["Alias", /Handle.*konva/],
    ["Indexed", /Node.*konva/],
    ["KeyLeak", /key.*engineKey.*konva/],
    ["Generic", /extends.*konva/],
    ["genericResult", /return.*Conditional.*konva/],
    ["ProtectedLeak", /document.*yjs/],
    ["SetterLeak", /value.*set.*parameter input.*yjs/],
  ])("hard rule 2: explains the type path from %s", (name, chain) => {
    expect(problems()).toContainEqual(
      expect.stringMatching(new RegExp(`^@example/public\\.${name} -> .*${chain.source}`)),
    );
  });

  it("hard rule 2: accepts recursive safe types and ignores implementation-only values", () => {
    expect(
      problems().filter((problem) =>
        /\.(Safe|SafeClass|implementationOnly|overloaded) /.test(problem),
      ),
    ).toEqual([]);
  });
});

it("hard rule 2: workspace public types have no Konva, Yjs or Radix declarations", () => {
  expect(workspacePublicTypes(path.resolve(import.meta.dirname, "../.."))).toEqual([]);
});

it("TASK50-01: rejects a missing public entry", () => {
  expect(() =>
    findEngineTypes(fixture("export type Safe = string;"), [
      { ...entry, fileName: "/fixture/missing.ts" },
    ]),
  ).toThrow(/Could not inspect @example\/public at \/fixture\/missing\.ts/);
});

it("TASK50-01: rejects syntactically invalid public declarations", () => {
  const program = fixture("export interface Broken { stage:");
  expect(() => findEngineTypes(program, [entry])).toThrow(
    /\/fixture\/index\.ts\(1,\d+\): error TS1110: Type expected/,
  );
});

it.each(["konva", "yjs"])(
  "TASK50-01: rejects invalid %s references that the walker would see as any",
  (engine) => {
    const program = fixture(`export type Broken = import("${engine}").NoSuchMember;`);
    expect(() => findEngineTypes(program, [entry])).toThrow(
      /\/fixture\/index\.ts\(1,\d+\): error TS2694:.*has no exported member 'NoSuchMember'/,
    );
  },
);
