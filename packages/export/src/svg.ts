import { endpointPosition, resolveConnectorEndpoints } from "@blanco/editor";
import type { ShapeDefinition } from "@blanco/editor";
import {
  applyTransform,
  connectorPath,
  isOutlineShape,
  shapeLabelBox,
  pointsBounds,
  poseCorners,
  poseToTransform,
  worldTransformOf,
  type Bounds,
  type GridMode,
  type Transform,
} from "@blanco/geometry";
import {
  sectionDisplayTitle,
  isLinkableType,
  parseObjectLink,
  compareOrder,
  comparePaintOrder,
  type Id,
  type Point,
  type Pose,
  type Result,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";
import { connectorInk, colorValue, font, shadow, size, type as typography } from "@blanco/theme";
import {
  closedFill,
  hatchLine,
  hatchSize,
  readableInk,
  stickyFill,
  stickyNeedsBorder,
  styleColor,
} from "./fill-style";
import { fitLabelLines, labelPatch, textWidth, wrapText } from "./text-wrap";

const VIEWBOX_MARGIN = size.space["4"];
export interface SvgExportRequest {
  readonly scene: Scene;
  readonly shape: (type: string) => ShapeDefinition | undefined;
  readonly scope:
    | { readonly kind: "board" }
    | { readonly kind: "section"; readonly id: Id }
    | { readonly kind: "selection"; readonly ids: readonly Id[] };
  readonly fallback: "placeholder" | "omit";
  /** An explicit image decoration at 100% density, anchored to the board origin. */
  readonly includeGrid?: Exclude<GridMode, "none">;
  /** Browser-prepared raster data URLs keyed by document asset ID. */
  readonly imageSources?: ReadonlyMap<Id, string>;
  /** Board member or local identity lookup at the time of export. */
  readonly creatorName?: (memberId: Id) => string | undefined;
}

export interface SvgExport {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
  /** Objects without vector output, for the fallback dialog (arch p6 "list affected objects"). */
  readonly missing: readonly {
    readonly id: Id;
    readonly type: string;
    readonly reason: "no-exporter" | "unknown-type" | "asset";
  }[];
}

type MissingReason = SvgExport["missing"][number]["reason"];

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

function fmt(n: number): string {
  return n === 0 ? "0" : String(n);
}

function decodeXmlText(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'");
}

const TEXT_ELEMENT = /<text([^>]*)>([^<]*)<\/text>/gu;

/** Wraps node text with the same word model as the canvas painter. [R-28 G-09] */
function wrapSvgText(content: string, node: SceneNode, local: Pose): string {
  if (node.type === "core.sticky" || node.type === "core.section") return content;
  const box = isOutlineShape(node.type)
    ? shapeLabelBox(node.type, local.w, local.h)
    : { x: 0, y: 0, w: local.w, h: local.h };
  const padding = isOutlineShape(node.type) ? 0 : size["shape.labelInset"];
  const maxWidth = Math.max(0, box.w - 2 * padding);
  const bounded =
    isOutlineShape(node.type) ||
    ["core.rect", "core.ellipse", "core.diamond", "core.text"].includes(node.type);
  if (!(maxWidth > 0) && !bounded) return content;
  const style = typography["canvas.m"];
  const fontSize = style.size;
  return content.replace(TEXT_ELEMENT, (element, attrs: string, raw: string) => {
    const decoded = decodeXmlText(raw);
    if (bounded) {
      const lineHeight = fontSize * style.lineHeight;
      const lines = fitLabelLines(decoded, maxWidth, box.h - 2 * padding, fontSize, lineHeight);
      if (!lines.length) return "";
      if (lines.length === 1) return "<text" + attrs + ">" + escapeXml(lines[0] ?? "") + "</text>";
      const x = fmt(node.type === "core.text" ? size["shape.labelInset"] : box.x + box.w / 2);
      const spans = lines
        .map(
          (line, index) =>
            '<tspan x="' +
            x +
            '" y="' +
            fmt(box.y + box.h / 2 + (index - (lines.length - 1) / 2) * lineHeight) +
            '">' +
            escapeXml(line) +
            "</tspan>",
        )
        .join("");
      return "<text" + attrs + ">" + spans + "</text>";
    }
    const lines = wrapText(decoded, maxWidth, fontSize);
    if (lines.length <= 1) return element;
    const x = /\bx="([^"]*)"/u.exec(attrs)?.[1] ?? "0";
    const lineHeight = fontSize * style.lineHeight;
    const spans = lines
      .map(
        (line, index) =>
          `<tspan x="${x}" dy="${index === 0 ? "0" : fmt(lineHeight)}">${escapeXml(line)}</tspan>`,
      )
      .join("");
    return `<text${attrs}>${spans}</text>`;
  });
}

