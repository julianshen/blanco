/** Closed style vocabulary for core connectors. Missing fields retain the original line. [B08; draft] */
export const connectorStyles = {
  stroke: [
    "border.strong",
    "sticky.yellow",
    "sticky.purple",
    "sticky.green",
    "sticky.orange",
    "sticky.pink",
    "sticky.coral",
    "sticky.blue",
    "sticky.teal",
    "sticky.lime",
    "sticky.violet",
    "sticky.grey",
    "surface.panel",
    "accent.purple",
    "accent.blue",
    "accent.green",
  ],
  strokeWidth: ["thin", "medium", "thick"],
  dash: ["solid", "dashed", "dotted"],
  startArrow: ["none", "arrow"],
  endArrow: ["none", "arrow"],
} as const;
export type ConnectorStyleField = keyof typeof connectorStyles;
export const connectorDefaults = {
  stroke: "border.strong",
  strokeWidth: "medium",
  dash: "solid",
  startArrow: "none",
  endArrow: "none",
} as const satisfies { [K in ConnectorStyleField]: (typeof connectorStyles)[K][number] };
