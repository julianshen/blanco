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
[data-sequence-ui] button {
  min-height: ${String(size["target.min"])}px;
  padding-inline: ${String(size.space["2"])}px;
  border: 1px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.sm)}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  font: inherit;
  cursor: pointer;
}
[data-sequence-ui] button:is(:disabled, [aria-disabled="true"]) {
  border-color: ${color["border.subtle"]};
  background: transparent;
  color: ${color["text.secondary"]};
  cursor: default;
}
[data-sequence-ui] button:is(:disabled, [aria-disabled="true"]) :is(svg) {
  color: ${color["text.secondary"]};
}
`;
