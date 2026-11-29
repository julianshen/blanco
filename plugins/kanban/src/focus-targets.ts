import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import type { Cleanup, Id } from "@blanco/model";

export interface CardFocusRegistry {
  readonly register: (cardId: Id, button: HTMLButtonElement) => Cleanup;
  readonly focus: (cardId: Id) => boolean;
}

/** Creates a view-owned card button focus registry with no module-level state. */
export function createCardFocusRegistry(): CardFocusRegistry {
  const buttons = new Map<Id, { readonly button: HTMLButtonElement }>();
  return {
    register(cardId, button) {
      const target = { button };
      buttons.set(cardId, target);
      return () => {
        if (buttons.get(cardId) === target) buttons.delete(cardId);
      };
    },
    focus(cardId) {
      const button = buttons.get(cardId)?.button;
      if (!button?.isConnected) return false;
      button.focus();
      return true;
    },
  };
}

const KanbanFocusContext = createContext<CardFocusRegistry | null>(null);

/** Scopes a per-view `CardFocusRegistry` to one Kanban surface and its inspector. */
export function KanbanFocusProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const registry = useMemo(() => createCardFocusRegistry(), []);
  return createElement(KanbanFocusContext.Provider, { value: registry }, children);
}

export function useKanbanFocus(): CardFocusRegistry | null {
  return useContext(KanbanFocusContext);
}
