import { color, size } from "@blanco/theme";

export const controlsCss = `
[data-fab-ui] button,
[data-fab-ui] input,
[data-fab-ui] select {
  min-height: ${String(size["target.min"])}px;
  font: inherit;
  box-sizing: border-box;
  border-radius: ${String(size.radius.sm)}px;
  border: 1px solid ${color["border.default"]};
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  padding-inline: ${String(size.space["2"])}px;
}
[data-fab-ui] button { cursor: pointer; }
[data-fab-ui] button:disabled { opacity: 0.55; cursor: not-allowed; }
[data-fab-ui] :is(button, input, select):focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: 2px;
}
`;
