import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import { findEngineTypes } from "./public-types.js";

it("hard rule 2: reports invalid engine types re-exported from another module", () => {
  const root = mkdtempSync(path.join(tmpdir(), "blanco-public-types-"));
  try {
    const entry = { name: "@example/public", fileName: path.join(root, "index.ts") };
    const types = path.join(root, "engine.d.ts");
    writeFileSync(types, 'declare module "yjs" { export class Doc {} }');
    writeFileSync(entry.fileName, 'export type { Broken } from "./broken";');
    writeFileSync(path.join(root, "broken.ts"), 'export type Broken = import("yjs").NoSuchMember;');
    const program = ts.createProgram([entry.fileName, types], {
      strict: true,
      types: [],
      target: ts.ScriptTarget.ES2023,
    });
    expect(program.getSemanticDiagnostics(program.getSourceFile(entry.fileName))).toEqual([]);
    expect(() => findEngineTypes(program, [entry])).toThrow(
      /broken\.ts\(1,\d+\): error TS2694:.*has no exported member 'NoSuchMember'/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
