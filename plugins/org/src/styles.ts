import { color, size } from "@blanco/theme";

export const controlsCss = `
[data-org-ui] button,
[data-org-ui] input,
[data-org-ui] select {
  font: inherit;
  min-width: ${String(size["target.min"])}px;
  min-height: ${String(size["target.min"])}px;
  border-radius: ${String(size.radius.sm)}px;
}
[data-org-ui] button:focus-visible,
[data-org-ui] input:focus-visible,
[data-org-ui] select:focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: 2px;
}
[data-org-ui] button {
  min-height: ${String(size["target.min"])}px;
  padding-inline: ${String(size.space["2"])}px;
  border: 1px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.sm)}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  font: inherit;
  cursor: pointer;
}
[data-org-ui] button:is(:disabled, [aria-disabled="true"]) {
  border-color: ${color["border.subtle"]};
  background: transparent;
  color: ${color["text.secondary"]};
  cursor: default;
}
[data-org-ui] button:is(:disabled, [aria-disabled="true"]) :is(svg) {
  color: ${color["text.secondary"]};
}
`;
