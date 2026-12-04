import { createContext, useContext } from "react";

export interface InspectorState {
  readonly mode: "auto" | "manual" | "closed";
  readonly show: () => void;
  readonly close: () => void;
}

export const InspectorContext = createContext<InspectorState | null>(null);

export function useInspectorState(): InspectorState | null {
  return useContext(InspectorContext);
}
