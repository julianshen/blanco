import { breakpoint, color, size } from "@blanco/theme";

export const controlsCss = `
@media (width < ${String(breakpoint.tablet.min)}px) {
  [data-workshop-ui] .workshop-inline-vote { display: none !important; }
  [data-workshop-ui] .workshop-theme-grid { grid-template-columns: minmax(0, 1fr) !important; }
}
[data-workshop-ui] button,
[data-workshop-ui] input,
[data-workshop-ui] select {
  font: inherit;
  min-width: ${String(size["target.min"])}px;
  min-height: ${String(size["target.min"])}px;
  border-radius: ${String(size.radius.sm)}px;
}
[data-workshop-ui] button:focus-visible,
[data-workshop-ui] input:focus-visible,
[data-workshop-ui] select:focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: 2px;
}
[data-workshop-ui] button {
  min-height: ${String(size["target.min"])}px;
  padding-inline: ${String(size.space["2"])}px;
  border: 1px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.sm)}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  font: inherit;
  cursor: pointer;
}
[data-workshop-ui] button:is(:disabled, [aria-disabled="true"]) {
  border-color: ${color["border.subtle"]};
  background: transparent;
  color: ${color["text.secondary"]};
  cursor: default;
}
[data-workshop-ui] button:is(:disabled, [aria-disabled="true"]) :is(svg) {
  color: ${color["text.secondary"]};
}
`;
