import { color, size } from "@blanco/theme";

export const controlsCss = `
[data-flow-ui] button,
[data-flow-ui] input,
[data-flow-ui] select {
  font: inherit;
  min-width: ${String(size["target.min"])}px;
  min-height: ${String(size["target.min"])}px;
  border-radius: ${String(size.radius.sm)}px;
}
[data-flow-ui] button:focus-visible,
[data-flow-ui] input:focus-visible,
[data-flow-ui] select:focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: 2px;
}
`;