function gridSvg(mode: NonNullable<SvgExportRequest["includeGrid"]>, area: string): string {
  const spacingValue = size["canvas.grid.spacing"];
  const spacing = fmt(spacingValue);
  const centre = fmt(spacingValue / 2);
  const lineWidth = fmt(size["canvas.grid.lineWidth"]);
  if (mode === "dots")
    return `<defs><pattern id="blanco-grid" x="-${centre}" y="-${centre}" width="${spacing}" height="${spacing}" patternUnits="userSpaceOnUse"><circle cx="${centre}" cy="${centre}" r="${fmt(size["canvas.grid.dotSize"] / 2)}" fill="${colorValue("canvas.dot")}" /></pattern></defs><rect ${area} fill="${colorValue("surface.canvas")}" /><rect ${area} fill="url(#blanco-grid)" />`;
  const majorValue = spacingValue * 4;
  const major = fmt(majorValue);
  const majorCentre = fmt(majorValue / 2);
  const line = (stroke: string, sizeValue: string, centreValue: string): string =>
    `<path d="M 0 ${centreValue} H ${sizeValue} M ${centreValue} 0 V ${sizeValue}" stroke="${stroke}" stroke-width="${lineWidth}" />`;
  return `<defs><pattern id="blanco-grid" x="-${centre}" y="-${centre}" width="${spacing}" height="${spacing}" patternUnits="userSpaceOnUse">${line(colorValue("canvas.grid.lineMinor"), spacing, centre)}</pattern><pattern id="blanco-grid-major" x="-${majorCentre}" y="-${majorCentre}" width="${major}" height="${major}" patternUnits="userSpaceOnUse">${line(colorValue("canvas.grid.line"), major, majorCentre)}</pattern></defs><rect ${area} fill="${colorValue("surface.canvas")}" /><rect ${area} fill="url(#blanco-grid)" /><rect ${area} fill="url(#blanco-grid-major)" />`;
}

function computeWorldTransforms(nodes: readonly SceneNode[]): ReadonlyMap<Id, Transform> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const worldById = new Map<Id, Transform>();
  for (const node of nodes) {
    const chain: Pose[] = [];
    const seen = new Set<Id>();
    let cur: SceneNode | undefined = node;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur.pose);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    worldById.set(node.id, worldTransformOf(chain));
  }
  return worldById;
}

function collectDescendants(
  roots: readonly Id[],
  nodesById: ReadonlyMap<Id, SceneNode>,
  childrenByParent: ReadonlyMap<Id, readonly SceneNode[]>,
): Set<Id> {
  const out = new Set<Id>();
  const queue = roots.filter((id) => nodesById.has(id));
  while (queue.length > 0) {
    const id = queue.pop();
    if (!id || out.has(id)) continue;
    out.add(id);
    for (const child of childrenByParent.get(id) ?? []) {
      queue.push(child.id);
    }
  }
  return out;
}

function edgeInScope(
  edge: SceneEdge,
  includedNodes: ReadonlySet<Id>,
  explicitIds?: ReadonlySet<Id>,
): boolean {
  if (explicitIds?.has(edge.id)) return true;
  const aBound = edge.a.kind === "bound";
  const bBound = edge.b.kind === "bound";
  if (!aBound && !bBound) return false;
  const aOk = !aBound || includedNodes.has(edge.a.target);
  const bOk = !bBound || includedNodes.has(edge.b.target);
  return aOk && bOk;
}

