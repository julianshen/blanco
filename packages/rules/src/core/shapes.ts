import {
  shapeOutline,
  shapeOutlineContains,
  shapeLabelBox,
  shapeOutlinePorts,
  type OutlineShapeType,
  controlPoints,
  inkCurves,
  distancePointToSegment,
} from "@blanco/geometry";
import {
  parseObjectLink,
  canvasMetrics,
  sectionDisplayTitle,
  STICKY_GEOMETRY,
  stickyLayout,
} from "@blanco/model";
import type { JsonValue, Point, Pose, Result, SceneNode } from "@blanco/model";
import type { FieldIssue, Port, ShapeDefinition } from "../contracts";
import { CORE_SHAPE_DEFAULTS } from "./defaults";
import { supportedFillTokens } from "./style-colors";

const TEXT_ALIGNS = new Set<string>(["left", "center", "right"]);
const STICKY_COLORS = new Set([
  "yellow",
  "purple",
  "green",
  "orange",
  "pink",
  "coral",
  "blue",
  "teal",
  "lime",
  "violet",
  "grey",
]);
function incompatibleVersion(node: SceneNode, type: string): Result<SceneNode> {
  return {
    ok: false,
    problem: {
      code: "INCOMPATIBLE_VERSION",
      message: `No migration exists for ${type} v${String(node.v)}`,
      requestId: "rules",
      retryable: false,
      affected: [node.id],
    },
  };
}

function escapeXml(text: string): string {
  let cleaned = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const disallowed =
      code <= 0x8 ||
      code === 0xb ||
      code === 0xc ||
      (code >= 0xe && code <= 0x1f) ||
      (code >= 0xd800 && code <= 0xdfff) ||
      code === 0xfffe ||
      code === 0xffff;
    if (!disallowed) cleaned += ch;
  }
  return cleaned
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function formatAccessibleName(typeLabel: string, text: string | undefined): string {
  const firstLine = (text ?? "").split(/\r?\n/)[0]?.trim() ?? "";
  return firstLine.length > 0 ? `${typeLabel}: ${firstLine}` : typeLabel;
}

function localBoxBounds(node: SceneNode): Pose {
  return { x: 0, y: 0, w: node.pose.w, h: node.pose.h, r: 0 };
}

function hitLocalBox(node: SceneNode, local: Point, tolerance: number): boolean {
  const tol = Math.max(0, tolerance);
  return (
    local.x >= -tol &&
    local.x <= node.pose.w + tol &&
    local.y >= -tol &&
    local.y <= node.pose.h + tol
  );
}

function cardinalPorts(node: SceneNode): readonly Port[] {
  const { w, h } = node.pose;
  return [
    { id: "n", at: { x: w / 2, y: 0 }, accepts: "both" },
    { id: "e", at: { x: w, y: h / 2 }, accepts: "both" },
    { id: "s", at: { x: w / 2, y: h }, accepts: "both" },
    { id: "w", at: { x: 0, y: h / 2 }, accepts: "both" },
  ];
}

function checkAllowedKeys(
  props: Readonly<Record<string, JsonValue>>,
  allowed: readonly string[],
  linkable = false,
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  for (const key of Object.keys(props)) {
    if (key === "link" && linkable) {
      if (!parseObjectLink(props[key]))
        issues.push({ path: [key], message: "Invalid object link" });
    } else if (!allowed.includes(key)) {
      issues.push({ path: [key], message: `Unknown property ${key}` });
    }
  }
  return issues;
}

function isTokenOrNull(value: JsonValue | undefined): boolean {
  return value === null || (typeof value === "string" && value.length > 0);
}

function isCustomColor(value: JsonValue | undefined): boolean {
  return typeof value === "string" && value.length === 7 && /^#[0-9a-f]{6}$/u.test(value);
}

