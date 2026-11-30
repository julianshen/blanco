import type { ShapeDefinition } from "@blanco/editor";
import type { Scene, SceneEdge, SceneNode } from "@blanco/model";
import { createArchitecturePlugin } from "@blanco/plugin-architecture";
import { ARCHITECTURE_EDGE_TYPE, architectureShapes } from "@blanco/plugin-architecture/rules";
import { createFabPlugin } from "@blanco/plugin-fab";
import { fabShapes } from "@blanco/plugin-fab/rules";
import { createFlowPlugin } from "@blanco/plugin-flow";
import { flowShapes } from "@blanco/plugin-flow/rules";
import { kanbanPlugin } from "@blanco/plugin-kanban";
import { kanbanShapes } from "@blanco/plugin-kanban/rules";
import { createOrgPlugin } from "@blanco/plugin-org";
import { orgShapes } from "@blanco/plugin-org/rules";
import { createRackPlugin } from "@blanco/plugin-rack";
import { rackShapes } from "@blanco/plugin-rack/rules";
import { createSequencePlugin } from "@blanco/plugin-sequence";
import { sequenceShapes } from "@blanco/plugin-sequence/rules";
import { tablePlugin } from "@blanco/plugin-table";
import { fieldPortId, tableEntity } from "@blanco/plugin-table/rules";
import { createWorkshopPlugin } from "@blanco/plugin-workshop";
import { workshopShapes } from "@blanco/plugin-workshop/rules";
import type { PresentationPlugin } from "@blanco/react";

export const demoActorId = "demo-user";

export type ExampleId =
  "org" | "workshop" | "kanban" | "architecture" | "flow" | "sequence" | "rack" | "fab" | "table";

type Node = (
  kind: string,
  id: string,
  x: number,
  y: number,
  patch?: {
    readonly texts?: SceneNode["texts"];
    readonly props?: SceneNode["props"];
    readonly parentId?: string;
    readonly pose?: Partial<SceneNode["pose"]>;
  },
) => SceneNode;

export interface Example {
  readonly id: ExampleId;
  readonly name: string;
  readonly description: string;
  readonly scene: Scene;
  readonly plugin: PresentationPlugin;
}

