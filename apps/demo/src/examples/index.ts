import type { Manifest, Plugin, Registry, ShapeDefinition } from "@blanco/editor";
import type { Cleanup, Scene, SceneEdge, SceneNode } from "@blanco/model";
import { orgShapes, createOrgRules, ORG_MANIFEST } from "@blanco/plugin-org/rules";
import {
  workshopShapes,
  createWorkshopRules,
  WORKSHOP_MANIFEST,
} from "@blanco/plugin-workshop/rules";
import { kanbanShapes, createKanbanRules, KANBAN_MANIFEST } from "@blanco/plugin-kanban/rules";
import {
  architectureShapes,
  createArchitectureRules,
  ARCHITECTURE_MANIFEST,
  ARCHITECTURE_EDGE_TYPE,
} from "@blanco/plugin-architecture/rules";
import { flowShapes, createFlowRules, FLOW_MANIFEST } from "@blanco/plugin-flow/rules";
import {
  sequenceShapes,
  createSequenceRules,
  SEQUENCE_MANIFEST,
} from "@blanco/plugin-sequence/rules";
import { rackShapes, createRackRules, RACK_MANIFEST } from "@blanco/plugin-rack/rules";
import { fabShapes, createFabRules, FAB_MANIFEST } from "@blanco/plugin-fab/rules";

type DomainRules = Parameters<Registry["registerRules"]>[0];
type Node = (
  kind: string,
  id: string,
  x: number,
  y: number,
  patch?: {
    readonly texts?: SceneNode["texts"];
    readonly props?: SceneNode["props"];
    readonly parentId?: string;
  },
) => SceneNode;

export interface Example {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly scene: Scene;
  readonly shapes: readonly ShapeDefinition[];
  readonly rules: DomainRules;
  readonly plugin: Plugin;
}

function example(
  id: string,
  name: string,
  title: string,
  description: string,
  manifest: Manifest,
  shapes: readonly ShapeDefinition[],
  rules: DomainRules,
  diagram: (node: Node) => {
    readonly nodes: readonly SceneNode[];
    readonly edges?: readonly SceneEdge[];
  },
): Example {
  let serial = 0;
  const { nodes, edges = [] } = diagram((kind, nodeId, x, y, patch) => {
    const type = `${manifest.id}.${kind}`;
    const shape = shapes.find((candidate) => candidate.type === type);
    if (!shape) throw new Error(`Missing example shape ${type}`);
    const defaults = shape.defaults();
    const order = `h${String(++serial)}a`;
    return {
      id: nodeId,
      type,
      v: shape.v,
      parentId: patch?.parentId ?? null,
      order,
      pose: { ...defaults.pose, x, y },
      props: { ...defaults.props, ...patch?.props },
      texts: { ...defaults.texts, ...patch?.texts },
      assetIds: [],
    };
  });
  const plugin: Plugin = {
    manifest,
    activate(registry) {
      const cleanups: Cleanup[] = [];
      const dispose = (): void => {
        for (const cleanup of cleanups.splice(0).reverse()) cleanup();
      };
      const jobs = [
        ...shapes
          .filter((shape) => manifest.shapeTypes.includes(shape.type))
          .map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(rules),
      ];
      for (const job of jobs) {
        const result = job();
        if (!result.ok) {
          dispose();
          return result;
        }
        cleanups.push(result.value);
      }
      return { ok: true, value: dispose };
    },
  };
  return {
    id,
    name,
    description,
    shapes,
    rules,
    plugin,
    scene: {
      format: "blanco",
      version: 1,
      id: `example-${id}`,
      title,
      nodes,
      edges,
      assets: [],
      plugins: [{ id: manifest.id, version: manifest.version }],
    },
  };
}

