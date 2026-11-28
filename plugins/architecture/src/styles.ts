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
`;
