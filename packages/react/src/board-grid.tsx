import * as Menu from "@radix-ui/react-dropdown-menu";
import { defaultGrid, type GridPreferences, type GridMode } from "@blanco/geometry";
import { Check, ChevronRight } from "lucide-react";
import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import { useBoardContext } from "./board-provider";
import { Button, Icon } from "./ui/button";

const choices = [
  ["dots", "Dots"],
  ["lines", "Lines"],
  ["none", "None"],
] as const;

function useGrid() {
  const { editor, setGrid } = useBoardContext();
  const grid: GridPreferences = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    () => editor.view().grid ?? defaultGrid,
  );
  return {
    grid,
    choose: (mode: GridMode): void => {
      setGrid({ ...grid, mode });
    },
    setWheel: (wheel: "mouse" | "trackpad"): void => {
      setGrid({ ...grid, wheel });
    },
    toggleDimensions: (): void => {
      setGrid({ ...grid, dimensions: grid.dimensions === false });
    },
    toggleGuides: (): void => {
      setGrid({ ...grid, guides: grid.guides === false });
    },
    toggle: (): void => {
      setGrid({ ...grid, snap: !grid.snap });
    },
  };
}

export function GridViewMenu(): ReactNode {
  const { grid, choose, toggle, toggleGuides, setWheel, toggleDimensions } = useGrid();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const board = anchor?.closest("[data-blanco-board]");
  return (
    <Menu.Sub>
      <Menu.SubTrigger asChild>
        <Button variant="ghost" ref={setAnchor}>
          View <Icon icon={ChevronRight} />
        </Button>
      </Menu.SubTrigger>
      {board && (
        <Menu.Portal container={board}>
          <Menu.SubContent className="blanco-ui-menu" aria-label="View">
            <Menu.RadioGroup value={grid.mode} aria-label="Grid display">
              {choices.map(([mode, label]) => (
                <Menu.RadioItem
                  key={mode}
                  value={mode}
                  onSelect={() => {
                    choose(mode);
                  }}
                  asChild
                >
                  <Button variant={grid.mode === mode ? "secondary" : "ghost"}>
                    {label}
                    <Menu.ItemIndicator>
                      <Icon icon={Check} />
                    </Menu.ItemIndicator>
                  </Button>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
            <Menu.CheckboxItem checked={grid.snap} onCheckedChange={toggle} asChild>
              <Button variant="ghost">
                Snap to grid
                <Menu.ItemIndicator>
                  <Icon icon={Check} />
                </Menu.ItemIndicator>
              </Button>
            </Menu.CheckboxItem>
            <Menu.CheckboxItem
              checked={grid.guides !== false}
              onCheckedChange={toggleGuides}
              asChild
            >
              <Button variant="ghost">
                Alignment guides
                <Menu.ItemIndicator>
                  <Icon icon={Check} />
                </Menu.ItemIndicator>
              </Button>
            </Menu.CheckboxItem>
            <Menu.CheckboxItem
              checked={grid.dimensions !== false}
              onCheckedChange={toggleDimensions}
              asChild
            >
              <Button variant="ghost">
                Show dimensions
                <Menu.ItemIndicator>
                  <Icon icon={Check} />
                </Menu.ItemIndicator>
              </Button>
            </Menu.CheckboxItem>
            <Menu.Label>Scroll wheel</Menu.Label>
            <Menu.RadioGroup aria-label="Scroll wheel" value={grid.wheel ?? "trackpad"}>
              {(["trackpad", "mouse"] as const).map((mode) => (
                <Menu.RadioItem
                  key={mode}
                  value={mode}
                  onSelect={() => {
                    setWheel(mode);
                  }}
                  asChild
                >
                  <Button variant="ghost">
                    {mode === "mouse" ? "Mouse" : "Trackpad"}
                    <Menu.ItemIndicator>
                      <Icon icon={Check} />
                    </Menu.ItemIndicator>
                  </Button>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.SubContent>
        </Menu.Portal>
      )}
    </Menu.Sub>
  );
}

export function PhoneGridView({ children }: { readonly children?: ReactNode }): ReactNode {
  const { grid, choose, toggle, toggleGuides, setWheel } = useGrid();
  return (
    <section className="blanco-phone-view" aria-label="View">
      <h3>View</h3>
      <div className="blanco-phone-grid-options" role="group" aria-label="Grid">
        {choices.map(([mode, label]) => (
          <button
            className={grid.mode === mode ? "blanco-phone-grid-current" : undefined}
            key={mode}
            type="button"
            aria-pressed={grid.mode === mode}
            onClick={() => {
              choose(mode);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <button type="button" role="switch" aria-checked={grid.snap} onClick={toggle}>
        Snap to grid <span aria-hidden="true">{grid.snap ? "On" : "Off"}</span>
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={grid.guides !== false}
        onClick={toggleGuides}
      >
        Alignment guides <span aria-hidden="true">{grid.guides === false ? "Off" : "On"}</span>
      </button>
      <div role="group" aria-label="Scroll wheel">
        <span>Scroll wheel</span>
        {(["trackpad", "mouse"] as const).map((mode) => (
          <button
            type="button"
            key={mode}
            aria-pressed={(grid.wheel ?? "trackpad") === mode}
            onClick={() => {
              setWheel(mode);
            }}
          >
            {mode === "mouse" ? "Mouse" : "Trackpad"}
          </button>
        ))}
      </div>
      {children}
    </section>
  );
}