function validateRectLikeProps(node: SceneNode): FieldIssue[] {
  const issues = checkAllowedKeys(
    node.props,
    ["fill", "stroke", "fillPattern", "fillOpacity"],
    true,
  );
  const fill = node.props["fill"];
  const pattern = node.props["fillPattern"];
  const opacity = node.props["fillOpacity"];
  if (
    fill !== null &&
    !isCustomColor(fill) &&
    !(typeof fill === "string" && supportedFillTokens.has(fill))
  ) {
    issues.push({
      path: ["fill"],
      message: "Fill must be a colour token, a lower-case #rrggbb colour, or null",
    });
  }
  if (!isTokenOrNull(node.props["stroke"])) {
    issues.push({ path: ["stroke"], message: "stroke must be a token name or null" });
  }
  if (pattern !== undefined && pattern !== "none" && pattern !== "solid" && pattern !== "hatch")
    issues.push({ path: ["fillPattern"], message: "Fill pattern must be none, solid, or hatch" });
  if (
    opacity !== undefined &&
    opacity !== 25 &&
    opacity !== 50 &&
    opacity !== 75 &&
    opacity !== 100
  )
    issues.push({ path: ["fillOpacity"], message: "Fill opacity must be 25, 50, 75, or 100" });
  return issues;
}

function freehandPoints(node: SceneNode): readonly number[] | null {
  const raw = node.props["points"];
  if (!Array.isArray(raw) || raw.length < 2 || raw.length % 2 !== 0) {
    return null;
  }
  for (const item of raw) {
    if (typeof item !== "number" || !Number.isFinite(item)) return null;
  }
  return raw as readonly number[];
}

function freehandWidth(node: SceneNode): number {
  const w = node.props["width"];
  return typeof w === "number" && Number.isFinite(w) && w > 0 ? w : 0;
}

