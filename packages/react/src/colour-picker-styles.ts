import { breakpoint, color, size, type } from "@blanco/theme";

const hairline = `${String(size["selection.outlineMember"])}px`;
const ring = `${String(size["selection.outline"])}px`;

/** A diagonal stroke distinguishes no colour from a solid white swatch. */
export const noColour = `linear-gradient(135deg, transparent calc(50% - ${hairline}), ${color["border.strong"]} calc(50% - ${hairline}), ${color["border.strong"]} calc(50% + ${hairline}), transparent calc(50% + ${hairline})) ${color["surface.panel"]}`;

export const pickerCss = `
[data-blanco-board] .blanco-color-picker {
  --cell: ${String(size["target.min"])}px; --circle: ${String(size["colourPicker.swatchTouch"])}px;
  display: grid; gap: ${String(size.space["2"])}px; min-width: 0;
  font-size: ${String(type.body.size)}px; font-weight: ${String(type.body.weight)}; color: ${color["text.primary"]};
}
[data-blanco-board] .blanco-ui-menu:has(.blanco-color-picker) {
  box-sizing: border-box; width: max-content; max-width: 100%;
  padding: ${String(size.space["3"])}px;
}
@media (pointer: fine) and (min-width: ${String(breakpoint.desktop.min)}px) {
  [data-blanco-board] .blanco-color-picker { --cell: ${String(size.space["6"])}px; --circle: ${String(size.space["5"])}px; }
  [data-blanco-board] .blanco-ui-menu:has(.blanco-color-picker) { width: ${String(size["colourPicker.width"])}px; }
}
.blanco-placement-colours .blanco-color-grid { display:flex; overflow-x:auto; justify-content:start; max-width: min(${size["colourPicker.placementMaxWidth"]},calc(var(--cell) * ${String(size["colourPicker.placementColumns"])})); }
.blanco-phone-tool-hint:has(.blanco-placement-colours) {inset-inline-end:calc(2 * var(--phone-space) + var(--phone-fit-width) + env(safe-area-inset-right,0px));}
.blanco-phone .blanco-placement-colours .blanco-color-grid {max-width:100%;}
.blanco-placement-colours [aria-checked="true"] .blanco-color-circle {outline: ${ring} solid ${color["action.primary"]}; outline-offset: ${hairline};}
[data-blanco-board] .blanco-color-picker p {
  margin: 0; text-transform: none; letter-spacing: normal; font: inherit;
}
[data-blanco-board] .blanco-color-picker .blanco-color-header,
[data-blanco-board] .blanco-custom-colour > p:first-child { font-weight: ${String(type.bodyStrong.weight)}; }
.blanco-color-grid {
  display: grid; grid-template-columns: repeat(6, var(--cell)); justify-content: space-between;
}
[data-blanco-board] .blanco-color-picker .blanco-color-grid button {
  box-sizing: border-box; display: grid; place-items: center;
  justify-content: center; width: var(--cell); height: var(--cell); min-width: var(--cell); min-height: var(--cell);
  padding: 0; border: 0; border-radius: ${String(size.radius.md)}px; background: transparent; cursor: pointer;
}
[data-blanco-board] .blanco-color-grid button:is(:hover, [data-highlighted]) { background: ${color["surface.sunken"]}; }
.blanco-color-circle {
  box-sizing: border-box; width: var(--circle); height: var(--circle);
  display: grid; place-items: center; border-radius: 50%; border: ${hairline} solid ${color["border.control"]};
}
.blanco-color-grid button:is([aria-pressed="true"], [aria-current="true"]) .blanco-color-circle {
  outline: ${ring} solid ${color["action.primary"]}; outline-offset: ${hairline};
}
[data-blanco-board] .blanco-color-circle .blanco-ui-icon { color: inherit; }
.blanco-color-grid button:focus-visible, .blanco-colour-plane:focus-visible {
  outline: ${ring} solid ${color["focus.ring"]}; outline-offset: -${ring};
}
.blanco-color-options, .blanco-colour-actions { display: flex; gap: ${String(size.space["1"])}px; flex-wrap: wrap; }
.blanco-color-options button {
  display: inline-flex; align-items: center; justify-content: center; gap: ${String(size.space["1"])}px;
  padding-inline: ${String(size.space["2"])}px;
  font: inherit; color: inherit; cursor: pointer; min-height: var(--blanco-ui-target);
  min-width: var(--blanco-ui-target); border: ${hairline} solid ${color["border.control"]}; border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.panel"]};
}
.blanco-color-options button:is([aria-pressed="true"], [aria-current="true"]) { background: ${color["surface.primarySubtle"]}; }
.blanco-custom-colour { display: grid; gap: ${String(size.space["2"])}px; }
.blanco-custom-colour label { display: grid; gap: ${String(size.space["1"])}px; }
[data-blanco-board] .blanco-custom-colour input {
  box-sizing: border-box; min-width: 0; width: 100%; min-height: var(--blanco-ui-target); font: inherit;
  color: ${color["text.primary"]}; background: ${color["surface.panel"]}; border: ${hairline} solid ${color["border.control"]};
  padding-inline: ${String(size.space["2"])}px; border-radius: ${String(size.radius.md)}px;
}
.blanco-colour-plane {
  position: relative; overflow: hidden; box-sizing: border-box; block-size: ${String(size["colourPicker.planeHeight"])}px;
  border: ${hairline} solid ${color["border.control"]}; border-radius: ${String(size.radius.md)}px; touch-action: none; cursor: crosshair;
}
.blanco-colour-shade { position: absolute; inset: 0; background: ${color["text.onCustomLight"]}; pointer-events: none; }
.blanco-colour-marker {
  position: absolute; box-sizing: border-box; width: ${String(size.space["4"])}px; height: ${String(size.space["4"])}px; border-radius: 50%;
  border: ${ring} solid ${color["surface.panel"]}; box-shadow: 0 0 0 ${hairline} ${color["text.primary"]};
  transform: translate(-50%, -50%); pointer-events: none;
}
`;