/** [draft] Static examples have stable within-board object IDs and get a new document ID on open. */
export const examples: readonly Example[] = [
  example(
    "org",
    "Organization chart",
    "Engineering reporting lines",
    "Positions, people and reporting lines",
    ORG_MANIFEST,
    orgShapes,
    createOrgRules(),
    (n) => ({
      nodes: [
        n("department", "engineering", 120, 96, { texts: { name: "Engineering" } }),
        n("person", "morgan", 405, 96, { texts: { name: "Morgan" } }),
        n("position", "director", 255, 245, {
          texts: { title: "Engineering Director" },
          props: { departmentId: "engineering", personId: "morgan" },
        }),
        n("position", "platform", 110, 385, {
          texts: { title: "Platform Lead" },
          props: { managerId: "director", departmentId: "engineering" },
        }),
        n("position", "product", 395, 385, {
          texts: { title: "Product Engineering Lead" },
          props: { managerId: "director", departmentId: "engineering" },
        }),
      ],
    }),
  ),
  example(
    "workshop",
    "Brainstorming and dot voting",
    "Neighborhood ideas",
    "Ideas and a local practice vote",
    WORKSHOP_MANIFEST,
    workshopShapes,
    createWorkshopRules(),
    (n) => ({
      nodes: [
        n("theme", "theme", 120, 100, { texts: { title: "Make walking easier" } }),
        n("sticky", "routes", 150, 315, {
          props: { themeId: "theme" },
          texts: { body: "Show shaded routes" },
        }),
        n("sticky", "crossings", 360, 315, {
          props: { themeId: "theme" },
          texts: { body: "Mark safe crossings" },
        }),
        n("round", "practice", 510, 100, {
          props: { budgetPerMember: 3, localPractice: true },
          texts: { title: "Local practice round" },
        }),
        n("candidate", "practice-routes", 610, 285, {
          props: { roundId: "practice", ideaId: "routes" },
        }),
        n("candidate", "practice-crossings", 610, 380, {
          props: { roundId: "practice", ideaId: "crossings" },
        }),
      ],
    }),
  ),
  example(
    "kanban",
    "Kanban task board",
    "City Guide Launch",
    "Cards, columns and work-in-progress limits",
    KANBAN_MANIFEST,
    kanbanShapes,
    createKanbanRules({ hardWip: false }),
    (n) => ({
      nodes: [
        n("board", "delivery", 90, 100, { texts: { title: "Delivery board" } }),
        n("column", "backlog", 8, 40, {
          parentId: "delivery",
          texts: { title: "Backlog" },
          props: { wipLimit: 4 },
        }),
        n("column", "progress", 256, 40, {
          parentId: "delivery",
          texts: { title: "In Progress" },
          props: { wipLimit: 3 },
        }),
        n("column", "review", 504, 40, {
          parentId: "delivery",
          texts: { title: "In Review" },
          props: { wipLimit: 2 },
        }),
        n("card", "TR-41", 12, 40, {
          parentId: "backlog",
          texts: { title: "Offline route map" },
          props: { taskId: "TR-41", tags: ["Maps"] },
        }),
        n("card", "TR-43", 12, 40, {
          parentId: "progress",
          texts: { title: "Route preview" },
          props: { taskId: "TR-43" },
        }),
        n("card", "TR-46", 12, 40, {
          parentId: "review",
          texts: { title: "Walking time", acceptance: "卡片顯示步行時間" },
          props: {
            taskId: "TR-46",
            tags: ["Mobile", "Maps"],
            checklist: { time: { text: "Verify the estimated time", done: false, order: "h" } },
          },
        }),
      ],
    }),
  ),
  example(
    "architecture",
    "Software architecture",
    "Image processing system",
    "Services, queues and storage links",
    ARCHITECTURE_MANIFEST,
    architectureShapes,
    createArchitectureRules(),
    (n) => ({
      nodes: [
        n("service", "web", 100, 145, { texts: { name: "Upload API" } }),
        n("queue", "jobs", 365, 145, { texts: { name: "Image jobs" } }),
        n("worker", "image-worker", 615, 145, { texts: { name: "Image Worker" } }),
        n("database", "library", 615, 335, { texts: { name: "Image library" } }),
      ],
      edges: [
        ["web", "jobs", "Enqueue image"],
        ["jobs", "image-worker", "Process image"],
        ["image-worker", "library", "Store thumbnail"],
      ].map(([from, to, label], i) => ({
        id: `link-${String(i)}`,
        type: ARCHITECTURE_EDGE_TYPE,
        v: 1,
        order: `h${String(i)}a`,
        a: { kind: "bound", target: from ?? "", portId: "out", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: to ?? "", portId: "in", fallback: { x: 0, y: 0 } },
        props: {},
        texts: { label: label ?? "" },
      })),
    }),
  ),
  example(
    "flow",
    "Swimlane flowchart",
    "Route review workflow",
    "A two-branch decision in a review lane",
    FLOW_MANIFEST,
    flowShapes,
    createFlowRules(),
    (n) => ({
      nodes: [
        n("lane", "review", 100, 100, {
          props: { responsibleRole: "Reviewer" },
          texts: { title: "Route review" },
        }),
        n("activity", "inspect", 135, 160, {
          props: { laneId: "review", responsibleRole: "Reviewer" },
          texts: { label: "Inspect route" },
        }),
        n("decision", "ready", 360, 160, {
          props: { laneId: "review", responsibleRole: "Reviewer" },
          texts: { label: "Ready to publish?" },
        }),
        n("end", "publish", 650, 160, { texts: { label: "Publish" } }),
        n("activity", "revise", 360, 320, { texts: { label: "Revise route" } }),
      ],
      edges: [
        ["inspect", "ready", ""],
        ["ready", "publish", "Ready"],
        ["ready", "revise", "Needs changes"],
      ].map(([from, to, label], i) => ({
        id: `branch-${String(i)}`,
        type: "blanco.flow.edge",
        v: 1,
        order: `h${String(i)}a`,
        a: { kind: "bound", target: from ?? "", portId: "out", fallback: { x: 0, y: 0 } },
        b: { kind: "bound", target: to ?? "", portId: "in", fallback: { x: 0, y: 0 } },
        props: {},
        texts: { condition: label ?? "" },
      })),
    }),
  ),
  example(
    "sequence",
    "Sequence diagram",
    "Walk time request",
    "Participants, a call and its return",
    SEQUENCE_MANIFEST,
    sequenceShapes,
    createSequenceRules(),
    (n) => ({
      nodes: [
        n("participant", "app", 150, 100, { texts: { name: "City app" } }),
        n("participant", "api", 530, 100, { texts: { name: "Routing API" } }),
        n("event", "request", 230, 230, {
          props: { fromParticipantId: "app", toParticipantId: "api" },
          texts: { label: "Request walk time" },
        }),
        n("event", "reply", 230, 330, {
          props: {
            kind: "return",
            fromParticipantId: "api",
            toParticipantId: "app",
            callEventId: "request",
          },
          texts: { label: "Walking duration" },
        }),
        n("activation", "response", 560, 215, {
          props: { participantId: "api", startEventId: "request", endEventId: "reply" },
        }),
      ],
    }),
  ),
  example(
    "rack",
    "Data center rack",
    "Network rack A",
    "Mounted equipment and a spare switch",
    RACK_MANIFEST,
    rackShapes,
    createRackRules(),
    (n) => ({
      nodes: [
        n("room", "room", 100, 100, { texts: { title: "Network room" } }),
        n("rack", "rack-a", 35, 50, { parentId: "room", texts: { title: "Rack A" } }),
        n("equipment", "router", 165, 50, {
          parentId: "room",
          props: { rackId: "rack-a", startU: 1, heightU: 2 },
          texts: { title: "Edge router" },
        }),
        n("equipment", "switch", 165, 120, {
          parentId: "room",
          props: { rackId: "rack-a", startU: 3, heightU: 1 },
          texts: { title: "Access switch" },
        }),
        n("equipment", "spare", 320, 50, { parentId: "room", texts: { title: "Spare switch" } }),
      ],
    }),
  ),
  example(
    "fab",
    "Fab layout",
    "Process bay layout",
    "Equipment footprints and clearance zones",
    FAB_MANIFEST,
    fabShapes,
    createFabRules(),
    (n) => ({
      nodes: [
        n("plan", "plan", 80, 90, { texts: { name: "Process bay A" } }),
        n("area", "etch", 140, 160, { props: { planId: "plan" }, texts: { name: "Etch bay" } }),
        n("equipment", "etcher", 195, 210, {
          props: { planId: "plan", clearance: 15 },
          texts: { name: "Etch tool" },
        }),
        n("equipment", "meter", 365, 235, {
          props: { planId: "plan", clearance: 10 },
          texts: { name: "Metrology station" },
        }),
        n("path", "aisle", 570, 160, {
          props: { planId: "plan" },
          texts: { name: "Service aisle" },
        }),
      ],
    }),
  ),
];
