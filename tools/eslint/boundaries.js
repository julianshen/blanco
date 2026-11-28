import fs from "node:fs";
import path from "node:path";
import { builtinModules } from "node:module";
import { findPolicy, matches } from "./policy.js";

const builtins = new Set(builtinModules);
const manifestCache = new Map();

function findManifest(startDir) {
  let dir = startDir;
  for (;;) {
    if (manifestCache.has(dir)) return manifestCache.get(dir);
    const file = path.join(dir, "package.json");
    if (fs.existsSync(file)) {
      const found = { dir, json: JSON.parse(fs.readFileSync(file, "utf8")) };
      manifestCache.set(dir, found);
      return found;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function packageNameOf(specifier) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

function isInside(child, parent) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function isDeclaredSubpath(manifestJson, subpath) {
  const exportsField = manifestJson.exports;
  return typeof exportsField === "object" && exportsField !== null && `.${subpath}` in exportsField;
}

function isTestFile(filename) {
  return /\.test\.[cm]?[jt]sx?$/.test(filename);
}

// Build and test tooling configuration (vite.config.mjs, playwright.config.mjs) imports the dev
// tools it configures, which are devDependencies of the package.
function isToolingConfig(filename) {
  return /(^|[\\/])[\w-]+\.config\.[cm]?[jt]s$/.test(filename);
}

export const boundaries = {
  meta: {
    type: "problem",
    docs: { description: "Enforce the Blanco package dependency table (architecture spec p4)" },
    schema: [],
    messages: {
      internal:
        "{{from}} must not import {{target}}: {{why}}. Allowed workspace imports: {{allowed}}.",
      forbidden: "{{from}} must not import '{{target}}': {{why}}.",
      node: "{{from}} must not import Node builtin '{{target}}': it runs in the browser.",
      undeclared:
        "'{{target}}' is not declared in {{from}}'s package.json. Add it there before importing.",
      deep: "Import {{target}} through its package entry point, not a deep path.",
      escape: "Relative import '{{target}}' leaves {{scope}}. Import the package by name instead.",
    },
  },
  create(context) {
    const filename = context.filename;
    const manifest = findManifest(path.dirname(filename));
    if (!manifest?.json.name) return {};
    const base = findPolicy(manifest.json.name);
    if (!base) return {};

    const from = manifest.json.name;
    const pure = base.pureSubtree;
    const pureDir = pure ? path.join(manifest.dir, pure.dir) : undefined;
    const inPure = pureDir !== undefined && isInside(filename, pureDir);
    const active = inPure ? { ...base, ...pure } : base;
    const scopeDir = inPure ? pureDir : manifest.dir;
    const scopeName = inPure ? `${from}/${pure.dir}` : from;
    const declared = new Set([
      ...Object.keys(manifest.json.dependencies ?? {}),
      ...Object.keys(manifest.json.peerDependencies ?? {}),
      ...(isToolingConfig(filename) ? Object.keys(manifest.json.devDependencies ?? {}) : []),
    ]);

    function check(node) {
      if (node?.type !== "Literal" || typeof node.value !== "string") return;
      const target = node.value;

      if (target.startsWith(".")) {
        const resolved = path.resolve(path.dirname(filename), target);
        if (!isInside(resolved, scopeDir)) {
          context.report({ node, messageId: "escape", data: { target, scope: scopeName } });
        }
        return;
      }

      if (target.startsWith("node:") || builtins.has(target)) {
        if (!active.node && !isTestFile(filename)) {
          context.report({ node, messageId: "node", data: { from: scopeName, target } });
        }
        return;
      }

      const name = packageNameOf(target);
      if (active.forbid.some((pattern) => matches(pattern, name))) {
        context.report({
          node,
          messageId: "forbidden",
          data: { from: scopeName, target, why: active.why },
        });
        return;
      }

      if (name.startsWith("@blanco/")) {
        if (name === from) {
          const selfAllowed = !inPure || target === `${from}/${path.basename(pure.dir)}`;
          if (!selfAllowed) {
            context.report({ node, messageId: "escape", data: { target, scope: scopeName } });
          } else if (
            target !== from &&
            !isDeclaredSubpath(manifest.json, target.slice(from.length))
          ) {
            context.report({ node, messageId: "deep", data: { target } });
          }
          return;
        }
        const allowed = active.internal.some(
          (pattern) => matches(pattern, target) || matches(pattern, name),
        );
        const exact = active.internal.some((pattern) => matches(pattern, target));
        if (!allowed) {
          context.report({
            node,
            messageId: "internal",
            data: {
              from: scopeName,
              target,
              why: active.why,
              allowed: active.internal.map(String).join(", ") || "none",
            },
          });
        } else if (target !== name && !exact) {
          context.report({ node, messageId: "deep", data: { target } });
        }
        return;
      }

      if (isTestFile(filename)) return;
      if (!declared.has(name)) {
        context.report({ node, messageId: "undeclared", data: { from, target } });
      }
    }

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      TSImportType: (node) => check(node.source ?? node.argument?.literal),
      CallExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "require") {
          check(node.arguments[0]);
        }
      },
    };
  },
};

export default { rules: { boundaries } };
