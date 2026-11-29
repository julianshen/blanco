import { color, size } from "@blanco/theme";

export const controlsCss = `
[data-rack-ui] button,
[data-rack-ui] input,
[data-rack-ui] select {
  min-height: ${String(size["target.min"])}px;
  font: inherit;
  box-sizing: border-box;
  border-radius: ${String(size.radius.sm)}px;
  border: 1px solid ${color["border.default"]};
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  padding-inline: ${String(size.space["2"])}px;
}
[data-rack-ui] button { cursor: pointer; }
[data-rack-ui] button:disabled { opacity: 0.55; cursor: not-allowed; }
[data-rack-ui] :is(button, input, select):focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: 2px;
}
`;
