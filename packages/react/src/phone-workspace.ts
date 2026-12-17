import { useLayoutEffect, useState, type RefObject } from "react";
import { observePlacement, type Area } from "./floating-placement";
import type { Editor } from "@blanco/editor";
import { applyTransform, pointsBounds, poseCorners, worldToScreen } from "@blanco/geometry";
import type { Id } from "@blanco/model";
import type { PhoneInteraction } from "./phone-interaction";
import { phoneKeyboardVisible } from "./phone-layout";
import { nodeTransform } from "./phone-geometry";
import { phoneCorners, phoneHandleSize } from "./phone-resize";
import { revealAxis, workspace } from "./workspace-camera";

export function phoneWorkspace(element: Element): Area | null {
  return visibleArea(workspace(element));
}

function visibleArea(available: ReturnType<typeof workspace>): Area | null {
  if (!available) return null;
  const el = available.stage;
  const vp = window.visualViewport;
  const bounds = el.getBoundingClientRect();
  const x = Math.max(0, (vp?.offsetLeft ?? 0) - bounds.left);
  const y = Math.max(available.top, (vp?.offsetTop ?? 0) - bounds.top);
  const right = Math.min(
    available.right,
    vp ? vp.offsetLeft + vp.width - bounds.left : el.clientWidth,
  );
  const bottom = Math.min(
    available.bottom,
    vp ? vp.offsetTop + vp.height - bounds.top : el.clientHeight,
  );
  const width = Math.max(0, right - x),
    height = Math.max(0, bottom - y);
  return { x, y, width, height };
}

/** Visible stage coordinates between the phone header and bottom controls, including pinch/IME scroll. */
export function usePhoneWorkspace(
  stage: RefObject<HTMLElement | null>,
  active: boolean,
): Area | null {
  const [area, setArea] = useState<Area | null>(null);
  useLayoutEffect(() => {
    const el = stage.current;
    const board = el?.closest<HTMLElement>("[data-blanco-board]");
    if (!active || !el || !board) return;
    const vp = window.visualViewport;
    const measure = (): void => {
      const area = phoneWorkspace(el);
      if (!area) {
        setArea(null);
        return;
      }
      const { x, y, width, height } = area;
      setArea((old) =>
        old?.x === x && old.y === y && old.width === width && old.height === height
          ? old
          : { x, y, width, height },
      );
    };
    const stop = observePlacement(board, el, measure);
    vp?.addEventListener("resize", measure);
    vp?.addEventListener("scroll", measure);
    return () => {
      stop();
      vp?.removeEventListener("resize", measure);
      vp?.removeEventListener("scroll", measure);
    };
  }, [stage, active]);
  return active ? area : null;
}

/** Keep the creation in view as the inspector takes its measured share of the stage. */
export function useCreationReveal(
  editor: Editor,
  sheet: HTMLElement | null,
  target: Id | undefined,
  phone: PhoneInteraction,
): void {
  useLayoutEffect(() => {
    const board = sheet?.closest<HTMLElement>("[data-blanco-board]");
    if (!sheet || !target || !board) return;
    const vp = window.visualViewport;
    // A layout resize changes the available workspace. The sheet also resizes itself
    // while animating its creation cap, without the user changing its detent.
    const layoutHeight = board.clientHeight;
    let previousArea: Area | undefined;
    const measure = (): void => {
      if (phoneKeyboardVisible() || phone.read().createdTarget !== target) return;
      if (board.clientHeight !== layoutHeight) {
        phone.update({ createdTarget: null });
        return;
      }
      const workspaceBehindSheet = workspace(sheet, false, sheet);
      const area = visibleArea(workspaceBehindSheet);
      if (!workspaceBehindSheet || !area) return;
      const { camera, selection } = editor.view();
      if (!selection.includes(target)) return;
      const nodes = editor.session.snapshot().scene.nodes;
      const node = nodes.find((item) => item.id === target);
      if (!node) return;
      const parent = nodeTransform(nodes, node.parentId);
      const corners = poseCorners(node.pose).map((p) =>
        worldToScreen(camera, applyTransform(parent, p)),
      );
      const handles = phoneCorners(nodes, node, camera);
      const radius = phoneHandleSize / 2;
      const object = pointsBounds(corners);
      const bounds = pointsBounds([
        ...corners,
        ...handles.flatMap((h) => [
          { x: h.x - radius, y: h.y - radius },
          { x: h.x + radius, y: h.y + radius },
        ]),
      ]);
      if (!object || !bounds) return;
      const stageTop = workspaceBehindSheet.stage.getBoundingClientRect().top;
      const sheetBottom = sheet.getBoundingClientRect().bottom - stageTop;
      // Leave the upper half and top targets visible, retaining room for the sheet controls.
      const half = (object.minY + object.maxY) / 2 - bounds.minY;
      const limit = Math.max(sheetBottom - area.y - half, phoneHandleSize * 2);
      const cap = `${String(limit)}px`;
      if (sheet.style.getPropertyValue("--phone-creation-sheet-limit") !== cap)
        sheet.style.setProperty("--phone-creation-sheet-limit", cap);
      const bottom = Math.min(area.y + area.height, sheet.getBoundingClientRect().top - stageTop);
      const height = bottom - area.y;
      if (
        previousArea?.x === area.x &&
        previousArea.y === area.y &&
        previousArea.width === area.width &&
        previousArea.height === height
      )
        return;
      previousArea = { ...area, height };
      const dx = revealAxis(bounds.minX, bounds.maxX, area.x, area.x + area.width);
      const dy = revealAxis(bounds.minY, bounds.maxY, area.y, bottom);
      if (dx || dy) editor.execute("core.view.pan", { dx, dy }, "touch");
    };
    measure();
    const stop = observePlacement(board, sheet, measure);
    vp?.addEventListener("resize", measure);
    vp?.addEventListener("scroll", measure);
    return () => {
      stop();
      vp?.removeEventListener("resize", measure);
      vp?.removeEventListener("scroll", measure);
      sheet.style.removeProperty("--phone-creation-sheet-limit");
    };
  }, [editor, sheet, target, phone]);
}