function resolveScope(
  scene: Scene,
  scope: SvgExportRequest["scope"],
): { readonly nodes: readonly SceneNode[]; readonly edges: readonly SceneEdge[] } | null {
  if (scope.kind === "board") {
    if (scene.nodes.length === 0 && scene.edges.length === 0) return null;
    return { nodes: scene.nodes, edges: scene.edges };
  }

  const nodesById = new Map(scene.nodes.map((n) => [n.id, n]));
  const childrenByParent = new Map<Id, SceneNode[]>();
  for (const n of scene.nodes) {
    if (n.parentId === null) continue;
    const list = childrenByParent.get(n.parentId) ?? [];
    list.push(n);
    childrenByParent.set(n.parentId, list);
  }

  const roots = scope.kind === "section" ? [scope.id] : scope.ids;
  const includedNodeIds = collectDescendants(roots, nodesById, childrenByParent);
  const explicitIds = scope.kind === "selection" ? new Set(scope.ids) : undefined;
  const nodes = scene.nodes.filter((n) => includedNodeIds.has(n.id));
  const edges = scene.edges.filter((e) => edgeInScope(e, includedNodeIds, explicitIds));

  if (nodes.length === 0 && edges.length === 0) return null;
  return { nodes, edges };
}

function orderNodes(nodes: readonly SceneNode[]): readonly SceneNode[] {
  const includedIds = new Set(nodes.map((n) => n.id));
  const childrenByParent = new Map<Id | null, SceneNode[]>();
  for (const n of nodes) {
    const key = n.parentId !== null && includedIds.has(n.parentId) ? n.parentId : null;
    const list = childrenByParent.get(key) ?? [];
    list.push(n);
    childrenByParent.set(key, list);
  }
  for (const list of childrenByParent.values()) list.sort(comparePaintOrder);

  const ordered: SceneNode[] = [];
  const visited = new Set<Id>();
  const walk = (parentId: Id | null): void => {
    for (const n of childrenByParent.get(parentId) ?? []) {
      if (visited.has(n.id)) continue;
      visited.add(n.id);
      ordered.push(n);
      walk(n.id);
    }
  };
  walk(null);
  return ordered;
}

function nodeLocalBounds(node: SceneNode, shapeDef: ShapeDefinition | undefined): Pose {
  if (shapeDef) return shapeDef.geometry.bounds(node);
  return { x: 0, y: 0, w: node.pose.w, h: node.pose.h, r: 0 };
}

function nodeWorldBounds(local: Pose, world: Transform): Bounds {
  const corners = poseCorners(local).map((p) => applyTransform(world, p));
  return (
    pointsBounds(corners) ?? {
      minX: local.x,
      minY: local.y,
      maxX: local.x + local.w,
      maxY: local.y + local.h,
    }
  );
}

function unionBounds(list: readonly Bounds[]): Bounds {
  const first = list[0];
  if (!first) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = first.minX;
  let minY = first.minY;
  let maxX = first.maxX;
  let maxY = first.maxY;
  for (let i = 1; i < list.length; i += 1) {
    const b = list[i];
    if (!b) continue;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, minY, maxX, maxY };
}

/** Resolve the original asset of a core image. [draft] */
export function imageAssetId(node: SceneNode): Id | undefined {
  if (node.type !== "core.image") return undefined;
  const id = node.props["assetId"];
  return typeof id === "string" && node.assetIds.includes(id) ? id : undefined;
}

function renderImage(
  node: SceneNode,
  sources: SvgExportRequest["imageSources"],
): string | undefined {
  const id = imageAssetId(node);
  const src = id === undefined ? undefined : sources?.get(id);
  if (!src || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/u.test(src))
    return undefined;
  return `<image href="${src}" width="${fmt(node.pose.w)}" height="${fmt(node.pose.h)}" />`;
}

function missingReason(
  node: SceneNode,
  shapeDef: ShapeDefinition | undefined,
): MissingReason | null {
  if (node.type === "core.image") return "asset";
  if (node.type === "core.section" || node.type === "core.text" || node.type === "core.group") {
    return null;
  }
  if (!shapeDef) return "unknown-type";
  if (!shapeDef.exportSvg) return "no-exporter";
  return null;
}

