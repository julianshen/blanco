import { createPanelStore } from "./panels";
import type { PresentationRegistry } from "./contracts";

export type PanelStore = ReturnType<typeof createPanelStore>;
export { createPanelStore };
export type { PresentationRegistry };
