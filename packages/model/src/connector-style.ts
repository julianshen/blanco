/** Closed style vocabulary for core connectors. Missing fields retain the original line. [B08; draft] */
export const connectorStyles = {
  stroke: [
    "border.strong",
    "text.primary",
    "action.primary",
    "status.success",
    "status.danger",
    "status.warning",
    "presence.3",
    "presence.4",
    "presence.5",
    "presence.6",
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