function renderBuiltInNode(node: SceneNode, local: Pose): string | undefined {
  if (node.type === "core.group") return "";
  if (node.type === "core.text") {
    const body = node.texts["body"] ?? "";
    if (!body) return "";
    const padding = size["shape.labelInset"];
    const style = typography["canvas.m"];
    return `<text x="${fmt(padding)}" y="${fmt(local.h / 2)}" dominant-baseline="central" font-family="${escapeXml(font.ui)}" font-size="${fmt(style.size)}" fill="${escapeXml(colorValue("text.primary"))}">${escapeXml(body)}</text>`;
  }
  if (node.type === "core.section") {
    const displayTitle = sectionDisplayTitle(node.texts["title"]);
    const style = typography.frameTitle;
    const rect = `<rect x="0" y="0" width="${fmt(local.w)}" height="${fmt(local.h)}" fill="${escapeXml(colorValue("surface.panel"))}" stroke="${escapeXml(colorValue("border.strong"))}" stroke-width="1" rx="${fmt(size.radius.frame)}" ry="${fmt(size.radius.frame)}" />`;
    const titleEl = sectionTitleElement(displayTitle, colorValue("text.secondary"), local.w, style);
    return `${rect}${titleEl}`;
  }
  return undefined;
}

/** Screen-size outside frame title at 100% export density; ellipsised at the frame width. */
function sectionTitleElement(
  value: string,
  fill: string,
  frameWidth: number,
  style: (typeof typography)["frameTitle"],
): string {
  const height = style.size * style.lineHeight;
  const gap = size["frame.titleGap"];
  const maxWidth = Math.max(0, frameWidth);
  let label = value;
  if (textWidth(label, style.size) > maxWidth) {
    const ellipsis = "…";
    while (label.length > 0 && textWidth(`${label}${ellipsis}`, style.size) > maxWidth)
      label = label.slice(0, -1);
    label = `${label}${ellipsis}`;
  }
  return `<text x="0" y="${fmt(-(gap + height) + style.size)}" font-family="${escapeXml(font.ui)}" font-weight="${String(style.weight)}" font-size="${fmt(style.size)}" fill="${escapeXml(fill)}">${escapeXml(label)}</text>`;
}

function renderPlaceholder(node: SceneNode, local: Pose): string {
  const fill = escapeXml(colorValue("surface.sunken"));
  const stroke = escapeXml(colorValue("border.strong"));
  const textFill = escapeXml(colorValue("text.secondary"));
  if (local.r !== 0) {
    const localMatrix = poseToTransform(local).map(fmt).join(" ");
    const cx = local.w / 2;
    const cy = local.h / 2;
    return `<g transform="matrix(${localMatrix})"><rect x="0" y="0" width="${fmt(local.w)}" height="${fmt(local.h)}" fill="${fill}" stroke="${stroke}" stroke-dasharray="4 4" /><text x="${fmt(cx)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" fill="${textFill}">${escapeXml(node.type)}</text></g>`;
  }
  const cx = local.x + local.w / 2;
  const cy = local.y + local.h / 2;
  return `<rect x="${fmt(local.x)}" y="${fmt(local.y)}" width="${fmt(local.w)}" height="${fmt(local.h)}" fill="${fill}" stroke="${stroke}" stroke-dasharray="4 4" /><text x="${fmt(cx)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" fill="${textFill}">${escapeXml(node.type)}</text>`;
}

