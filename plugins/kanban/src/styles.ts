import { color, size, type } from "@blanco/theme";

export const controlsCss = `
.blanco-kanban-fields {
  display: grid;
  box-sizing: border-box;
  padding: ${String(size.space["2"])}px;
  gap: ${String(size.space["2"])}px;
  color: ${color["text.primary"]};
  font-size: ${String(type.body.size)}px;
}
.blanco-kanban-fields label { display: grid; gap: ${String(size.space["1"])}px; }
.blanco-kanban-fields :is(input:not([type=checkbox]), textarea, select, button) {
  box-sizing: border-box;
  min-height: var(--kanban-target);
  min-width: var(--kanban-target);
  color: inherit;
  background: ${color["surface.panel"]};
  border: ${String(size.space["1"] / 4)}px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.sm)}px;
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
  font: inherit;
}
.blanco-kanban-fields :is(input:not([type=checkbox]), textarea, select) { width: 100%; }
.blanco-kanban-fields [role=group] { display: flex; align-items: end; flex-wrap: wrap; gap: ${String(size.space["2"])}px; }
.blanco-kanban-fields .blanco-kanban-checklist { display: flex; align-items: center; min-height: var(--kanban-target); }
.blanco-kanban-fields :is(input, textarea, select, button):focus-visible, .blanco-kanban-board button:focus-visible {
  outline: ${String(size.space["1"] / 2)}px solid ${color["focus.ring"]};
  outline-offset: ${String(size.space["1"] / 2)}px;
}
.blanco-kanban-fields :disabled { color: ${color["text.secondary"]}; background: ${color["surface.sunken"]}; }
`;
