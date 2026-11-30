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
`;
