/**
 * Typed inputs for the eight reference domain commands.
 * Source: architecture spec p20, p21 and product spec p14 to p21.
 * Command ids follow the provisional convention in docs/specs/revisions.md R-10.
 * Input field names are draft: the spec names each command and what it identifies or checks.
 */

import type { Id, OrderKey } from "@blanco/model";

/** Where to place an item relative to its siblings. [arch p26 "order anchors"] */
export type OrderAnchor =
  | { readonly at: "first" }
  | { readonly at: "last" }
  | { readonly at: "before"; readonly id: Id }
  | { readonly at: "after"; readonly id: Id }
  | { readonly at: "key"; readonly order: OrderKey };

/** A port on a node. [arch p26 "endpoints"] */
export interface EndpointRef {
  readonly nodeId: Id;
  readonly portId: string;
}

export interface DomainInputs {
  /** U-01. Sets a new manager. Null moves the position to the root. [arch p20] */
  readonly "blanco.org.reparent": {
    readonly positionId: Id;
    readonly managerId: Id | null;
    /** Required when the position being moved is deleted with reports. [product p14] */
    readonly successorId?: Id;
  };
  /** U-02. Identifies (round, actor, idea). Actor comes from the session. [arch p20] */
  readonly "blanco.workshop.vote": {
    readonly roundId: Id;
    readonly ideaId: Id;
    /** +1 casts a point, -1 retracts one. [product p15 "vote or retract votes"] */
    readonly delta: 1 | -1;
  };
  /** U-03. Can expand to node.place. [arch p20] */
  readonly "blanco.kanban.move": {
    readonly cardId: Id;
    readonly columnId: Id;
    readonly position: OrderAnchor;
  };
  /** U-04. Identifies compatible endpoints. [arch p20] */
  readonly "blanco.architecture.connect": {
    readonly edgeId: Id;
    readonly from: EndpointRef;
    readonly to: EndpointRef;
    readonly protocol?: string;
    readonly event?: string;
    /** [product p17 "protocol, event name and description"] */
    readonly description?: string;
  };
  /** U-05. Splits one edge into two and keeps the condition on the source side. [arch p21] */
  readonly "blanco.flow.insertStep": {
    readonly edgeId: Id;
    readonly stepId: Id;
    readonly newEdgeId: Id;
    /** Null for a step outside every lane. [product p18 "at most one lane"] */
    readonly laneId: Id | null;
    readonly kind: "activity" | "decision" | "end";
  };
  /** U-06. Moves events or fragment members. [arch p21] */
  readonly "blanco.sequence.reorder": {
    readonly eventId: Id;
    readonly position: OrderAnchor;
    /** Target fragment branch, or null for the top level. */
    readonly fragmentId: Id | null;
  };
  /** U-07. Checks starting and ending U, contiguous space and face conflicts. [arch p21] */
  readonly "blanco.rack.mount":
    | {
        readonly equipmentId: Id;
        /** Null returns the equipment to Unassigned, so no slot is given. [product p20] */
        readonly rackId: null;
      }
    | {
        readonly equipmentId: Id;
        readonly rackId: Id;
        /** Lowest occupied unit, counted from 1. */
        readonly startU: number;
        readonly heightU: number;
        readonly face: "front" | "rear" | "both";
        readonly depthGroup?: string;
      };
  /** U-08. Evaluates hard conflicts and reviewable warnings in model units. [arch p21] */
  readonly "blanco.fab.placeEquipment": {
    readonly planId: Id;
    readonly equipmentId: Id;
    /** Model units of the plan, not screen pixels. [product p21] */
    readonly x: number;
    readonly y: number;
    /** Clockwise, in degrees. [product p21 mockup "90 degrees"] */
    readonly rotation: number;
    readonly unit: "mm" | "m" | "in" | "ft";
  };
}

export const DOMAIN_COMMANDS = [
  "blanco.org.reparent",
  "blanco.workshop.vote",
  "blanco.kanban.move",
  "blanco.architecture.connect",
  "blanco.flow.insertStep",
  "blanco.sequence.reorder",
  "blanco.rack.mount",
  "blanco.fab.placeEquipment",
] as const satisfies readonly (keyof DomainInputs)[];
export type DomainCommand = (typeof DOMAIN_COMMANDS)[number];
