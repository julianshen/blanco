import { color, size } from "@blanco/theme";

export const controlsCss = `
[data-sequence-ui] button,
[data-sequence-ui] input,
[data-sequence-ui] select {
  font: inherit;
  min-height: ${String(size["target.min"])}px;
  border-radius: ${String(size.radius.sm)}px;
}
[data-sequence-ui] button:focus-visible,
[data-sequence-ui] input:focus-visible,
[data-sequence-ui] select:focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: 2px;
}
`;