function freehandBounds(node: SceneNode): Pose {
  const raw = node.props["points"];
  if (!Array.isArray(raw) || raw.length < 2 || raw.length % 2 !== 0) {
    return localBoxBounds(node);
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let previous: Point | undefined, before: Point | undefined;
  for (let i = 0; i < raw.length; i += 2) {
    const x: unknown = raw[i];
    const y: unknown = raw[i + 1];
    if (
      typeof x !== "number" ||
      !Number.isFinite(x) ||
      typeof y !== "number" ||
      !Number.isFinite(y)
    ) {
      return localBoxBounds(node);
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (previous && before) {
      const [ax, ay, bx, by] = controlPoints(
        before.x,
        before.y,
        previous.x,
        previous.y,
        x,
        y,
        canvasMetrics.penTension,
      );
      minX = Math.min(minX, ax, bx);
      minY = Math.min(minY, ay, by);
      maxX = Math.max(maxX, ax, bx);
      maxY = Math.max(maxY, ay, by);
    }
    before = previous;
    previous = { x, y };
  }
  const half = freehandWidth(node) / 2;
  return {
    x: minX - half,
    y: minY - half,
    w: Math.max(1, maxX - minX + 2 * half),
    h: Math.max(1, maxY - minY + 2 * half),
    r: 0,
  };
}

const coreText: ShapeDefinition = {
  type: "core.text",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.text"],
  validate(node) {
    const issues = checkAllowedKeys(node.props, ["align"], true);
    const align = node.props["align"];
    if (typeof align !== "string" || !TEXT_ALIGNS.has(align)) {
      issues.push({ path: ["align"], message: "align must be left, center, or right" });
    }
    return issues;
  },
  migrateOne: (node) => incompatibleVersion(node, "core.text"),
  geometry: {
    bounds: localBoxBounds,
    hitTest: hitLocalBox,
    ports: () => [],
  },
  accessibleName: (node) => formatAccessibleName("Text", node.texts["body"]),
  fieldAccess: () => "writable",
};

const {
  padding: stickyPadding,
  textSize: stickyTextSize,
  lineHeight: stickyLineHeight,
  footerHeight: stickyFooterHeight,
} = STICKY_GEOMETRY;

const layoutSticky = (node: SceneNode) =>
  stickyLayout(node, stickyPadding, stickyTextSize, stickyLineHeight, stickyFooterHeight);

function visibleSticky(node: SceneNode): SceneNode {
  const { height } = layoutSticky(node);
  return { ...node, pose: { ...node.pose, h: height } };
}

const coreSticky: ShapeDefinition = {
  type: "core.sticky",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.sticky"],
  validate(node) {
    const issues = checkAllowedKeys(node.props, ["color"], true);
    const color = node.props["color"];
    if (!isCustomColor(color) && (typeof color !== "string" || !STICKY_COLORS.has(color))) {
      issues.push({
        path: ["color"],
        message: "Colour must be a named sticky fill or lower-case #rrggbb",
      });
    }
    return issues;
  },
  migrateOne: (node) => incompatibleVersion(node, "core.sticky"),
  geometry: {
    bounds: (node) => localBoxBounds(visibleSticky(node)),
    hitTest: (node, point, tolerance) => hitLocalBox(visibleSticky(node), point, tolerance),
    ports: (node) => cardinalPorts(visibleSticky(node)),
  },
  accessibleName: (node) => formatAccessibleName("Sticky note", node.texts["body"]),
  exportSvg(node) {
    const { height, lines } = layoutSticky(node);
    const text = lines
      .map(
        (line, index) =>
          `<tspan x="${String(stickyPadding)}" y="${String(stickyPadding + stickyTextSize + index * stickyLineHeight)}">${escapeXml(line)}</tspan>`,
      )
      .join("");
    return `<g><rect width="${String(node.pose.w)}" height="${String(height)}" /><text font-size="${String(stickyTextSize)}" font-family="system-ui, sans-serif">${text}</text></g>`;
  },
  fieldAccess: () => "writable",
};

const coreRect: ShapeDefinition = {
  type: "core.rect",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.rect"],
  validate: validateRectLikeProps,
  migrateOne: (node) => incompatibleVersion(node, "core.rect"),
  geometry: {
    bounds: localBoxBounds,
    hitTest: hitLocalBox,
    ports: cardinalPorts,
  },
  accessibleName: (node) => formatAccessibleName("Rectangle", node.texts["label"]),
  exportSvg(node) {
    const label = escapeXml(node.texts["label"] ?? "");
    return `<g><rect width="${String(node.pose.w)}" height="${String(node.pose.h)}" /><text x="${String(node.pose.w / 2)}" y="${String(node.pose.h / 2)}">${label}</text></g>`;
  },
  fieldAccess: () => "writable",
};

const coreEllipse: ShapeDefinition = {
  type: "core.ellipse",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.ellipse"],
  validate: validateRectLikeProps,
  migrateOne: (node) => incompatibleVersion(node, "core.ellipse"),
  geometry: {
    bounds: localBoxBounds,
    hitTest(node, local, tolerance) {
      const tol = Math.max(0, tolerance);
      const rx = node.pose.w / 2 + tol;
      const ry = node.pose.h / 2 + tol;
      if (rx <= 0 || ry <= 0) return false;
      const nx = (local.x - node.pose.w / 2) / rx;
      const ny = (local.y - node.pose.h / 2) / ry;
      return nx * nx + ny * ny <= 1;
    },
    ports: cardinalPorts,
  },
  accessibleName: (node) => formatAccessibleName("Ellipse", node.texts["label"]),
  exportSvg(node) {
    const label = escapeXml(node.texts["label"] ?? "");
    const rx = node.pose.w / 2;
    const ry = node.pose.h / 2;
    return `<g><ellipse cx="${String(rx)}" cy="${String(ry)}" rx="${String(rx)}" ry="${String(ry)}" /><text x="${String(rx)}" y="${String(ry)}">${label}</text></g>`;
  },
  fieldAccess: () => "writable",
};

const coreDiamond: ShapeDefinition = {
  type: "core.diamond",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.diamond"],
  validate: validateRectLikeProps,
  migrateOne: (node) => incompatibleVersion(node, "core.diamond"),
  geometry: {
    bounds: localBoxBounds,
    hitTest(node, local, tolerance) {
      const tol = Math.max(0, tolerance);
      const rx = node.pose.w / 2 + tol;
      const ry = node.pose.h / 2 + tol;
      if (rx <= 0 || ry <= 0) return false;
      const dx = Math.abs(local.x - node.pose.w / 2) / rx;
      const dy = Math.abs(local.y - node.pose.h / 2) / ry;
      return dx + dy <= 1;
    },
    ports: cardinalPorts,
  },
  accessibleName: (node) => formatAccessibleName("Diamond", node.texts["label"]),
  exportSvg(node) {
    const label = escapeXml(node.texts["label"] ?? "");
    const hw = node.pose.w / 2;
    const hh = node.pose.h / 2;
    const points = `${String(hw)},0 ${String(node.pose.w)},${String(hh)} ${String(hw)},${String(node.pose.h)} 0,${String(hh)}`;
    return `<g><polygon points="${points}" /><text x="${String(hw)}" y="${String(hh)}">${label}</text></g>`;
  },
  fieldAccess: () => "writable",
};

function outlineDefinition(type: OutlineShapeType, name: string): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: CORE_SHAPE_DEFAULTS[type],
    validate: validateRectLikeProps,
    migrateOne: (node) => incompatibleVersion(node, type),
    geometry: {
      bounds: localBoxBounds,
      hitTest: (node, point, tolerance) =>
        shapeOutlineContains(shapeOutline(type, node.pose.w, node.pose.h), point, tolerance),
      ports: (node) =>
        shapeOutlinePorts(type, node.pose.w, node.pose.h).map((port) => ({
          ...port,
          accepts: "both",
        })),
    },
    accessibleName: (node) => formatAccessibleName(name, node.texts["label"]),
    exportSvg(node) {
      const { w, h } = node.pose;
      const points = shapeOutline(type, w, h)
        .map((p) => String(p.x) + "," + String(p.y))
        .join(" ");
      const box = shapeLabelBox(type, w, h);
      return `<g><polygon points="${points}" /><text x="${String(box.x + box.w / 2)}" y="${String(box.y + box.h / 2)}">${escapeXml(node.texts["label"] ?? "")}</text></g>`;
    },
    fieldAccess: () => "writable",
  };
}

