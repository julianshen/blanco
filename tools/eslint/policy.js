// Module dependency policy. Source: Architecture and Interfaces spec p4
// ("Packages, dependencies and ownership"), p10 (plugin rule ownership), p26 (public types).
// `internal` is an allowlist of workspace packages. `forbid` lists third-party packages that are
// never allowed there, even when someone adds them to package.json. `node` permits Node builtins.

const UI = ["react", "react-dom", "konva", "react-konva"];
const KONVA = ["konva", "react-konva"];
const ENGINE = ["yjs", "lib0", /^y-/];

const MODEL = "@blanco/model";
const GEOMETRY = "@blanco/geometry";
const THEME = "@blanco/theme";
const RULES = "@blanco/rules";
const SESSION = "@blanco/session";
const EDITOR = "@blanco/editor";
const KONVA_PKG = "@blanco/konva";
const REACT_PKG = "@blanco/react";
const EXPORT = "@blanco/export";
const LOCAL = "@blanco/local";
const SHARED = "@blanco/shared-client";
// In-memory authority for browser tests of the shared adapter (TASK45-C02). Not a server.
const SHARED_TESTING = "@blanco/shared-client/testing";
const PLUGIN = /^@blanco\/plugin-[a-z0-9-]+$/;
const PLUGIN_RULES = /^@blanco\/plugin-[a-z0-9-]+\/rules$/;

export const policy = [
  {
    match: MODEL,
    internal: [],
    forbid: [...UI, ...ENGINE],
    node: false,
    why: "model is pure data contracts, reusable on the server (arch p4)",
  },
  {
    match: GEOMETRY,
    internal: [MODEL],
    forbid: [...UI, ...ENGINE],
    node: false,
    why: "geometry is pure numerical utilities, reusable on the server (arch p4)",
  },
  {
    match: THEME,
    internal: [],
    forbid: [...UI, ...ENGINE],
    node: false,
    why: "design tokens are data shared by rendering and UI (OD-12)",
  },
  {
    match: RULES,
    internal: [MODEL, GEOMETRY],
    forbid: [...UI, ...ENGINE],
    node: false,
    why: "rules run on both client and trusted server (arch p4, p10)",
  },
  {
    match: SESSION,
    internal: [MODEL],
    forbid: [...UI, ...ENGINE],
    node: false,
    why: "public SDK types are independent of Konva and Yjs (arch p26)",
  },
  {
    match: EDITOR,
    internal: [MODEL, GEOMETRY, RULES, SESSION],
    forbid: [...UI, ...ENGINE],
    node: false,
    why: "editor depends on model, geometry and the Session interface only (arch p4)",
  },
  {
    match: KONVA_PKG,
    internal: [MODEL, GEOMETRY, EDITOR, THEME],
    forbid: [...ENGINE],
    node: false,
    why: "rendering depends on editor and plugin view interfaces (arch p4)",
  },
  {
    match: EXPORT,
    internal: [MODEL, GEOMETRY, EDITOR, THEME],
    forbid: [...ENGINE],
    node: false,
    why: "export depends on editor and plugin view interfaces (arch p4)",
  },
  {
    match: REACT_PKG,
    internal: [MODEL, GEOMETRY, EDITOR, SESSION, KONVA_PKG, THEME],
    forbid: [...ENGINE],
    node: false,
    why: "react host layer depends on editor and plugin view interfaces (arch p4)",
  },
  {
    match: LOCAL,
    internal: [MODEL, GEOMETRY, RULES, SESSION],
    forbid: [...UI, ...ENGINE],
    node: false,
    why: "adapters depend on model, storage and transport ports, never React (arch p4)",
  },
  {
    match: SHARED,
    internal: [MODEL, GEOMETRY, RULES, SESSION],
    forbid: [...UI],
    node: false,
    why: "adapters depend on model, storage and transport ports, never React (arch p4)",
  },
  {
    match: PLUGIN,
    internal: [MODEL, GEOMETRY, RULES, EDITOR, REACT_PKG, THEME],
    forbid: [...ENGINE],
    node: false,
    why: "plugins use the public registry, commands and panel API only (arch p4)",
    // Files under src/rules are the trusted DomainRules shared with the server (arch p10).
    pureSubtree: {
      dir: "src/rules",
      internal: [MODEL, GEOMETRY, RULES],
      forbid: [...UI, ...ENGINE],
      why: "plugin domain rules also run on the trusted server (arch p10, ADR-05)",
    },
  },
  {
    match: "@blanco/demo",
    internal: [
      MODEL,
      EDITOR,
      REACT_PKG,
      KONVA_PKG,
      SESSION,
      LOCAL,
      SHARED,
      SHARED_TESTING,
      EXPORT,
      PLUGIN,
      PLUGIN_RULES,
      THEME,
    ],
    forbid: [...KONVA, ...ENGINE],
    node: false,
    why: "the demo is a host: public registry, commands and panel API only (arch p4)",
  },
  {
    match: "@blanco/server",
    internal: [MODEL, GEOMETRY, RULES, PLUGIN_RULES],
    forbid: [...UI],
    node: true,
    why: "the server runs trusted rules only and never executes plugin UI code (arch p4, ADR-05)",
  },
  {
    match: "@blanco/worker",
    internal: [MODEL, GEOMETRY, RULES, PLUGIN_RULES],
    forbid: [...UI],
    node: true,
    why: "the worker runs trusted rules only (arch p4)",
  },
];

export function matches(pattern, value) {
  return pattern instanceof RegExp ? pattern.test(value) : pattern === value;
}

export function findPolicy(packageName) {
  return policy.find((entry) => matches(entry.match, packageName));
}
