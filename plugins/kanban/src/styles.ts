import { breakpoint, color, size, type } from "@blanco/theme";

export const controlsCss = `
.blanco-kanban-board {
  padding-block-start: calc(${String(size["header.height"])}px + ${String(size.space["4"])}px);
}
.blanco-kanban-fields {
  --kanban-target: ${String(size["target.min"])}px;
  display: grid;
  box-sizing: border-box;
  padding: ${String(size.space["2"])}px;
  gap: ${String(size.space["2"])}px;
  color: ${color["text.primary"]};
  font-size: ${String(type.body.size)}px;
}
@media (min-width:${String(breakpoint.desktop.min)}px) and (pointer:fine) {
  .blanco-kanban-fields { --kanban-target:${String(size["target.chip"])}px; }
}
.blanco-kanban-column-row { display:flex; gap:${String(size.space["2"])}px; align-items:center; flex-wrap:wrap; }
.blanco-kanban-fields label { display: grid; gap: ${String(size.space["1"])}px; }
.blanco-kanban-fields :is(input:not([type=checkbox]), textarea, select, button) {
  box-sizing: border-box;
  min-height: var(--kanban-target);
  min-width: var(--kanban-target);
  color: inherit;
  background: ${color["surface.panel"]};
  border: ${String(size.space["1"] / 4)}px solid ${color["border.control"]};
  border-radius: ${String(size.radius.sm)}px;
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
  font: inherit;
}
.blanco-kanban-fields :is(input:not([type=checkbox]), textarea, select) { width: 100%; }
.blanco-kanban-fields [role=group] { display: flex; align-items: end; flex-wrap: wrap; gap: ${String(size.space["2"])}px; }
.blanco-kanban-fields .blanco-kanban-secondary {
  border-radius: ${String(size.radius.md)}px;
  padding-inline: ${String(size.space["3"])}px;
  background: ${color["surface.panel"]};
  border: ${String(size.space["1"] / 4)}px solid ${color["border.default"]};
}
.blanco-kanban-fields .blanco-kanban-group { display: grid; gap: ${String(size.space["2"])}px; }
.blanco-kanban-fields .blanco-kanban-group-label { font-size: ${String(type.label.size)}px; font-weight: ${String(type.label.weight)}; }
.blanco-kanban-fields .blanco-kanban-checklist { display: flex; align-items: center; min-height: var(--kanban-target); }
.blanco-kanban-fields :is(input, textarea, select, button):focus-visible, .blanco-kanban-board button:focus-visible {
  outline: ${String(size.space["1"] / 2)}px solid ${color["focus.ring"]};
  outline-offset: ${String(size.space["1"] / 2)}px;
}
.blanco-kanban-fields .blanco-ui-checkbox {
 display:grid; place-items:center; min-height:var(--kanban-target); min-width:var(--kanban-target); border:0; padding:0; background:transparent;
}
.blanco-ui-checkbox [data-check-mark] { display:grid; place-items:center; box-sizing:border-box; width:${String(size.space["4"])}px; height:${String(size.space["4"])}px; border:thin solid ${color["border.control"]}; border-radius:${String(size.radius.sm)}px; }
.blanco-kanban-checklist .blanco-ui-checkbox[data-state="checked"] [data-check-mark] { color:${color["text.onPrimary"]}; background:${color["action.primary"]}; }
.blanco-ui-checkbox [data-check-mark] > span { display:contents; }
.blanco-kanban-fields :disabled { color: ${color["text.secondary"]}; background: transparent; }
`;
