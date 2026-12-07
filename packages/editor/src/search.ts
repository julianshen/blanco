import { applyTransform } from "@blanco/geometry";
import {
  sectionDisplayTitle,
  type Id,
  type Point,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import type { ShapeDefinition } from "./contracts";
import { endpointPosition, resolveConnectorEndpoints } from "./connector-routing";
import { CommandError, world } from "./object-command-data";

export interface SearchMatch {
  readonly id: Id;
  readonly name: string;
  readonly type: string;
  readonly section: string | null;
}

function normalized(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function namedAncestor(
  id: Id | null,
  byId: ReadonlyMap<Id, SceneNode>,
  names: ReadonlyMap<Id, string>,
): SceneNode | undefined {
  const seen = new Set<Id>();
  let nearestNamedParent: SceneNode | undefined;
  let parentId = id;
  while (parentId !== null && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    if (parent.type === "core.section" && names.has(parent.id)) return parent;
    if (!nearestNamedParent && names.has(parent.id) && parent.texts["title"]?.trim()) {
      nearestNamedParent = parent;
    }
    parentId = parent.parentId;
  }
  return nearestNamedParent;
}

/** Search the portable scene using text from supported shapes and their trusted names. */
export function searchScene(
  scene: Scene,
  query: string,
  lookup: (type: string) => ShapeDefinition | undefined,
): readonly SearchMatch[] {
  const needle = normalized(query.trim());
  if (needle === "") return [];
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const names = new Map<Id, string>();
  const sectionName = (node: SceneNode): string => {
    if (node.type === "core.section") return sectionDisplayTitle(node.texts["title"]);
    const title = node.texts["title"]?.trim();
    return title?.length ? title : (names.get(node.id) ?? node.id);
  };
  for (const node of scene.nodes) {
    const definition = lookup(node.type);
    if (definition?.v !== node.v) continue;
    const name = definition.accessibleName(node).trim();
    names.set(node.id, name === "" ? node.id : name);
  }
  const matches: SearchMatch[] = [];
  const include = (
    id: Id,
    name: string,
    type: string,
    section: string | null,
    texts: readonly string[],
  ): void => {
    if (
      [id, name, ...(section === null ? [] : [section]), ...texts].some((part) =>
        normalized(part).includes(needle),
      )
    ) {
      matches.push({ id, name, type, section });
    }
  };
  for (const node of scene.nodes) {
    const supported = names.has(node.id);
    const section =
      supported && node.type === "core.section" ? node : namedAncestor(node.parentId, byId, names);
    include(
      node.id,
      names.get(node.id) ?? node.id,
      node.type,
      section ? sectionName(section) : null,
      supported ? Object.values(node.texts) : [],
    );
  }
  for (const edge of scene.edges) {
    const sections = [edge.a, edge.b].flatMap((endpoint) => {
      if (endpoint.kind === "point") return [];
      const node = byId.get(endpoint.target);
      if (!node) return [];
      if (node.type === "core.section" && names.has(node.id)) return [node];
      const section = namedAncestor(node.parentId, byId, names);
      return section ? [section] : [];
    });
    const section = sections[0];
    const common =
      section && sections.every((item) => item.id === section.id) ? section : undefined;
    const supported =
      (edge.type === "core.connector" && edge.v === 1) || lookup(edge.type)?.v === edge.v;
    const label = supported ? edge.texts["label"]?.trim() : undefined;
    include(
      edge.id,
      label?.length ? label : edge.id,
      edge.type,
      common ? sectionName(common) : null,
      supported ? Object.values(edge.texts) : [],
    );
  }
  return matches;
}

/** Centre a search target without inspecting opaque shape payloads. */
export function searchTargetCenter(
  scene: Scene,
  id: Id,
  lookup: (type: string) => ShapeDefinition | undefined,
): Point | undefined {
  try {
    const node = scene.nodes.find((item) => item.id === id);
    if (node) return applyTransform(world(scene, id), { x: node.pose.w / 2, y: node.pose.h / 2 });
    const edge = scene.edges.find((item) => item.id === id);
    if (!edge) return undefined;
    const endpoints = resolveConnectorEndpoints(edge, (id) => {
      const node = scene.nodes.find((node) => node.id === id);
      const shape = node && lookup(node.type);
      return node && shape?.v === node.v ? { node, shape, world: world(scene, id) } : undefined;
    });
    const a = endpointPosition(endpoints[0]);
    const b = endpointPosition(endpoints[1]);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  } catch (error) {
    if (error instanceof CommandError) return undefined;
    throw error;
  }
}
