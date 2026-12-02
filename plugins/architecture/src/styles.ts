import { color, size } from "@blanco/theme";

export const controlsCss = `
[data-arch-ui] button,
[data-arch-ui] input,
[data-arch-ui] select {
  font: inherit;
  min-height: ${String(size["target.min"])}px;
  border-radius: ${String(size.radius.sm)}px;
}
[data-arch-ui] button:focus-visible,
[data-arch-ui] input:focus-visible,
[data-arch-ui] select:focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: 2px;
}
[data-arch-ui] button {
  min-height: ${String(size["target.min"])}px;
  padding-inline: ${String(size.space["2"])}px;
  border: 1px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.sm)}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  font: inherit;
  cursor: pointer;
}
[data-arch-ui] button:is(:disabled, [aria-disabled="true"]) {
  border-color: ${color["border.subtle"]};
  background: transparent;
  color: ${color["text.secondary"]};
  cursor: default;
}
[data-arch-ui] button:is(:disabled, [aria-disabled="true"]) :is(svg) {
  color: ${color["text.secondary"]};
}
`;
