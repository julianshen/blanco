import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { font } from "@blanco/theme";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

function packageDir(name: string): string {
  return dirname(require.resolve(`${name}/package.json`));
}

interface Face {
  readonly family: string;
  readonly swap: boolean;
  readonly range: boolean;
  readonly sources: readonly string[];
}

function faces(css: string): readonly Face[] {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => {
    const body = match[1] ?? "";
    const family = /font-family:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "";
    const sources = [...body.matchAll(/url\(([^)]+)\)/g)].map((source) =>
      (source[1] ?? "").trim().replace(/^["']|["']$/g, ""),
    );
    return {
      family,
      swap: body.includes("font-display: swap;"),
      range: body.includes("unicode-range:"),
      sources,
    };
  });
}

function cssFile(packageName: string, file: string): string {
  return readFileSync(join(packageDir(packageName), file), "utf8");
}

describe("R-27, ADR-02: self-hosted UI fonts", () => {
  it("ships the Inter and Noto Sans TC variable faces with swap and unicode ranges", () => {
    const inter = faces(cssFile("@fontsource-variable/inter", "wght.css"));
    const noto = faces(cssFile("@fontsource-variable/noto-sans-tc", "wght.css"));
    expect(inter.length).toBeGreaterThan(0);
    expect(noto.length).toBeGreaterThan(100);
    for (const face of [...inter, ...noto]) {
      expect(face.family).toMatch(/^(?:'Inter Variable'|'Noto Sans TC Variable')$/);
      expect(face.swap).toBe(true);
      expect(face.range).toBe(true);
      expect(face.sources.length).toBeGreaterThan(0);
    }
  });

  it("keeps every face local so the demo needs no font CDN", () => {
    for (const [packageName, file] of [
      ["@fontsource-variable/inter", "wght.css"],
      ["@fontsource-variable/noto-sans-tc", "wght.css"],
    ] as const) {
      const directory = packageDir(packageName);
      for (const face of faces(cssFile(packageName, file)))
        for (const source of face.sources) {
          expect(source).not.toMatch(/^https?:/);
          expect(existsSync(join(directory, source))).toBe(true);
        }
    }
  });

  it("records both SIL OFL licences", () => {
    for (const packageName of ["@fontsource-variable/inter", "@fontsource-variable/noto-sans-tc"]) {
      const metadata = JSON.parse(
        readFileSync(join(packageDir(packageName), "metadata.json"), "utf8"),
      ) as { readonly license?: { readonly type?: string } };
      expect(metadata.license?.type).toBe("OFL-1.1");
      expect(existsSync(join(packageDir(packageName), "LICENSE"))).toBe(true);
    }
  });

  it("uses the font.ui token and loads both packages before the system fallbacks", () => {
    const css = readFileSync(new URL("./fonts.css", import.meta.url), "utf8");
    expect(css).toContain('@import "@fontsource-variable/inter/wght.css";');
    expect(css).toContain('@import "@fontsource-variable/noto-sans-tc/wght.css";');
    expect(css).toContain("font-family: var(--demo-font-ui);");
    expect(font.ui).toContain('"Inter", "Noto Sans TC", -apple-system');
    expect(font.ui).toContain('"PingFang TC", sans-serif');
  });
});