const coreFreehand: ShapeDefinition = {
  type: "core.freehand",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.freehand"],
  validate(node) {
    /** [draft] Optional stroke colour token prop on core.freehand. */
    const issues: FieldIssue[] = [];
    if ("highlighter" in node.props && typeof node.props["highlighter"] !== "boolean")
      issues.push({ path: ["highlighter"], message: "highlighter must be boolean" });
    if (freehandPoints(node) === null) {
      issues.push({
        path: ["points"],
        message: "points must be a non-empty even-length array of finite numbers",
      });
    }
    const width = node.props["width"];
    if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) {
      issues.push({ path: ["width"], message: "width must be a positive finite number" });
    }
    if (
      "stroke" in node.props &&
      node.props["stroke"] !== null &&
      !isCustomColor(node.props["stroke"]) &&
      !(
        typeof node.props["stroke"] === "string" &&
        (supportedFillTokens.has(node.props["stroke"]) ||
          [
            "pen.red",
            "pen.blue",
            "pen.green",
            "marker.yellow",
            "marker.green",
            "marker.pink",
            "marker.blue",
          ].includes(node.props["stroke"]))
      )
    ) {
      issues.push({
        path: ["stroke"],
        message: "stroke must be a colour token, a lower-case #rrggbb colour, or null",
      });
    }
    return issues;
  },
  migrateOne: (node) => incompatibleVersion(node, "core.freehand"),
  geometry: {
    bounds: freehandBounds,
    hitTest(node, local, tolerance) {
      const pts = freehandPoints(node);
      if (pts === null) return false;
      const maxDist = freehandWidth(node) / 2 + Math.max(0, tolerance);
      if (pts.length === 2) {
        return Math.hypot(local.x - (pts[0] ?? 0), local.y - (pts[1] ?? 0)) <= maxDist;
      }
      for (let i = 0; i < pts.length - 2; i += 2) {
        const a: Point = { x: pts[i] ?? 0, y: pts[i + 1] ?? 0 };
        const b: Point = { x: pts[i + 2] ?? 0, y: pts[i + 3] ?? 0 };
        if (distancePointToSegment(local, { a, b }) <= maxDist) {
          return true;
        }
      }
      return false;
    },
    ports: () => [],
  },
  accessibleName: () => "Freehand",
  exportSvg(node) {
    const pts = freehandPoints(node) ?? [];
    const d =
      pts.length === 2
        ? `M ${String(pts[0])} ${String(pts[1])} L ${String(pts[0])} ${String(pts[1])}`
        : [...inkCurves(pts)]
            .map((curve, index) => {
              const start = curve[0];
              if (!start) return "";
              const op = curve.length === 2 ? "L" : curve.length === 3 ? "Q" : "C";
              return (
                (index === 0 ? "M " + String(start.x) + " " + String(start.y) : "") +
                " " +
                op +
                " " +
                curve
                  .slice(1)
                  .map((p) => String(p.x) + " " + String(p.y))
                  .join(" ")
              );
            })
            .join("");
    if (d === "") return "";
    return `<path d="${d}" fill="none" stroke-width="${String(freehandWidth(node))}" stroke-linecap="round" stroke-linejoin="round" />`;
  },
  fieldAccess: () => "writable",
};

