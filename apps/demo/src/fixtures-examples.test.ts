import { expect, it } from "vitest";
import { examples } from "./examples";

const EIGHT_PLUGINS = [
  "blanco.architecture",
  "blanco.fab",
  "blanco.flow",
  "blanco.kanban",
  "blanco.org",
  "blanco.rack",
  "blanco.sequence",
  "blanco.workshop",
] as const;

it("D-01: eight example boards cover the eight reference plugins", () => {
  const covered = new Set(
    examples
      .map(({ plugin }) => plugin.manifest.id)
      .filter((id) => (EIGHT_PLUGINS as readonly string[]).includes(id)),
  );
  expect([...covered].sort()).toEqual([...EIGHT_PLUGINS].sort());
  expect(covered.size).toBe(8);
  expect(examples.filter(({ id }) => id === "table")).not.toHaveLength(0);
});
