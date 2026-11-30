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
`;