function example(
  id: ExampleId,
  name: string,
  title: string,
  description: string,
  plugin: PresentationPlugin,
  shapes: readonly ShapeDefinition[],
  diagram: (node: Node) => {
    readonly nodes: readonly SceneNode[];
    readonly edges?: readonly SceneEdge[];
  },
): Example {
  const { manifest } = plugin;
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
      pose: { ...defaults.pose, x, y, ...patch?.pose },
      props: { ...defaults.props, ...patch?.props },
      texts: { ...defaults.texts, ...patch?.texts },
      assetIds: [],
    };
  });
  return {
    id,
    name,
    description,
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
    createOrgPlugin(),
    orgShapes,
    (n) => ({
      nodes: [
        n("department", "engineering", 120, 96, { texts: { name: "Engineering" } }),
        n("person", "morgan", 405, 96, { texts: { name: "Morgan" } }),
        n("department", "operations", 620, 96, { texts: { name: "Operations" } }),
        n("position", "operations-director", 620, 245, {
          texts: { title: "Operations Director" },
          props: { departmentId: "operations" },
        }),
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
    createWorkshopPlugin({ actorId: demoActorId }),
    workshopShapes,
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
          props: { budgetPerMember: 1, localPractice: true },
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
    kanbanPlugin,
    kanbanShapes,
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
        n("card", "TR-38", 12, 40, {
          parentId: "review",
          texts: { title: "Map legend" },
          props: { taskId: "TR-38" },
        }),
        n("card", "TR-46", 12, 160, {
          parentId: "backlog",
          texts: { title: "Walking time" },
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
    createArchitecturePlugin(),
    architectureShapes,
    (n) => ({
      nodes: [
        n("boundary", "app-boundary", 80, 100, {
          pose: { w: 520, h: 260 },
          texts: { name: "Application services" },
        }),
        n("boundary", "worker-boundary", 80, 430, {
          pose: { w: 520, h: 190 },
          texts: { name: "Background processing" },
        }),
        n("service", "web", 20, 50, {
          parentId: "app-boundary",
          texts: { name: "Upload API" },
        }),
        n("queue", "jobs", 260, 50, {
          parentId: "app-boundary",
          texts: { name: "Image jobs" },
        }),
        n("worker", "image-worker", 20, 150, {
          parentId: "worker-boundary",
          texts: { name: "Image Worker" },
        }),
        n("database", "library", 260, 150, {
          parentId: "app-boundary",
          texts: { name: "Image library" },
        }),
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
        props: { event: label ?? "" },
        texts: {},
      })),
    }),
  ),
  example(
    "flow",
    "Swimlane flowchart",
    "Route review workflow",
    "A two-branch decision in a review lane",
    createFlowPlugin(),
    flowShapes,
    (n) => ({
      nodes: [
        n("lane", "review", 100, 100, {
          props: { responsibleRole: "Reviewer" },
          texts: { title: "Route review" },
        }),
        n("lane", "updates", 100, 345, {
          props: { responsibleRole: "Contributor" },
          texts: { title: "Route updates" },
        }),
        n("activity", "inspect", 135, 160, {
          props: { laneId: "review", responsibleRole: "Reviewer" },
          texts: { label: "Inspect route" },
        }),
        n("decision", "ready", 360, 160, {
          props: { laneId: "review", responsibleRole: "Reviewer" },
          texts: { label: "Approved?" },
        }),
        n("activity", "review-copy", 135, 260, {
          props: { laneId: "review", responsibleRole: "Reviewer" },
          texts: { label: "Review copy" },
        }),
        n("activity", "schedule", 580, 160, {
          props: { laneId: "review", responsibleRole: "Reviewer" },
          texts: { label: "Schedule" },
        }),
        n("end", "publish", 800, 160, {
          props: { laneId: "review", responsibleRole: "Reviewer" },
          texts: { label: "Publish" },
        }),
        n("activity", "revise", 360, 405, {
          props: { laneId: "updates", responsibleRole: "Contributor" },
          texts: { label: "Revise route" },
        }),
      ],
      edges: [
        ["inspect", "review-copy", ""],
        ["review-copy", "ready", ""],
        ["ready", "schedule", "Yes"],
        ["schedule", "publish", ""],
        ["ready", "revise", "No"],
        ["revise", "review-copy", ""],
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
    "Participants and alternative responses to a call",
    createSequencePlugin(),
    sequenceShapes,
    (n) => ({
      nodes: [
        n("participant", "app", 150, 100, { texts: { name: "App" } }),
        n("participant", "api", 530, 100, { texts: { name: "API" } }),
        n("participant", "db", 265, 100, { texts: { name: "DB" } }),
        n("event", "request", 230, 230, {
          props: { fromParticipantId: "app", toParticipantId: "api" },
          texts: { label: "POST /favorites" },
        }),
        n("fragment", "favorites-alt", 110, 290, {
          pose: { w: 580, h: 170 },
          props: {
            kind: "alt",
            branches: {
              new: { label: "new favorite" },
              existing: { label: "already saved" },
            },
          },
          texts: { title: "alt" },
        }),
        n("event", "reply", 110, 50, {
          parentId: "favorites-alt",
          props: {
            kind: "return",
            fromParticipantId: "api",
            toParticipantId: "app",
            callEventId: "request",
            branchId: "new",
          },
          texts: { label: "201 Created" },
        }),
        n("event", "reply-existing", 110, 110, {
          parentId: "favorites-alt",
          props: {
            kind: "return",
            fromParticipantId: "api",
            toParticipantId: "app",
            callEventId: "request",
            branchId: "existing",
          },
          texts: { label: "200 OK" },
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
    createRackPlugin(),
    rackShapes,
    (n) => ({
      nodes: [
        n("room", "room", 100, 100, { texts: { title: "Network room" } }),
        n("rack", "rack-a", 35, 50, { parentId: "room", texts: { title: "Rack A" } }),
        n("equipment", "router", 165, 50, {
          parentId: "room",
          props: { rackId: "rack-a", startU: 1, heightU: 18 },
          texts: { title: "Edge router" },
        }),
        n("equipment", "switch", 165, 120, {
          parentId: "room",
          props: { rackId: "rack-a", startU: 19, heightU: 1 },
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
    createFabPlugin(),
    fabShapes,
    (n) => ({
      nodes: [
        n("plan", "plan-b", 20, 32, {
          pose: { w: 630, h: 280 },
          props: { sourcePlanId: "plan-a", planVersion: "2" },
          texts: { name: "Plan B" },
        }),
        n("area", "etch", 45, 66, {
          props: { planId: "plan-b" },
          texts: { name: "Etch bay" },
        }),
        n("equipment", "eq-l07-b", 160, 120, {
          pose: { w: 120, h: 70 },
          props: { planId: "plan-b", clearance: 60, sourceId: "eq-l07-a" },
          texts: { name: "EQ-L07" },
        }),
        n("equipment", "meter", 380, 120, {
          props: { planId: "plan-b", clearance: 10 },
          texts: { name: "Metrology station" },
        }),
        n("path", "route-b", 140, 260, {
          pose: { w: 240, h: 44 },
          props: { planId: "plan-b" },
          texts: { name: "Main Wafer Route" },
        }),
        n("plan", "plan-a", 20, 350, {
          pose: { w: 630, h: 145 },
          texts: { name: "Plan A" },
        }),
        n("equipment", "eq-l07-a", 160, 400, {
          pose: { w: 120, h: 70 },
          props: { planId: "plan-a", clearance: 60 },
          texts: { name: "EQ-L07" },
        }),
      ],
    }),
  ),
  example(
    "table",
    "ER tables",
    "Order relationships",
    "Tables with stable, connectable field ports",
    tablePlugin,
    [tableEntity],
    (n) => {
      const nodes = [
        n("entity", "customers", 16, 32, {
          texts: { title: "Customers" },
          props: {
            fields: {
              "customer-email": {
                partId: "customer-email",
                name: "email",
                type: "text",
                key: false,
                order: "z",
              },
              "customer-id": {
                partId: "customer-id",
                name: "id",
                type: "uuid",
                key: true,
                order: "h",
              },
            },
          },
        }),
        n("entity", "orders", 246, 72, {
          texts: { title: "Orders" },
          props: {
            fields: {
              "order-id": { partId: "order-id", name: "id", type: "uuid", key: true, order: "h" },
              "order-customer": {
                partId: "order-customer",
                name: "customer_id",
                type: "uuid",
                key: false,
                order: "q",
              },
            },
          },
        }),
        n("entity", "items", 476, 118, {
          texts: { title: "Order items" },
          props: {
            fields: {
              "item-id": { partId: "item-id", name: "id", type: "uuid", key: true, order: "h" },
              "item-order": {
                partId: "item-order",
                name: "order_id",
                type: "uuid",
                key: false,
                order: "q",
              },
            },
          },
        }),
      ];
      const bound = (target: string, partId: string, side: "left" | "right"): SceneEdge["a"] => {
        const node = nodes.find(({ id }) => id === target);
        const portId = fieldPortId(partId, side);
        const port = node && tableEntity.geometry.ports(node).find(({ id }) => id === portId);
        if (!node || !port) throw new Error(`Missing table fixture port ${portId}`);
        return {
          kind: "bound",
          target,
          portId,
          fallback: { x: node.pose.x + port.at.x, y: node.pose.y + port.at.y },
        };
      };
      const edges: SceneEdge[] = [
        {
          id: "orders-customer",
          type: "core.connector",
          v: 1,
          order: "ta",
          a: bound("customers", "customer-id", "right"),
          b: bound("orders", "order-customer", "left"),
          props: {},
          texts: {},
        },
        {
          id: "items-order",
          type: "core.connector",
          v: 1,
          order: "tb",
          a: bound("orders", "order-id", "right"),
          b: bound("items", "item-order", "left"),
          props: {},
          texts: {},
        },
      ];
      return { nodes, edges };
    },
  ),
];