function renderEdge(
  edge: SceneEdge,
  a: Point,
  b: Point,
): { svg: string; marker: string; bounds: Bounds } {
  const ink = connectorInk(edge.type === "core.connector" ? edge.props : {});
  const stroke = escapeXml(ink.stroke),
    halfStroke = ink.width / 2,
    arrowLength = ink.arrowLength;
  const textFill = escapeXml(colorValue("text.primary"));
  const hasStart = edge.props["startArrow"] === "arrow",
    hasEnd = edge.props["endArrow"] === "arrow";
  const markerId =
    ink.stroke === colorValue("border.strong") && ink.width === size["pen.width.medium"]
      ? "blanco-arrow"
      : `blanco-arrow-${ink.stroke.slice(1)}-${fmt(ink.width)}`;
  const markerStart = hasStart ? ` marker-start="url(#${markerId})"` : "";
  const markerEnd = hasEnd ? ` marker-end="url(#${markerId})"` : "";
  const dash = ink.dash.length ? ` stroke-dasharray="${ink.dash.map(fmt).join(" ")}"` : "";
  const route = connectorPath(a, b, edge.props["route"] === "elbow");
  const extent = [...route];
  const addWings = (tip: Point, next: Point | undefined) => {
    if (!next) return;
    const theta = Math.atan2(next.y - tip.y, next.x - tip.x);
    for (const angle of [theta - Math.PI / 6, theta + Math.PI / 6])
      extent.push({
        x: tip.x + arrowLength * Math.cos(angle),
        y: tip.y + arrowLength * Math.sin(angle),
      });
  };
  if (hasStart)
    addWings(
      a,
      route.find((p) => p.x !== a.x || p.y !== a.y),
    );
  if (hasEnd)
    addWings(
      b,
      route.findLast((p) => p.x !== b.x || p.y !== b.y),
    );
  const bounds = pointsBounds(extent) ?? { minX: a.x, maxX: a.x, minY: a.y, maxY: a.y };
  const pathData = route.map((p, i) => `${i === 0 ? "M" : "L"} ${fmt(p.x)} ${fmt(p.y)}`).join(" ");
  const path = `<path d="${pathData}" fill="none" stroke="${stroke}" stroke-width="${fmt(ink.width)}"${dash}${markerStart}${markerEnd} />`;
  const rawLabel = edge.texts["label"] ?? edge.texts["text"] ?? "";
  const label =
    rawLabel.length > 0
      ? `<text x="${fmt((a.x + b.x) / 2)}" y="${fmt((a.y + b.y) / 2)}" text-anchor="middle" dominant-baseline="central" fill="${textFill}">${escapeXml(rawLabel)}</text>`
      : "";
  return {
    svg: `<g data-id="${escapeXml(edge.id)}">${path}${label}</g>`,
    marker:
      hasStart || hasEnd
        ? `<marker id="${markerId}" markerUnits="userSpaceOnUse" refX="0" refY="0" markerWidth="${fmt(arrowLength)}" markerHeight="${fmt(arrowLength)}" overflow="visible" orient="auto-start-reverse"><path d="M ${fmt(-arrowLength * Math.cos(Math.PI / 6))} ${fmt(-arrowLength * Math.sin(Math.PI / 6))} L 0 0 L ${fmt(-arrowLength * Math.cos(Math.PI / 6))} ${fmt(arrowLength * Math.sin(Math.PI / 6))}" fill="none" stroke="${stroke}" stroke-width="${fmt(halfStroke * 2)}" stroke-linecap="round" stroke-linejoin="round" /></marker>`
        : "",
    bounds: {
      minX: bounds.minX - halfStroke,
      minY: bounds.minY - halfStroke,
      maxX: bounds.maxX + halfStroke,
      maxY: bounds.maxY + halfStroke,
    },
  };
}

function stickyCreatorFooter(node: SceneNode, local: Pose, request: SvgExportRequest): string {
  if (node.type !== "core.sticky" || node.createdBy === undefined) return "";
  const name = request.creatorName?.(node.createdBy)?.trim();
  const padding = size["sticky.padding"];
  const height = typography.metadata.size * typography.metadata.lineHeight;
  const width = local.w - 2 * padding;
  if (!name || width <= 0 || local.h < 2 * padding + height) return "";
  const ink = readableInk(stickyFill(node.props["color"]));
  return `<svg x="${fmt(padding)}" y="${fmt(local.h - padding - height)}" width="${fmt(width)}" height="${fmt(height)}" overflow="hidden"><text x="0" y="${fmt(height / 2)}" dominant-baseline="central" font-family="${escapeXml(font.ui)}" font-size="${fmt(typography.metadata.size)}" style="fill:${ink}">${escapeXml(name)}</text></svg>`;
}