const coreImage: ShapeDefinition = {
  type: "core.image",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.image"],
  validate(node) {
    const issues = checkAllowedKeys(node.props, ["assetId"], true);
    const assetId = node.props["assetId"];
    if (assetId !== null && (typeof assetId !== "string" || assetId.length === 0)) {
      issues.push({ path: ["assetId"], message: "assetId must be a non-empty string or null" });
    } else if (typeof assetId === "string" && !node.assetIds.includes(assetId)) {
      issues.push({ path: ["assetId"], message: "assetId must be listed in node.assetIds" });
    }
    return issues;
  },
  migrateOne: (node) => incompatibleVersion(node, "core.image"),
  geometry: {
    bounds: localBoxBounds,
    hitTest: hitLocalBox,
    ports: cardinalPorts,
  },
  accessibleName: (node) => formatAccessibleName("Image", node.texts["alt"]),
  fieldAccess: () => "writable",
};

const coreSection: ShapeDefinition = {
  type: "core.section",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.section"],
  validate: (node) => checkAllowedKeys(node.props, [], true),
  migrateOne: (node) => incompatibleVersion(node, "core.section"),
  geometry: {
    bounds: localBoxBounds,
    hitTest(node, local, tolerance) {
      const tol = Math.max(0, tolerance);
      return local.x >= -tol && local.x <= node.pose.w + tol && local.y >= -tol && local.y < 0;
    },
    ports: () => [],
  },
  accessibleName: (node) =>
    formatAccessibleName("Section", sectionDisplayTitle(node.texts["title"])),
  fieldAccess: () => "writable",
};

const coreGroup: ShapeDefinition = {
  type: "core.group",
  v: 1,
  defaults: CORE_SHAPE_DEFAULTS["core.group"],
  validate: (node) => checkAllowedKeys(node.props, []),
  migrateOne: (node) => incompatibleVersion(node, "core.group"),
  geometry: {
    bounds: localBoxBounds,
    hitTest: () => false,
    ports: () => [],
  },
  accessibleName: () => "Group",
  fieldAccess: () => "writable",
};

/** Built-in `core.*` shape definitions (v1). [product p5 E-03; draft] */
export const coreShapes: readonly ShapeDefinition[] = [
  coreText,
  coreSticky,
  coreRect,
  coreEllipse,
  coreDiamond,
  outlineDefinition("core.triangle", "Triangle"),
  outlineDefinition("core.star", "Star"),
  outlineDefinition("core.callout", "Callout"),
  outlineDefinition("core.blockArrow", "Block arrow"),
  coreFreehand,
  coreImage,
  coreSection,
  coreGroup,
];
