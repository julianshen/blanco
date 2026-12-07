import { Blob } from "node:buffer";
import { inject } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    emptyPostgres: string;
  }
}

// initdb builds the same PostgreSQL system catalogs for every empty in-memory server.
// Snapshot them once per test run, before any Blanco schema or user data exists.
export async function setup(project: TestProject): Promise<void> {
  const db = await PGlite.create();
  try {
    const image = await db.dumpDataDir("none");
    await mkdir(project.tmpDir, { recursive: true });
    const path = join(project.tmpDir, "empty-postgres.tar");
    await writeFile(path, new Uint8Array(await image.arrayBuffer()));
    project.provide("emptyPostgres", path);
  } finally {
    await db.close();
  }
}

export async function emptyPostgresImage(): Promise<Blob> {
  return new Blob([await readFile(inject("emptyPostgres"))]);
}
