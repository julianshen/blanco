import { strToU8, zipSync } from "fflate";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const CELL_WIDTH = 57;
const CELL_HEIGHT = 75;
const NODE_WIDTH = 46;
const NODE_HEIGHT = 58;
const BOARD_COLUMNS = 100;
const BOARD_ROWS = 100;
const OPEN_TEXT_LENGTH = 10_000;

const KINDS = [
  "core.sticky",
  "core.rect",
  "core.ellipse",
  "core.diamond",
  "core.triangle",
  "core.star",
  "core.callout",
  "core.blockArrow",
  "core.text",
];
const STICKY_COLORS = ["yellow", "purple", "green"];
const WORDS = [
  "canvas",
  "diagram",
  "review",
  "measure",
  "sample",
  "object",
  "board",
  "frame",
  "layout",
  "cursor",
];

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function orderKey(index) {
  return `${index.toString(36).padStart(6, "0")}h`;
}

function phrase(random, minimum) {
  let text = "";
  while (text.length < minimum) text += `${WORDS[Math.floor(random() * WORDS.length)]} `;
  return text.trim();
}

function nodeFor(index, random) {
  const column = index % BOARD_COLUMNS;
  const row = Math.floor(index / BOARD_COLUMNS);
  const type = KINDS[Math.floor(random() * KINDS.length)];
  const label = phrase(random, 12);
  const common = {
    id: `node-${index.toString().padStart(5, "0")}`,
    type,
    v: 1,
    parentId: null,
    order: orderKey(index),
    pose: {
      x: column * CELL_WIDTH + 5,
      y: row * CELL_HEIGHT + 8,
      w: NODE_WIDTH,
      h: NODE_HEIGHT,
      r: 0,
    },
    assetIds: [],
  };
  if (type === "core.sticky")
    return {
      ...common,
      props: { color: STICKY_COLORS[Math.floor(random() * STICKY_COLORS.length)] },
      texts: { body: label },
    };
  if (type === "core.text") return { ...common, props: { align: "left" }, texts: { body: label } };
  return { ...common, props: { fill: null, stroke: "border.strong" }, texts: { label } };
}

function edgeFor(index, random) {
  const column = index % BOARD_COLUMNS;
  const row = Math.floor(index / BOARD_COLUMNS);
  const x = column * CELL_WIDTH + 5;
  const y = row * CELL_HEIGHT + 8;
  return {
    id: `edge-${index.toString().padStart(5, "0")}`,
    type: "core.connector",
    v: 1,
    order: orderKey(index),
    a: { kind: "point", x: x + 6, y: y + 10 },
    b: { kind: "point", x: x + NODE_WIDTH - 6, y: y + NODE_HEIGHT - 10 },
    props: { route: random() < 0.5 ? "straight" : "elbow", endArrow: "arrow" },
    texts: {},
  };
}

function boardScene(seed) {
  const random = seededRandom(seed);
  const nodes = [];
  const edges = [];
  const total = BOARD_COLUMNS * BOARD_ROWS;
  for (let index = 0; index < total; index++) {
    if (index % 5 === 0) edges.push(edgeFor(index, random));
    else nodes.push(nodeFor(index, random));
  }
  return {
    format: "blanco",
    version: 1,
    id: `perf-board-${String(seed)}`,
    title: `Perf board ${String(seed)}`,
    plugins: [],
    nodes,
    edges,
    assets: [],
  };
}

function openScene(seed) {
  const random = seededRandom(seed);
  const nodes = [];
  for (let index = 0; index < 200; index++) {
    const column = index % 20;
    const row = Math.floor(index / 20);
    let body = phrase(random, 32);
    while (body.length < OPEN_TEXT_LENGTH) body += ` ${phrase(random, OPEN_TEXT_LENGTH)}`;
    nodes.push({
      id: `open-${index.toString().padStart(3, "0")}`,
      type: "core.text",
      v: 1,
      parentId: null,
      order: orderKey(index),
      pose: { x: column * 240, y: row * 80, w: 220, h: 60, r: 0 },
      props: { align: "left" },
      texts: { body: body.slice(0, OPEN_TEXT_LENGTH) },
      assetIds: [],
    });
  }
  return {
    format: "blanco",
    version: 1,
    id: `perf-open-${String(seed)}`,
    title: `Perf open ${String(seed)}`,
    plugins: [],
    nodes,
    edges: [],
    assets: [],
  };
}

function parseArguments(argv) {
  const options = { preset: "board", seed: 39, out: null };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === "--preset" && value) {
      if (value !== "board" && value !== "open") throw new Error(`Unknown preset ${value}`);
      options.preset = value;
      index++;
    } else if (flag === "--seed" && value) {
      const seed = Number(value);
      if (!Number.isSafeInteger(seed) || seed < 0) throw new Error(`Invalid seed ${value}`);
      options.seed = seed;
      index++;
    } else if (flag === "--out" && value) {
      options.out = value;
      index++;
    } else {
      throw new Error(`Unknown argument ${flag}`);
    }
  }
  if (!options.out) throw new Error("--out is required");
  return options;
}

export function generate(preset, seed) {
  return preset === "open" ? openScene(seed) : boardScene(seed);
}

export function encode(scene) {
  const json = JSON.stringify(scene);
  return zipSync({ "scene.json": strToU8(json) }, { level: 0, mtime: new Date(1980, 0, 1) });
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const scene = generate(options.preset, options.seed);
  const bytes = encode(scene);
  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, bytes);
  process.stdout.write(
    `${options.out} ${String(bytes.length)} bytes ${String(scene.nodes.length)} nodes ${String(scene.edges.length)} edges\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
