import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";
import blanco from "./boundaries.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const isolated = new ESLint({
  cwd: root,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: { parser: tseslint.parser },
      plugins: { blanco },
      rules: { "blanco/boundaries": "error" },
    },
  ],
});

async function messageIds(file, code) {
  const [result] = await isolated.lintText(code, { filePath: path.join(root, file) });
  return result.messages.map((message) => message.messageId);
}

const rejected = [
  ["demo source imports a devDependency", "apps/demo/src/a.ts", 'import "vite";', "undeclared"],
  ["model imports react", "packages/model/src/a.ts", 'import "react";', "forbidden"],
  [
    "model imports yjs types",
    "packages/model/src/a.ts",
    'import type { Doc } from "yjs";',
    "forbidden",
  ],
  ["model imports geometry", "packages/model/src/a.ts", 'import "@blanco/geometry";', "internal"],
  ["model imports a Node builtin", "packages/model/src/a.ts", 'import "node:fs";', "node"],
  ["geometry imports konva", "packages/geometry/src/a.ts", 'import "konva";', "forbidden"],
  ["rules imports editor", "packages/rules/src/a.ts", 'import "@blanco/editor";', "internal"],
  ["session imports yjs", "packages/session/src/a.ts", 'import "yjs";', "forbidden"],
  ["editor imports react", "packages/editor/src/a.ts", 'import "react";', "forbidden"],
  [
    "editor imports the local adapter",
    "packages/editor/src/a.ts",
    'import "@blanco/local";',
    "internal",
  ],
  [
    "editor imports konva package",
    "packages/editor/src/a.ts",
    'import "@blanco/konva";',
    "internal",
  ],
  ["local imports react", "packages/local/src/a.ts", 'import "react";', "forbidden"],
  ["local imports yjs", "packages/local/src/a.ts", 'import "yjs";', "forbidden"],
  [
    "shared-client imports react",
    "packages/shared-client/src/a.ts",
    'import "react";',
    "forbidden",
  ],
  [
    "shared-client imports editor",
    "packages/shared-client/src/a.ts",
    'import "@blanco/editor";',
    "internal",
  ],
  ["react imports yjs", "packages/react/src/a.tsx", 'import "yjs";', "forbidden"],
  [
    "react imports shared-client",
    "packages/react/src/a.tsx",
    'import "@blanco/shared-client";',
    "internal",
  ],
  ["plugin imports yjs", "plugins/kanban/src/a.ts", 'import "yjs";', "forbidden"],
  [
    "plugin imports the local adapter",
    "plugins/kanban/src/a.ts",
    'import "@blanco/local";',
    "internal",
  ],
  [
    "plugin deep-imports editor",
    "plugins/kanban/src/a.ts",
    'import "@blanco/editor/src/x";',
    "deep",
  ],
  ["plugin rules import react", "plugins/kanban/src/rules/a.ts", 'import "react";', "forbidden"],
  [
    "plugin rules import editor",
    "plugins/kanban/src/rules/a.ts",
    'import "@blanco/editor";',
    "internal",
  ],
  ["plugin rules import plugin UI", "plugins/kanban/src/rules/a.ts", 'import "../view";', "escape"],
  [
    "plugin rules import plugin UI by package name",
    "plugins/kanban/src/rules/a.ts",
    'import "@blanco/plugin-kanban";',
    "escape",
  ],
  [
    "plugin rules deep-import plugin UI by package name",
    "plugins/kanban/src/rules/a.ts",
    'import "@blanco/plugin-kanban/src/index";',
    "escape",
  ],
  [
    "plugin UI deep-imports itself by package name",
    "plugins/kanban/src/a.ts",
    'import "@blanco/plugin-kanban/src/view";',
    "deep",
  ],
  ["demo imports konva directly", "apps/demo/src/a.tsx", 'import "konva";', "forbidden"],
  ["server imports react", "apps/server/src/a.ts", 'import "react";', "forbidden"],
  [
    "server imports plugin UI entry",
    "apps/server/src/a.ts",
    'import "@blanco/plugin-kanban";',
    "internal",
  ],
  ["server imports editor", "apps/server/src/a.ts", 'import "@blanco/editor";', "internal"],
  [
    "worker imports shared-client",
    "apps/worker/src/a.ts",
    'import "@blanco/shared-client";',
    "internal",
  ],
  [
    "relative import leaves the package",
    "packages/geometry/src/a.ts",
    'import "../../model/src/index";',
    "escape",
  ],
  ["undeclared third-party import", "packages/model/src/a.ts", 'import "lodash";', "undeclared"],
  ["dynamic import", "packages/model/src/a.ts", 'void import("react");', "forbidden"],
  ["re-export", "packages/model/src/a.ts", 'export * from "@blanco/editor";', "internal"],
  [
    "import type expression",
    "packages/model/src/a.ts",
    'export type A = import("yjs").Doc;',
    "forbidden",
  ],
  ["rules imports theme", "packages/rules/src/a.ts", 'import "@blanco/theme";', "internal"],
  ["editor imports theme", "packages/editor/src/a.ts", 'import "@blanco/theme";', "internal"],
  [
    "plugin rules import theme",
    "plugins/kanban/src/rules/a.ts",
    'import "@blanco/theme";',
    "internal",
  ],
  ["server imports theme", "apps/server/src/a.ts", 'import "@blanco/theme";', "internal"],
  [
    "react imports the shared test authority",
    "packages/react/src/a.tsx",
    'import "@blanco/shared-client/testing";',
    "internal",
  ],
  [
    "plugin imports the shared test authority",
    "plugins/kanban/src/a.tsx",
    'import "@blanco/shared-client/testing";',
    "internal",
  ],
];

