import type { Editor } from "@blanco/editor";
import type { Id, Scene } from "@blanco/model";
import { ArchitectureBoardSurface } from "@blanco/plugin-architecture";
import { createFabCanvasSession, fabPlacementTool } from "@blanco/plugin-fab";
import { FlowChartSurface } from "@blanco/plugin-flow";
import { KanbanBoardSurface } from "@blanco/plugin-kanban";
import { OrgChartSurface } from "@blanco/plugin-org";
import { rackPlanTool } from "@blanco/plugin-rack";
import { createSequenceCanvasSession, sequenceTimelineTool } from "@blanco/plugin-sequence";
import { WorkshopBoardSurface } from "@blanco/plugin-workshop";
import { Board, useBoardSearchTarget, useBoardSectionTarget, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { size } from "@blanco/theme";
import { useState, type ReactNode } from "react";
import { ActivityInspector } from "./shared-activity";
import { CommentCanvasLayer, CommentDiagramSurface } from "./comment-surfaces";
import { demoActorId, examples, type ExampleId } from "./examples";

export interface ExampleView {
  readonly kind: ExampleId | undefined;
  readonly kanban: Id | undefined;
}

export function exampleView(scene: Scene): ExampleView {
  const kanban = scene.nodes.find(({ type }) => type === "blanco.kanban.board")?.id;
  const kind =
    scene.plugins?.length === 1
      ? examples.find(({ plugin }) => plugin.manifest.id === scene.plugins?.[0]?.id)?.id
      : undefined;
  return { kind, kanban };
}

export function exampleSelectTool(kind: ExampleId | undefined): string | undefined {
  if (kind === "fab") return fabPlacementTool;
  if (kind === "rack") return rackPlanTool;
  if (kind === "sequence") return sequenceTimelineTool;
  return undefined;
}

export function exampleCanvasSession(session: Session, kind: ExampleId | undefined): Session {
  if (kind === "fab") return createFabCanvasSession(session);
  if (kind === "sequence") return createSequenceCanvasSession(session);
  return session;
}

function diagram(editor: Editor, example: ExampleView): ReactNode {
  if (example.kanban) return <KanbanBoardSurface editor={editor} boardId={example.kanban} />;
  switch (example.kind) {
    case "org":
      return <OrgChartSurface editor={editor} />;
    case "workshop":
      return <WorkshopBoardSurface editor={editor} actorId={demoActorId} />;
    case "architecture":
      return <ArchitectureBoardSurface editor={editor} />;
    case "flow":
      return <FlowChartSurface editor={editor} />;
    case "fab":
    case "kanban":
    case "rack":
    case "sequence":
    case "table":
    case undefined:
      return null;
  }
}

export function ExampleContents({
  example,
  canvasVisible = true,
  canvasClassName,
  primary = false,
  showKanbanCanvas = false,
  insertActions,
  footerActions,
  moreActions,
}: {
  readonly example: ExampleView;
  readonly canvasVisible?: boolean;
  readonly canvasClassName?: string;
  readonly primary?: boolean;
  readonly showKanbanCanvas?: boolean;
  readonly insertActions?: ReactNode;
  readonly footerActions?: ReactNode;
  readonly moreActions?: ReactNode;
}): ReactNode {
  const editor = useEditor();
  const [canvas, setCanvas] = useState(false);
  const custom = diagram(editor, example);
  const searchTarget = useBoardSearchTarget();
  const sectionTarget = useBoardSectionTarget();
  const showingDiagram =
    custom !== null && !canvas && searchTarget === null && sectionTarget === null;
  const toggle =
    custom === null || (example.kanban && !showKanbanCanvas) ? null : (
      <button
        className="demo-split-control"
        type="button"
        onClick={() => {
          setCanvas(!canvas);
        }}
      >
        {canvas ? "Show diagram" : "Show canvas"}
      </button>
    );
  const more = (
    <>
      {moreActions}
      {toggle}
    </>
  );
  const contents = showingDiagram ? (
    <>
      <div className="demo-diagram-toggle">{toggle}</div>
      <main
        className="demo-diagram"
        style={{ gridTemplateColumns: `minmax(0, 1fr) ${String(size["inspector.width"])}px` }}
      >
        <div className="demo-diagram-content">
          <CommentDiagramSurface>{custom}</CommentDiagramSurface>
        </div>
        <ActivityInspector />
      </main>
      <Board.Phone followSelection moreActions={more} />
    </>
  ) : (
    <>
      {primary ? (
        <Board.Toolbar insertActions={insertActions} moreActions={more} />
      ) : (
        <Board.Phone moreActions={more} />
      )}
      <main id={primary ? "board" : undefined} className={canvasClassName}>
        {canvasVisible && (
          <>
            <Board.Canvas />
            <CommentCanvasLayer />
          </>
        )}
      </main>
      <div className="demo-canvas-inspector" data-example-inspector={example.kind}>
        <ActivityInspector />
      </div>
      <div className="demo-diagram-toggle">{toggle}</div>
    </>
  );
  return (
    <>
      {contents}
      <div className="demo-board-navigation">
        <Board.Sections />
        {primary && !showingDiagram && insertActions && (
          <div className="demo-desktop-actions">{insertActions}</div>
        )}
        {footerActions}
      </div>
    </>
  );
}
