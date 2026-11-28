import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const unique = (matches) => [...new Set(matches)].sort();

const review = read("docs/review.md");
const revisions = read("docs/specs/revisions.md");
const statusTable = review.slice(
  review.indexOf("## Status of every finding and decision"),
  review.indexOf("## Findings"),
);

describe("review and revisions stay in step", () => {
  it("every finding and open decision has a status row", () => {
    const raised = unique([
      ...[...review.matchAll(/^### (F-\d{2})/gm)].map((match) => match[1]),
      ...[...review.matchAll(/^\| (OD-\d{2}) /gm)].map((match) => match[1]),
    ]);
    const tracked = unique([...statusTable.matchAll(/^\| ((?:F|OD)-\d{2}) /gm)].map((m) => m[1]));
    expect(raised.length).toBeGreaterThan(0);
    expect(tracked).toEqual(raised);
  });

  it("every revision has a summary row, a body and a known status", () => {
    const bodies = unique([...revisions.matchAll(/^### (R-\d{2}) /gm)].map((match) => match[1]));
    const rows = [...revisions.matchAll(/^\| (R-\d{2}) \|[^|]*\| (\w+) /gm)];
    expect(unique(rows.map((row) => row[1]))).toEqual(bodies);
    for (const row of rows) {
      expect(["accepted", "proposed", "provisional"], row[1]).toContain(row[2]);
    }
  });

  it("every revision cited anywhere in docs or CLAUDE.md exists", () => {
    const defined = new Set([...revisions.matchAll(/^### (R-\d{2}) /gm)].map((match) => match[1]));
    const files = [
      "CLAUDE.md",
      "docs/review.md",
      "docs/specs/README.md",
      "docs/specs/product.md",
      "docs/specs/architecture.md",
      "docs/specs/sync-and-server.md",
      "docs/specs/domains.md",
      "docs/specs/contracts.md",
      "docs/specs/acceptance.md",
      "docs/reviews/DISPOSITION.md",
      "docs/design/design-system.md",
      "docs/design/screens.md",
    ];
    for (const file of files) {
      const cited = unique(read(file).match(/\bR-\d{2}\b/g) ?? []);
      expect(
        cited.filter((id) => !defined.has(id)),
        file,
      ).toEqual([]);
    }
  });

  it("screens are keyed by feature-map ids", () => {
    const featureIds = new Set(
      [...read(".claude/feature-map.yaml").matchAll(/^ {2}- id: (\S+)/gm)].map((m) => m[1]),
    );
    const sections = [...read("docs/design/screens.md").matchAll(/^## ([a-z]+(?:\.[a-z-]+)?)$/gm)];
    expect(sections.length).toBeGreaterThan(10);
    expect(sections.map((m) => m[1]).filter((id) => !featureIds.has(id))).toEqual([]);
  });
});