const accepted = [
  ["geometry imports model", "packages/geometry/src/a.ts", 'import "@blanco/model";'],
  ["editor imports session", "packages/editor/src/a.ts", 'import "@blanco/session";'],
  ["konva imports theme", "packages/konva/src/a.ts", 'import "@blanco/theme";'],
  ["react imports theme", "packages/react/src/a.tsx", 'import "@blanco/theme";'],
  ["export imports theme", "packages/export/src/a.ts", 'import "@blanco/theme";'],
  ["plugin UI imports theme", "plugins/kanban/src/a.tsx", 'import "@blanco/theme";'],
  ["demo imports theme", "apps/demo/src/a.tsx", 'import "@blanco/theme";'],
  ["sibling relative import", "packages/model/src/a/b.ts", 'import "../c";'],
  ["plugin imports react package", "plugins/kanban/src/a.tsx", 'import "@blanco/react";'],
  ["plugin UI imports its own rules", "plugins/kanban/src/a.ts", 'import "./rules/index";'],
  [
    "plugin UI imports its own rules subpath by name",
    "plugins/kanban/src/a.ts",
    'import "@blanco/plugin-kanban/rules";',
  ],
  [
    "plugin rules import their own subpath by name",
    "plugins/kanban/src/rules/a.ts",
    'import "@blanco/plugin-kanban/rules";',
  ],
  [
    "plugin rules import rules framework",
    "plugins/kanban/src/rules/a.ts",
    'import "@blanco/rules";',
  ],
  ["demo imports a plugin", "apps/demo/src/a.tsx", 'import "@blanco/plugin-kanban";'],
  ["demo imports the konva package", "apps/demo/src/a.ts", 'import "@blanco/konva";'],
  ["demo imports plugin rules", "apps/demo/src/a.ts", 'import "@blanco/plugin-kanban/rules";'],
  [
    "demo e2e page imports the shared test authority",
    "apps/demo/e2e/a.tsx",
    'import "@blanco/shared-client/testing";',
  ],
  ["demo vite config imports a devDependency", "apps/demo/vite.config.mjs", 'import "vite";'],
  ["server imports plugin rules", "apps/server/src/a.ts", 'import "@blanco/plugin-kanban/rules";'],
  ["server imports a Node builtin", "apps/server/src/a.ts", 'import "node:crypto";'],
  ["test file imports vitest", "packages/model/src/a.test.ts", 'import "vitest";'],
];

describe("blanco/boundaries", () => {
  it.each(rejected)("rejects: %s", async (_name, file, code, messageId) => {
    expect(await messageIds(file, code)).toEqual([messageId]);
  });

  it.each(accepted)("accepts: %s", async (_name, file, code) => {
    expect(await messageIds(file, code)).toEqual([]);
  });
});

describe("root eslint config", () => {
  const project = new ESLint({ cwd: root });

  it.each([
    "packages/model/src/index.ts",
    "packages/react/src/index.ts",
    "plugins/kanban/src/rules/index.ts",
    "apps/server/src/index.ts",
  ])("enforces boundaries and bans suppressions in %s", async (file) => {
    const config = await project.calculateConfigForFile(path.join(root, file));
    expect(config.rules["blanco/boundaries"][0]).toBe(2);
    expect(config.rules["@typescript-eslint/ban-ts-comment"][0]).toBe(2);
    expect(config.linterOptions.noInlineConfig).toBe(true);
  });

  it("applies boundaries to plain JavaScript sources too", async () => {
    const config = await project.calculateConfigForFile(path.join(root, "packages/model/src/a.js"));
    expect(config.rules["blanco/boundaries"][0]).toBe(2);
  });

  it("keeps browser globals out of the editor and plugin rules", async () => {
    for (const file of ["packages/editor/src/index.ts", "plugins/kanban/src/rules/index.ts"]) {
      const config = await project.calculateConfigForFile(path.join(root, file));
      expect(config.rules["no-restricted-globals"][0]).toBe(2);
    }
  });
});