function paintClosedShape(content: string, node: SceneNode, local: Pose, index: number): string {
  const style = closedFill(node.props);
  const shape = /<(rect|ellipse|polygon)([^>]*?)\s*\/>/u.exec(content);
  if (!shape) return content;
  const [, tag = "rect", attributes = ""] = shape;
  const geometry =
    tag === "rect"
      ? `${attributes} rx="${fmt(size.radius.shape)}" ry="${fmt(size.radius.shape)}"`
      : attributes;
  const id = `blanco-hatch-${String(index)}`;
  const tile = fmt(hatchSize);
  const defs = style.hatch
    ? `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="${tile}" height="${tile}"><rect width="${tile}" height="${tile}" fill="${style.fill}"/><path d="M -${tile} ${tile} L 0 0 M 0 ${tile} L ${tile} 0 M ${tile} ${tile} L ${fmt(2 * hatchSize)} 0" fill="none" stroke="${hatchLine(style.fill)}"/></pattern></defs>`
    : "";
  const fill = style.visible
    ? `${defs}<${tag}${geometry} fill="${style.hatch ? `url(#${id})` : style.fill}" fill-opacity="${fmt(style.opacity)}"/>`
    : "";
  const stroke =
    node.props["stroke"] === null ? "none" : styleColor(node.props["stroke"], "border.strong");
  const label = node.texts["label"] ?? "";
  const box = isOutlineShape(node.type)
    ? shapeLabelBox(node.type, local.w, local.h)
    : { x: 0, y: 0, w: local.w, h: local.h };
  const padding = isOutlineShape(node.type) ? 0 : size["shape.labelInset"];
  const backing = labelPatch(label, box.w, box.h, typography.note.size, padding);
  const patchFill =
    style.ink === colorValue("text.onCustomLight") ? colorValue("surface.panel") : style.effective;
  const patch =
    style.patch && label
      ? `<rect x="${fmt(box.x + backing.x)}" y="${fmt(box.y + backing.y)}" width="${fmt(backing.width)}" height="${fmt(backing.height)}" fill="${patchFill}"/>`
      : "";
  return content
    .replace(
      shape[0],
      `${fill}<${tag}${geometry} fill="none" stroke="${stroke}" stroke-width="${fmt(size.space["1"] / 2)}"/>`,
    )
    .replace(
      /<text(?=[\s>])/u,
      `${patch}<text text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(font.ui)}" font-size="${fmt(typography["canvas.m"].size)}" fill="${style.ink}"`,
    );
}

function linkNode(node: SceneNode, content: string): string {
  const link = isLinkableType(node.type) ? parseObjectLink(node.props["link"]) : undefined;
  return link?.kind === "url"
    ? '<a href="' + escapeXml(link.href) + '">' + content + "</a>"
    : content;
}

/** Pure, deterministic SVG exporter independent of DOM/canvas. [arch p4, p6, D-02] */
export function exportSvg(request: SvgExportRequest): Result<SvgExport> {
  const scoped = resolveScope(request.scene, request.scope);
  if (!scoped) {
    return {
      ok: false,
      problem: {
        code: "VALIDATION",
        message: "Export scope is empty",
        requestId: "export",
        retryable: false,
      },
    };
  }

  const allNodesById = new Map(request.scene.nodes.map((n) => [n.id, n]));
  const worldById = computeWorldTransforms(request.scene.nodes);
  const orderedNodes = orderNodes(scoped.nodes);
  const orderedEdges = [...scoped.edges].sort(compareOrder);

  const boundsList: Bounds[] = [];
  const missing: { readonly id: Id; readonly type: string; readonly reason: MissingReason }[] = [];
  const nodeElements: string[] = [];
  let hasSticky = false;

  for (const node of orderedNodes) {
    const shapeDef = request.shape(node.type);
    const local = nodeLocalBounds(node, shapeDef);
    const world = worldById.get(node.id) ?? [1, 0, 0, 1, 0, 0];
    boundsList.push(nodeWorldBounds(local, world));
    if (node.type === "core.section") {
      const title = sectionDisplayTitle(node.texts["title"]);
      const style = typography.frameTitle;
      const height = style.size * style.lineHeight;
      const width = Math.min(local.w, textWidth(title, style.size));
      boundsList.push(
        nodeWorldBounds(
          { x: 0, y: -(size["frame.titleGap"] + height), w: width, h: height, r: 0 },
          world,
        ),
      );
    }

    const image = renderImage(node, request.imageSources);
    const reason = image ? null : missingReason(node, shapeDef);
    if (reason) {
      missing.push({ id: node.id, type: node.type, reason });
      if (request.fallback === "omit") continue;
      const matrix = world.map(fmt).join(" ");
      nodeElements.push(
        linkNode(
          node,
          `<g data-id="${escapeXml(node.id)}" transform="matrix(${matrix})">${renderPlaceholder(node, local)}</g>`,
        ),
      );
      continue;
    }

    const builtIn = image ? undefined : renderBuiltInNode(node, local);
    if (builtIn === "") continue;
    const rawContent = image ?? builtIn ?? shapeDef?.exportSvg?.(node) ?? "";
    const content = image ? rawContent : wrapSvgText(rawContent, node, local);
    let paint = "";
    let styled = content;
    if (node.type === "core.sticky") {
      const fill = stickyFill(node.props["color"]);
      const ink = readableInk(fill);
      const bordered = stickyNeedsBorder(fill);
      const stroke = bordered
        ? ` stroke="${escapeXml(colorValue("border.default"))}" stroke-width="1"`
        : ' stroke="none"';
      paint = ` class="blanco-sticky" fill="${fill}"`;
      hasSticky = true;
      styled = content
        .replace(
          /<rect(?=[\s>])/u,
          `<rect filter="url(#blanco-sticky-shadow)" fill="${fill}"${stroke} rx="${fmt(size.radius.sticky)}" ry="${fmt(size.radius.sticky)}"`,
        )
        .replace('font-family="system-ui, sans-serif"', `font-family="${escapeXml(font.ui)}"`)
        .replace(/<text(?=[\s>])/u, `<text style="fill:${ink}"`);
    } else if (
      isOutlineShape(node.type) ||
      ["core.rect", "core.ellipse", "core.diamond"].includes(node.type)
    ) {
      styled = paintClosedShape(content, node, local, nodeElements.length);
    } else if (node.type === "core.freehand") {
      const stroke = escapeXml(styleColor(node.props["stroke"], "text.primary"));
      styled = content
        .replace(/<path(?=[\s>])/u, `<path stroke="${stroke}"`)
        .replace(
          /<polyline(?=[\s>])/u,
          `<polyline stroke="${stroke}" stroke-linecap="round" stroke-linejoin="round"`,
        );
      if (node.props["highlighter"] === true)
        styled = `<g opacity="${fmt(size["marker.opacity"])}">${styled}</g>`;
    }
    const matrix = world.map(fmt).join(" ");
    nodeElements.push(
      linkNode(
        node,
        `<g data-id="${escapeXml(node.id)}" transform="matrix(${matrix})"${paint}>${styled}${stickyCreatorFooter(node, local, request)}</g>`,
      ),
    );
  }

  const edgeElements: string[] = [];
  const markers = new Set<string>();
  for (const edge of orderedEdges) {
    const [start, end] = resolveConnectorEndpoints(edge, (id) => {
      const node = allNodesById.get(id);
      const world = worldById.get(id);
      const shape = node && request.shape(node.type);
      return node && world && shape?.v === node.v ? { node, world, shape } : undefined;
    });
    const a = endpointPosition(start);
    const b = endpointPosition(end);
    const rendered = renderEdge(edge, a, b);
    boundsList.push(rendered.bounds);
    if (rendered.marker) markers.add(rendered.marker);
    edgeElements.push(rendered.svg);
  }

  const union = unionBounds(boundsList);
  const vbX = union.minX - VIEWBOX_MARGIN;
  const vbY = union.minY - VIEWBOX_MARGIN;
  const vbW = union.maxX - union.minX + VIEWBOX_MARGIN * 2;
  const vbH = union.maxY - union.minY + VIEWBOX_MARGIN * 2;

  const defs = markers.size ? `<defs>${[...markers].join("")}</defs>` : "";

  const stickyStyle = hasSticky
    ? `<defs><filter id="blanco-sticky-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="${fmt(shadow["canvas.sticky"].offsetY)}" stdDeviation="${fmt(shadow["canvas.sticky"].blur / 2)}" flood-color="${shadow["canvas.sticky"].color}" flood-opacity="${fmt(shadow["canvas.sticky"].opacity)}"/></filter></defs><style>.blanco-sticky text { fill: ${colorValue("text.primary")}; }</style>`
    : "";
  const grid = request.includeGrid
    ? gridSvg(
        request.includeGrid,
        `x="${fmt(vbX)}" y="${fmt(vbY)}" width="${fmt(vbW)}" height="${fmt(vbH)}"`,
      )
    : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(vbX)} ${fmt(vbY)} ${fmt(vbW)} ${fmt(vbH)}">${defs}${stickyStyle}${grid}${nodeElements.join("")}${edgeElements.join("")}</svg>`;

  return {
    ok: true,
    value: { svg, width: vbW, height: vbH, missing },
  };
}
