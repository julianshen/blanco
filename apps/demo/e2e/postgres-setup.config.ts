import { PGlite } from "@electric-sql/pglite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Playwright runs setup once, before spawning any workers. The closed cluster
// contains PostgreSQL catalogs only. Each backend applies Blanco's real schema.
export async function setup(): Promise<() => Promise<void>> {
  const dir = await mkdtemp(join(tmpdir(), "blanco-browser-suite-"));
  const cleanup = async (): Promise<void> => {
    delete process.env["BLANCO_E2E_POSTGRES_DIR"];
    await rm(dir, { recursive: true, force: true });
  };
  try {
    const db = await PGlite.create(join(dir, "empty"));
    await db.close();
    process.env["BLANCO_E2E_POSTGRES_DIR"] = dir;
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export { setup as default };
